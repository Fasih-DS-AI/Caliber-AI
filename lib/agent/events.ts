import type { ScreeningReport } from "./report-schema";

/**
 * The wire protocol between the agent route and the browser.
 *
 * The route streams these as newline-delimited JSON (NDJSON). Each object is one
 * event describing something the harness just did — a plan update, a tool call,
 * a sub-agent delegation, a token of the final answer, or the finished artifact.
 * The UI renders them into a live "harness activity" timeline plus the scorecard,
 * which is what makes this feel like an agent at work rather than a chat box.
 */

export type TodoItem = {
  content: string;
  status: "pending" | "in_progress" | "completed";
};

export type HarnessEvent =
  | { type: "status"; message: string }
  /** Clear the live view before a retry attempt. */
  | { type: "reset" }
  /** The agent's plan (from the write_todos tool). Re-emitted as statuses change. */
  | { type: "plan"; todos: TodoItem[] }
  /** A tool call started. `id` correlates start/end. `label` is a friendly name. */
  | { type: "tool_start"; id: string; name: string; label: string; detail?: string }
  | { type: "tool_end"; id: string; name: string; ok: boolean }
  /** The main agent delegated to a sub-agent via the `task` tool. */
  | { type: "subagent_start"; id: string; name: string; task: string }
  | { type: "subagent_end"; id: string; name: string }
  /** A token of the main agent's final answer (only when model streaming is on). */
  | { type: "token"; text: string }
  /** The main agent's recruiter summary as a completed message (replaces prior). */
  | { type: "summary"; text: string }
  /** The finished, validated scorecard artifact. */
  | { type: "artifact"; report: ScreeningReport }
  /** Persistence completed; the screening now has a stable id + URL. */
  | { type: "saved"; screeningId: string }
  | { type: "error"; message: string }
  | { type: "done" };

/** Serialize one event as an NDJSON line (including the trailing newline). */
export function encodeEvent(event: HarnessEvent): string {
  return JSON.stringify(event) + "\n";
}

/** Parse a single NDJSON line into an event (returns null for blank lines). */
export function decodeEventLine(line: string): HarnessEvent | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  return JSON.parse(trimmed) as HarnessEvent;
}
