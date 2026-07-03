import { createDeepAgent } from "deepagents";
import { ChatOpenAI } from "@langchain/openai";
import { z } from "zod";

import { getGeminiApiKeys, getGeminiModel, getOpenAIApiKey, getOpenAIModel } from "@/lib/env";
import { RotatingChatGoogleGenerativeAI } from "./rotating-model";
import { BIAS_REVIEWER_PROMPT, SCREENING_SYSTEM_PROMPT } from "./prompt";
import { createScreeningTools } from "./tools";
import type { ScreeningReport } from "./report-schema";

/**
 * Build the chat model that drives the harness.
 *
 * OpenAI is the primary provider — its tool-calling is the most reliable and it
 * has none of the free-Gemini failure modes we hit (thinking-mode breaking
 * function calls, a flaky stream parser, 20-req/day caps). If no OPENAI_API_KEY
 * is set, we fall back to Gemini with automatic multi-key rotation.
 *
 * We force `disableStreaming` on the instance (LangChain core reads the flag but
 * never assigns it from constructor fields): token streaming is unnecessary here
 * — the harness timeline streams from graph node updates, and the one-line
 * recruiter summary arrives as a single completed message.
 */
export function createChatModel() {
  const openaiKey = getOpenAIApiKey();
  if (openaiKey) {
    const model = new ChatOpenAI({
      model: getOpenAIModel(),
      apiKey: openaiKey,
      temperature: 0, // deterministic scoring
      maxRetries: 3,
    });
    (model as unknown as { disableStreaming: boolean }).disableStreaming = true;
    return model;
  }

  const geminiKeys = getGeminiApiKeys();
  if (geminiKeys.length > 0) {
    // Fallback: Gemini with key rotation. thinkingBudget:0 keeps tool calls
    // dependable; disableStreaming is forced inside the rotating model.
    return new RotatingChatGoogleGenerativeAI({
      model: getGeminiModel(),
      apiKeys: geminiKeys,
      temperature: 0,
      maxOutputTokens: 8192,
      maxRetries: 0,
      thinkingConfig: { thinkingBudget: 0 },
      disableStreaming: true,
    });
  }

  throw new Error(
    "No model API key configured. Set OPENAI_API_KEY (recommended) or GEMINI_API_KEYS in .env.local (local) or your Vercel project env (prod).",
  );
}

/**
 * Assemble the LangGraph Deep Agent harness for a single screening request.
 *
 * The harness = Gemini + the deep-agent middleware (planning via `write_todos`,
 * a virtual filesystem as scratch memory) + our two domain tools. It returns a
 * compiled LangGraph graph, so the caller can stream it directly.
 *
 * The adversarial fairness review runs as a separate reviewer pass in the route
 * (see `runBiasReview`) rather than as a native sub-agent: the extra `task` tool
 * a sub-agent would add pushes Gemini past its reliable tool-calling limit, and
 * a dedicated pass is both more robust and easier to surface in the UI.
 */
export function buildScreeningAgent(opts: { onReport: (report: ScreeningReport) => void }) {
  const model = createChatModel();
  const tools = createScreeningTools({ onReport: opts.onReport });

  return createDeepAgent({
    model,
    tools,
    systemPrompt: SCREENING_SYSTEM_PROMPT,
  });
}

/**
 * Guarantee an outreach draft. Weaker models sometimes omit the outreach email
 * in the report; when that happens this fills it with a dedicated pass so the
 * "draft outreach" capability is always delivered. Best-effort — null on failure.
 */
export async function draftOutreach(
  report: ScreeningReport,
): Promise<{ subject: string; body: string } | null> {
  try {
    const model = createChatModel();
    const positive = report.recommendation === "strong_yes" || report.recommendation === "yes";
    const instruction = positive
      ? "Write a warm, personalized recruiter outreach email inviting this candidate to a first conversation. Reference one or two specifics from their background. Under 150 words."
      : "Write a respectful, encouraging note that this candidate will not advance for this specific role. No harsh detail. Under 120 words.";
    const context = [
      `Role: ${report.roleTitle}`,
      `Candidate: ${report.candidateName}`,
      `Recommendation: ${report.recommendation}`,
      `Key strengths: ${report.strengths.join("; ")}`,
      `Summary: ${report.summary}`,
    ].join("\n");

    const res = await model.invoke([
      {
        role: "system",
        content: `You are a recruiter drafting candidate outreach. ${instruction} Respond with the first line as "Subject: <subject>", then a blank line, then the email body.`,
      },
      { role: "user", content: context },
    ]);
    const text = (typeof res.content === "string" ? res.content : JSON.stringify(res.content)).trim();
    const match = text.match(/^\s*Subject:\s*(.+?)\r?\n([\s\S]*)$/i);
    if (match) return { subject: match[1].trim(), body: match[2].trim() };
    return { subject: `Regarding the ${report.roleTitle} role`, body: text };
  } catch (err) {
    console.error("draftOutreach failed:", (err as Error).message);
    return null;
  }
}

export interface BiasReview {
  critique: string;
  /** True when the reviewer found a real problem that should lower confidence. */
  concern: boolean;
}

/**
 * Independent second-opinion pass. A separate model call, primed as a fairness
 * reviewer, audits the finished report and returns a STRUCTURED verdict: a
 * `concern` flag plus a short critique. The route uses `concern` to actually
 * lower the report's confidence — so the review changes the outcome rather than
 * just decorating it. Best-effort — returns null on failure.
 *
 * The candidate's name is deliberately omitted from what the reviewer sees.
 */
export async function runBiasReview(report: ScreeningReport): Promise<BiasReview | null> {
  try {
    const model = createChatModel();
    const reviewer = model.withStructuredOutput(
      z.object({
        concern: z
          .boolean()
          .describe(
            "true if you found bias, an unsupported inference, or over/under-claiming that should lower confidence in this assessment",
          ),
        critique: z.string().describe("1-2 sentences naming the issue and the fix, or 'Assessment looks sound.'"),
      }),
      { name: "fairness_review" },
    );

    const draft = [
      `Role: ${report.roleTitle}`,
      `Recommendation: ${report.recommendation} (score ${report.overallScore}/100, confidence ${report.confidence})`,
      `Summary: ${report.summary}`,
      `Strengths: ${report.strengths.join("; ")}`,
      `Concerns: ${report.concerns.join("; ")}`,
      `Dimension evidence: ${report.dimensions.map((d) => `${d.label}=${d.rating}/5 (${d.evidence})`).join(" | ")}`,
    ].join("\n");

    const res = (await reviewer.invoke([
      { role: "system", content: BIAS_REVIEWER_PROMPT },
      { role: "user", content: `Review this draft candidate assessment:\n\n${draft}` },
    ])) as { concern?: boolean; critique?: string };

    return { critique: (res.critique || "").trim(), concern: Boolean(res.concern) };
  } catch (err) {
    console.error("bias review failed:", (err as Error).message);
    return null;
  }
}
