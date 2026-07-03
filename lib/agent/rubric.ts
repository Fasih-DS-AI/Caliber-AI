/**
 * Domain knowledge, encoded as data.
 *
 * This rubric is the core of the harness. The agent does not get to invent its
 * own scoring math — it supplies an evidence-backed 1–5 rating per dimension and
 * the `score_candidate` tool applies these fixed weights and verdict bands
 * deterministically. Keeping the weighting + banding out of the LLM is what makes
 * scores comparable across candidates and reproducible run-to-run.
 */

export interface RubricDimension {
  /** Stable key the agent references when scoring. */
  key: string;
  /** Human-readable label shown in the UI. */
  label: string;
  /** Relative weight (the set is normalized, but these sum to 100 by design). */
  weight: number;
  /** What "good" looks like — injected into the system prompt. */
  guidance: string;
}

export const RUBRIC: RubricDimension[] = [
  {
    key: "skills_match",
    label: "Skills & technical match",
    weight: 30,
    guidance:
      "How well the candidate's concrete, demonstrated skills map to the must-have and nice-to-have skills in the job description. Reward evidence of use (shipped projects, depth) over keyword presence.",
  },
  {
    key: "experience_seniority",
    label: "Relevant experience & seniority",
    weight: 25,
    guidance:
      "Depth and relevance of prior roles versus the target level. Calibrate to the role: do not penalize a strong senior candidate for lacking junior-level tasks, and do not over-credit years alone.",
  },
  {
    key: "impact",
    label: "Impact & achievements",
    weight: 20,
    guidance:
      "Evidence of measurable outcomes and ownership (metrics moved, systems shipped, scope owned) rather than lists of responsibilities.",
  },
  {
    key: "domain_fit",
    label: "Domain & industry fit",
    weight: 15,
    guidance:
      "Familiarity with the product domain, industry, or user type relevant to the role. Transferable domain experience counts.",
  },
  {
    key: "trajectory",
    label: "Growth trajectory & stability",
    weight: 10,
    guidance:
      "Direction of the career arc and reasonable tenure. Do NOT mechanically penalize gaps, non-linear paths, or short stints without a job-relevant reason; note them neutrally.",
  },
];

/** Verdict bands applied to the final weighted score (0–100). */
export const VERDICT_BANDS = [
  { min: 80, verdict: "strong_yes" as const, label: "Strong yes — advance now" },
  { min: 65, verdict: "yes" as const, label: "Yes — worth a screen" },
  { min: 50, verdict: "lean_no" as const, label: "Lean no — likely pass" },
  { min: 0, verdict: "no" as const, label: "No — not a fit" },
];

export type Verdict = (typeof VERDICT_BANDS)[number]["verdict"];

export function verdictForScore(score: number): { verdict: Verdict; label: string } {
  const band = VERDICT_BANDS.find((b) => score >= b.min) ?? VERDICT_BANDS[VERDICT_BANDS.length - 1];
  return { verdict: band.verdict, label: band.label };
}

/**
 * A failed must-have requirement is a hard signal. Even a candidate who scores
 * well on the weighted rubric cannot be a "strong_yes" if a genuine must-have is
 * unmet — the verdict is capped. This encodes the recruiting reality that some
 * requirements are gates, not points.
 */
export function applyKnockoutCap(verdict: Verdict, unmetMustHaves: number): Verdict {
  if (unmetMustHaves <= 0) return verdict;
  // Any unmet must-have caps the recommendation at "lean_no".
  const order: Verdict[] = ["no", "lean_no", "yes", "strong_yes"];
  const cappedIndex = Math.min(order.indexOf(verdict), order.indexOf("lean_no"));
  return order[cappedIndex] ?? "lean_no";
}
