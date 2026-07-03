import type { NextRequest } from "next/server";

import { buildScreeningAgent, draftOutreach, runBiasReview } from "@/lib/agent/build-agent";
import { buildScreeningRequest } from "@/lib/agent/prompt";
import { checkEvidenceGrounding } from "@/lib/agent/grounding";
import { deRedactReport, redactPII } from "@/lib/agent/redact";
import { encodeEvent, type HarnessEvent, type TodoItem } from "@/lib/agent/events";
import type { ScreeningReport } from "@/lib/agent/report-schema";
import { SESSION_HEADER } from "@/lib/session";
import { createScreening, updateScreening } from "@/lib/supabase/server";

// The agent uses Node-only libraries (LangGraph/LangChain), so force the Node
// runtime. maxDuration gives the multi-step run room on Vercel (Hobby caps at 60).
export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/** How many times to re-run if the model stalls before producing a report. */
const MAX_ATTEMPTS = 2;

/** Friendly labels for the harness activity timeline. */
const TOOL_LABELS: Record<string, string> = {
  write_todos: "Planning the screening",
  evaluate_candidate: "Scoring against the rubric",
  save_screening_report: "Finalizing the scorecard",
  read_file: "Reading working notes",
  write_file: "Writing working notes",
  edit_file: "Editing working notes",
  ls: "Listing working files",
  glob: "Searching working files",
  grep: "Searching working files",
};

interface ScreenRequestBody {
  jobTitle?: string;
  jobDescription?: string;
  candidateName?: string;
  resumeText?: string;
}

export async function POST(req: NextRequest) {
  let body: ScreenRequestBody;
  try {
    body = (await req.json()) as ScreenRequestBody;
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  // Cap input length to bound cost/latency (huge pastes would run up the bill).
  const jobTitle = (body.jobTitle ?? "").trim().slice(0, 300);
  const jobDescription = (body.jobDescription ?? "").trim().slice(0, 15000);
  const candidateName = (body.candidateName ?? "").trim().slice(0, 200);
  const resumeText = (body.resumeText ?? "").trim().slice(0, 20000);

  if (!jobDescription || !resumeText) {
    return Response.json(
      { error: "Both a job description and a resume are required." },
      { status: 400 },
    );
  }

  // Reject obviously-too-short / spam input before spending any model calls.
  const MIN_JD = 40;
  const MIN_RESUME = 40;
  if (jobDescription.length < MIN_JD) {
    return Response.json(
      { error: "The job description is too short to screen — paste the full posting (requirements and responsibilities)." },
      { status: 400 },
    );
  }
  if (resumeText.length < MIN_RESUME) {
    return Response.json(
      { error: "The resume is too short to screen — paste the full CV, or upload it." },
      { status: 400 },
    );
  }

  const sessionId = req.headers.get(SESSION_HEADER) || "anonymous";

  // Create the row up front (status: running) so it appears in history even if
  // the run later fails. Persistence is best-effort — never block the agent on it.
  let screeningId: string | null = null;
  try {
    screeningId = await createScreening({
      sessionId,
      jobTitle: jobTitle || "Untitled role",
      jobDescription,
      candidateName,
      resumeText,
    });
  } catch (err) {
    console.error("createScreening failed:", (err as Error).message);
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: HarnessEvent) => controller.enqueue(encoder.encode(encodeEvent(event)));

      let capturedReport: ScreeningReport | null = null;
      let finalText = "";
      let lastTodos: TodoItem[] = [];
      let steps: string[] = [];
      let lastError = "";

      const agent = buildScreeningAgent({
        onReport: (report) => {
          capturedReport = report;
          send({ type: "artifact", report });
        },
      });

      // Fairness: redact the candidate's name / contact details before the agent
      // scores the resume; the real name is re-attached to the report afterward.
      const redactedResume = redactPII(resumeText, candidateName);
      const input = {
        messages: [
          {
            role: "user",
            content: buildScreeningRequest({
              jobTitle,
              jobDescription,
              candidateName: "[CANDIDATE]",
              resumeText: redactedResume,
            }),
          },
        ],
      };

      try {
        if (screeningId) send({ type: "saved", screeningId });

        for (let attempt = 1; attempt <= MAX_ATTEMPTS && !capturedReport; attempt++) {
          if (attempt > 1) {
            send({ type: "reset" });
            send({ type: "status", message: `The model stalled — retrying (attempt ${attempt})…` });
          } else {
            send({ type: "status", message: "Warming up the screening harness…" });
          }
          finalText = "";
          steps = [];
          lastTodos = [];

          try {
            for await (const event of agent.streamEvents(input, { version: "v2", recursionLimit: 60 })) {
              const kind = event.event;
              const name = event.name;
              const runId = (event.run_id ?? (event as { runId?: string }).runId ?? name) as string;

              if (kind === "on_chat_model_end") {
                // The final recruiter summary is a text-only turn (no tool calls).
                const out = (event.data as { output?: { content?: unknown; tool_calls?: unknown[] } })?.output;
                const text = extractText(out?.content).trim();
                const toolCalls = Array.isArray(out?.tool_calls) ? out.tool_calls : [];
                if (text && toolCalls.length === 0) {
                  finalText = text;
                  send({ type: "summary", text });
                }
              } else if (kind === "on_tool_start") {
                const args = getToolArgs(event);
                if (name === "write_todos") {
                  const todos = normalizeTodos(args.todos);
                  if (todos.length) {
                    lastTodos = todos;
                    send({ type: "plan", todos });
                  }
                } else {
                  const label = TOOL_LABELS[name] ?? name;
                  steps.push(label);
                  send({ type: "tool_start", id: runId, name, label, detail: summarizeInput(name, args) });
                }
              } else if (kind === "on_tool_end") {
                if (name !== "write_todos") send({ type: "tool_end", id: runId, name, ok: true });
              } else if (kind.endsWith("_error")) {
                const msg = errText((event.data as { error?: unknown })?.error);
                if (msg) lastError = msg;
              }
            }
          } catch (err) {
            // Thrown out of the stream (e.g. all providers/keys failed). Retrying
            // the same keys won't help, so stop here.
            lastError = errText(err) || "The model call failed.";
            console.error("Screening attempt failed:", err);
            break;
          }
        }

        // No report → either an internal error or the model stalled every attempt.
        if (!capturedReport) {
          const message =
            lastError ||
            "The agent finished without producing a scorecard. Please try again.";
          send({ type: "error", message });
          if (screeningId) {
            try {
              await updateScreening(screeningId, { status: "error", error: message });
            } catch {
              /* ignore */
            }
          }
          send({ type: "done" });
          controller.close();
          return;
        }

        // Report in hand — narrow away the closure-widened null.
        let r = capturedReport as ScreeningReport;

        // Re-attach the real name (redacted before scoring for fairness).
        r = deRedactReport(r, candidateName);
        if (candidateName) r = { ...r, candidateName };

        // Guarantee an outreach draft even if the model omitted it.
        if (!r.outreachEmail?.body?.trim()) {
          send({ type: "tool_start", id: "draft-outreach", name: "draft_outreach", label: "Drafting outreach email" });
          const outreach = await draftOutreach(r);
          if (outreach) {
            r = { ...r, outreachEmail: outreach };
            send({ type: "artifact", report: r });
          }
          steps.push("Drafting outreach email");
          send({ type: "tool_end", id: "draft-outreach", name: "draft_outreach", ok: true });
        }

        // Evidence grounding — verify each cited claim appears in the resume.
        send({ type: "tool_start", id: "grounding", name: "verify_evidence", label: "Verifying evidence against the resume" });
        const grounding = checkEvidenceGrounding(resumeText, r);
        steps.push("Verifying evidence");
        send({ type: "tool_end", id: "grounding", name: "verify_evidence", ok: true });

        // Independent, structured fairness review.
        send({
          type: "subagent_start",
          id: "fairness-review",
          name: "bias_reviewer",
          task: "Auditing the assessment for bias and unsupported claims",
        });
        const review = await runBiasReview(r);
        steps.push("Fairness review");
        send({ type: "subagent_end", id: "fairness-review", name: "bias_reviewer" });

        // Close the loop: grounding gaps or a reviewer concern lower confidence
        // and surface cautions on the scorecard.
        const cautions: string[] = [];
        if (grounding.flagged > 0) {
          cautions.push(
            `${grounding.flagged} evidence claim${grounding.flagged > 1 ? "s" : ""} couldn't be matched to the resume text — verify before relying on ${grounding.flagged > 1 ? "them" : "it"}.`,
          );
        }
        if (review?.concern && review.critique) cautions.push(review.critique);

        const originalConfidence = r.confidence;
        const adjustedConfidence =
          grounding.flagged > 0 || review?.concern ? lowerConfidence(originalConfidence) : originalConfidence;

        r = {
          ...r,
          confidence: adjustedConfidence,
          confidenceAdjusted: adjustedConfidence !== originalConfidence,
          fairnessReview: review?.critique || undefined,
          grounding,
          cautions,
        };
        send({ type: "artifact", report: r });

        capturedReport = r;

        // Persist the finished screening (best-effort).
        if (screeningId) {
          try {
            await updateScreening(screeningId, {
              status: "completed",
              report: capturedReport,
              overall_score: capturedReport.overallScore ?? null,
              verdict: capturedReport.recommendation ?? null,
              trace: { summary: finalText.trim(), steps, todos: lastTodos },
            });
            send({ type: "saved", screeningId });
          } catch (err) {
            console.error("updateScreening failed:", (err as Error).message);
          }
        }

        send({ type: "done" });
        controller.close();
      } catch (err) {
        const message = (err as Error)?.message || "The screening failed unexpectedly.";
        console.error("Screening run failed:", err);
        send({ type: "error", message });
        if (screeningId) {
          try {
            await updateScreening(screeningId, { status: "error", error: message });
          } catch {
            /* ignore */
          }
        }
        send({ type: "done" });
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

function extractText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object" && "text" in part) {
          const t = (part as { text?: unknown }).text;
          return typeof t === "string" ? t : "";
        }
        return "";
      })
      .join("");
  }
  return "";
}

function getToolArgs(event: { data?: unknown }): Record<string, unknown> {
  const raw = (event.data as { input?: unknown })?.input;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  if (raw && typeof raw === "object") {
    const inner = (raw as { input?: unknown }).input;
    if (typeof inner === "string") {
      try {
        return JSON.parse(inner) as Record<string, unknown>;
      } catch {
        return raw as Record<string, unknown>;
      }
    }
    return raw as Record<string, unknown>;
  }
  return {};
}

function normalizeTodos(raw: unknown): TodoItem[] {
  if (!Array.isArray(raw)) return [];
  const allowed = new Set<TodoItem["status"]>(["pending", "in_progress", "completed"]);
  return raw
    .map((t): TodoItem => {
      if (typeof t === "string") return { content: t, status: "pending" };
      const obj = t as Record<string, unknown>;
      const content = String(obj.content ?? obj.task ?? obj.title ?? "");
      const status = obj.status as TodoItem["status"];
      return { content, status: allowed.has(status) ? status : "pending" };
    })
    .filter((t) => t.content);
}

function summarizeInput(name: string, args: Record<string, unknown>): string | undefined {
  try {
    if (name === "evaluate_candidate") {
      const reqs = Array.isArray(args.requirements) ? args.requirements.length : 0;
      const dims = Array.isArray(args.dimensions) ? args.dimensions.length : 0;
      return `${reqs} requirements, ${dims} rubric dimensions`;
    }
    if (name.endsWith("_file")) return String(args.file_path ?? args.path ?? "");
    return undefined;
  } catch {
    return undefined;
  }
}

function errText(error: unknown): string {
  if (!error) return "";
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && "message" in error) {
    const m = (error as { message?: unknown }).message;
    if (typeof m === "string") return m;
  }
  return String(error);
}

function lowerConfidence(c: string): "high" | "medium" | "low" {
  return c === "high" ? "medium" : "low";
}
