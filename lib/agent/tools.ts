import { tool } from "@langchain/core/tools";
import { z } from "zod";

import { RUBRIC, applyKnockoutCap, verdictForScore } from "./rubric";
import { screeningReportSchema, type ScreeningReport } from "./report-schema";

/**
 * Custom, domain-specific tools for the recruiting screener.
 *
 * Design principle: the LLM decides *judgments* (which requirements are met, a
 * 1–5 rating per rubric dimension, the wording of the report) and the tools own
 * the *mechanics* (must-have gating, weighting math, verdict banding, schema
 * validation). That split keeps scores consistent and auditable across
 * candidates rather than left to the model's mood.
 *
 * We deliberately keep the custom tool surface small (two tools). Gemini's
 * function-calling reliability drops as the tool count grows, and every extra
 * tool is another model round-trip against a rate-limited free tier — so
 * knockout gating and scoring are combined into one `evaluate_candidate` call.
 */

export interface ScreeningToolsOptions {
  /** Called with the validated report when the agent finalizes its assessment. */
  onReport: (report: ScreeningReport) => void;
}

/** Coerce a model-supplied rating into the valid 1-5 integer range. */
function clampRating(r: unknown): number {
  const n = Math.round(Number(r));
  if (!Number.isFinite(n)) return 3;
  return Math.min(5, Math.max(1, n));
}

export function createScreeningTools(options: ScreeningToolsOptions) {
  const rubricByKey = new Map(RUBRIC.map((d) => [d.key, d]));

  /**
   * Deterministic must-have gating + weighted rubric scoring + verdict banding.
   *
   * Built to never throw or loop, regardless of model quality: the schema
   * tolerates partial input (a schema-validation failure would abort the whole
   * run), and scoring renormalizes over whatever known dimensions are supplied
   * rather than rejecting incomplete input. Weaker models therefore still get a
   * usable score in a single call instead of retrying against a hard error.
   */
  const evaluateCandidate = tool(
    async ({ requirements, dimensions }) => {
      const reqs = requirements ?? [];
      const dims = dimensions ?? [];

      // --- Must-have gating -------------------------------------------------
      const mustHaves = reqs.filter((r) => r.mustHave);
      const unmet = mustHaves.filter((r) => r.status === "missing");
      const unclear = mustHaves.filter((r) => r.status === "unclear");

      // --- Weighted score over the rubric dimensions actually provided ------
      const provided = new Map(dims.filter((d) => rubricByKey.has(d.key)).map((d) => [d.key, d]));
      if (provided.size === 0) {
        return `Provide a 1-5 rating for the rubric dimensions (${RUBRIC.map((d) => d.key).join(", ")}) and call this tool again.`;
      }

      let weightedSum = 0;
      let totalWeight = 0;
      const breakdown = RUBRIC.filter((dim) => provided.has(dim.key)).map((dim) => {
        const rating = clampRating(provided.get(dim.key)!.rating);
        const points = (rating / 5) * dim.weight;
        weightedSum += points;
        totalWeight += dim.weight;
        return { dimension: dim.label, rating, weight: dim.weight, weightedPoints: Math.round(points * 10) / 10 };
      });
      const missing = RUBRIC.filter((d) => !provided.has(d.key)).map((d) => d.key);

      const overallScore = totalWeight > 0 ? Math.round((weightedSum / totalWeight) * 100) : 0;
      const { verdict, label } = verdictForScore(overallScore);
      const cappedVerdict = applyKnockoutCap(verdict, unmet.length);

      return JSON.stringify(
        {
          overallScore,
          verdict: cappedVerdict,
          verdictLabel: label,
          knockout: unmet.length > 0,
          unmetMustHaves: unmet.map((r) => r.requirement),
          unclearMustHaves: unclear.map((r) => r.requirement),
          knockoutApplied: cappedVerdict !== verdict,
          breakdown,
          notScored: missing,
          guidance:
            unmet.length > 0
              ? "A must-have is unmet, so the recommendation was capped. Reflect this in your report's concerns."
              : "Use the returned overallScore and verdict verbatim in your report.",
        },
        null,
        2,
      );
    },
    {
      name: "evaluate_candidate",
      description:
        "Score the candidate. Provide (a) each notable job requirement with whether it is a must-have and whether the resume shows it is met, and (b) a 1-5 rating WITH evidence for every rubric dimension. The tool owns the gating + weighting math and returns the official overallScore (0-100) and recommendation. Call this once, before saving the report.",
      schema: z.object({
        requirements: z
          .array(
            z.object({
              requirement: z.string().default("").describe("A requirement from the job description."),
              mustHave: z.boolean().default(false).describe("True if a hard/must-have requirement, false if nice-to-have."),
              status: z
                .enum(["met", "partial", "missing", "unclear"])
                .default("unclear")
                .describe("Whether the resume shows this requirement is satisfied."),
            }),
          )
          .default([])
          .describe("All notable requirements from the job description."),
        dimensions: z
          .array(
            z.object({
              key: z.string().describe(`Rubric key. One of: ${RUBRIC.map((d) => d.key).join(", ")}.`),
              rating: z.number().int().min(1).max(5).describe("1 (poor) to 5 (excellent)."),
              evidence: z.string().default("").describe("Specific resume evidence for this rating."),
            }),
          )
          .default([])
          .describe("One entry per rubric dimension: skills_match, experience_seniority, impact, domain_fit, trajectory."),
      }),
    },
  );

  /** Validates and hands the final structured report to the route for persistence. */
  const saveScreeningReport = tool(
    async (report) => {
      options.onReport(report as ScreeningReport);
      return "Screening report saved. Now write a short, friendly summary for the recruiter in your reply (recommendation, score, 2–3 sentence rationale, one next step).";
    },
    {
      name: "save_screening_report",
      description:
        "Persist your final structured screening report. Call this exactly once, after evaluate_candidate, when your assessment is complete. Use the exact overallScore and recommendation returned by evaluate_candidate.",
      schema: screeningReportSchema,
    },
  );

  return [evaluateCandidate, saveScreeningReport];
}
