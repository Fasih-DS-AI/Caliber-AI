/**
 * Structural fairness: strip identity signals from the resume BEFORE the agent
 * scores it, so the assessment can't lean on name-based ethnicity/gender, an
 * email/handle, or a profile link. This is enforced fairness rather than a
 * prompt asking the model to "be fair." The real name is re-attached afterward
 * (see `deRedactReport`) so the outreach draft is still personalized.
 */

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export const CANDIDATE_PLACEHOLDER = "[CANDIDATE]";

export function redactPII(text: string, name?: string): string {
  let out = text;

  if (name && name.trim().length >= 2) {
    const full = name.trim();
    // Replace the full name first, then its parts (first/last) that are long
    // enough not to collide with common words.
    const parts = full.split(/\s+/).filter((p) => p.length >= 3);
    for (const token of [full, ...parts]) {
      out = out.replace(new RegExp(escapeRegExp(token), "gi"), CANDIDATE_PLACEHOLDER);
    }
  }

  // Emails and profile links can re-identify the candidate.
  out = out.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[EMAIL]");
  out = out.replace(/\b(?:https?:\/\/|www\.)[^\s)]+/gi, "[LINK]");

  return out;
}

/** Re-attach the real name across a finished report (undoes the redaction). */
export function deRedactReport<T>(report: T, realName: string): T {
  const name = realName?.trim() || "the candidate";
  const json = JSON.stringify(report).split(CANDIDATE_PLACEHOLDER).join(name);
  return JSON.parse(json) as T;
}
