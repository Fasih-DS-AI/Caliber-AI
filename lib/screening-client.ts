import { decodeEventLine, type HarnessEvent } from "@/lib/agent/events";
import { SESSION_HEADER } from "@/lib/session";

export interface ScreeningInput {
  jobTitle: string;
  jobDescription: string;
  candidateName: string;
  resumeText: string;
}

/**
 * POST a screening and stream the harness events back.
 *
 * The route replies with newline-delimited JSON (one {@link HarnessEvent} per
 * line). We read the body incrementally, split on newlines, and invoke `onEvent`
 * for each parsed event so the UI can render the harness working in real time.
 */
export async function streamScreening(
  input: ScreeningInput,
  sessionId: string,
  onEvent: (event: HarnessEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch("/api/screen", {
    method: "POST",
    headers: { "Content-Type": "application/json", [SESSION_HEADER]: sessionId },
    body: JSON.stringify(input),
    signal,
  });

  if (!res.ok || !res.body) {
    let message = `The screening request failed (HTTP ${res.status}).`;
    try {
      const data = await res.json();
      if (data?.error) message = data.error;
    } catch {
      /* body wasn't JSON */
    }
    throw new Error(message);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let newlineIndex: number;
    while ((newlineIndex = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, newlineIndex);
      buffer = buffer.slice(newlineIndex + 1);
      emit(line, onEvent);
    }
  }
  emit(buffer, onEvent); // flush any trailing partial line
}

function emit(line: string, onEvent: (event: HarnessEvent) => void) {
  try {
    const event = decodeEventLine(line);
    if (event) onEvent(event);
  } catch {
    /* ignore malformed line */
  }
}
