import { z } from "zod";

/**
 * The structured screening report — the agent's final artifact.
 *
 * This schema is the contract between the agent and the app. The agent produces
 * it by calling the `save_screening_report` tool; the route persists it to
 * Supabase; the UI renders it as a scorecard. One schema, three consumers.
 *
 * Robustness note: array/optional fields carry `.default(...)` so that a minor
 * omission by the model (e.g. no `concerns` for a flawless candidate) yields a
 * sensible empty value instead of aborting the whole run on a validation error.
 * Only the two fields the report is meaningless without — `recommendation` and
 * `overallScore` — are strictly required, and those come straight from the
 * deterministic scoring tool.
 */

export const dimensionScoreSchema = z.object({
  key: z.string().describe("Rubric dimension key, e.g. 'skills_match'. Must match the provided rubric."),
  label: z.string().default("").describe("Human-readable dimension label."),
  rating: z.number().int().min(1).max(5).describe("Rating from 1 (poor) to 5 (excellent)."),
  evidence: z.string().default("").describe("Specific resume evidence that justifies this rating."),
});

export const mustHaveSchema = z.object({
  requirement: z.string().describe("A single must-have requirement extracted from the job description."),
  status: z
    .enum(["met", "partial", "missing", "unclear"])
    .describe("Whether the resume shows this requirement is met."),
  note: z.string().default("").describe("Short justification citing resume evidence (or noting its absence)."),
});

export const interviewQuestionSchema = z.object({
  question: z.string().describe("A specific, probing interview question tailored to this candidate."),
  rationale: z.string().default("").describe("What gap, risk, or strength this question is designed to test."),
});

export const screeningReportSchema = z.object({
  candidateName: z.string().default("Candidate").describe("Candidate's name from the resume, or 'Candidate' if absent."),
  roleTitle: z.string().default("").describe("The role being screened for, from the job description."),
  recommendation: z
    .enum(["strong_yes", "yes", "lean_no", "no"])
    .describe("Final recommendation. Use the verdict returned by the evaluate_candidate tool."),
  overallScore: z
    .number()
    .int()
    .min(0)
    .max(100)
    .describe("Weighted score 0–100. Use the exact value returned by the evaluate_candidate tool."),
  confidence: z
    .enum(["high", "medium", "low"])
    .default("medium")
    .describe("Your confidence given the evidence available. Be honest when the resume is thin."),
  summary: z
    .string()
    .default("")
    .describe("A single crisp sentence (max ~30 words) a busy hiring manager can read in five seconds. No lists."),
  dimensions: z.array(dimensionScoreSchema).default([]).describe("Per-dimension scores with evidence."),
  mustHaves: z.array(mustHaveSchema).default([]).describe("Each must-have requirement and whether it is satisfied."),
  strengths: z.array(z.string()).default([]).describe("3–6 concrete strengths, each tied to evidence."),
  concerns: z.array(z.string()).default([]).describe("2–5 concerns, gaps, or risks. Be specific and fair."),
  interviewQuestions: z
    .array(interviewQuestionSchema)
    .default([])
    .describe("4–6 tailored interview questions that probe the gaps and verify the strengths."),
  outreachEmail: z
    .object({
      subject: z.string().default("").describe("A concise, personalized email subject line."),
      body: z
        .string()
        .default("")
        .describe(
          "A warm, professional outreach email personalized to this candidate. If the recommendation is 'no' or 'lean_no', write a respectful hold/decline note instead.",
        ),
    })
    .default({ subject: "", body: "" })
    .describe("Draft outreach the recruiter can send with minimal editing."),
  recommendedNextStep: z
    .string()
    .default("")
    .describe("One clear next action, e.g. 'Schedule a 30-min technical screen focused on distributed systems.'"),
});

/**
 * `fairnessReview` is appended server-side by an independent reviewer pass after
 * the agent finishes — it is intentionally NOT part of the tool schema (the model
 * does not author it).
 */
export type ScreeningReport = z.infer<typeof screeningReportSchema> & {
  /** Review signals added server-side after the model finishes (not model-authored). */
  fairnessReview?: string;
  grounding?: { verified: number; flagged: number; issues: string[] };
  cautions?: string[];
  confidenceAdjusted?: boolean;
};

export type DimensionScore = z.infer<typeof dimensionScoreSchema>;
export type MustHave = z.infer<typeof mustHaveSchema>;
export type InterviewQuestion = z.infer<typeof interviewQuestionSchema>;
