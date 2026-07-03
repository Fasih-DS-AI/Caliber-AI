import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { getSupabaseConfig } from "@/lib/env";
import type { ScreeningReport } from "@/lib/agent/report-schema";

/**
 * Server-only Supabase access using the service role key.
 *
 * The browser never talks to Supabase directly (see schema.sql) — all reads and
 * writes go through the Next.js server, which is why RLS is enabled with no
 * public policies. Every helper degrades to a no-op / null when Supabase is not
 * configured, so the agent still runs locally without a database.
 */

export type ScreeningStatus = "pending" | "running" | "completed" | "error";

export interface ScreeningRow {
  id: string;
  created_at: string;
  updated_at: string;
  session_id: string;
  job_title: string;
  job_description: string;
  candidate_name: string;
  resume_text: string;
  status: ScreeningStatus;
  overall_score: number | null;
  verdict: string | null;
  report: ScreeningReport | null;
  trace: ScreeningTrace | null;
  error: string | null;
}

/** Lightweight, list-friendly projection for the history sidebar. */
export interface ScreeningSummaryRow {
  id: string;
  created_at: string;
  job_title: string;
  candidate_name: string;
  status: ScreeningStatus;
  overall_score: number | null;
  verdict: string | null;
}

/** Persisted harness activity so a past screening can be reopened meaningfully. */
export interface ScreeningTrace {
  summary: string;
  steps: string[];
  todos?: { content: string; status: string }[];
}

let cached: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  if (!cached) {
    cached = createClient(cfg.url, cfg.serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return cached;
}

export async function createScreening(input: {
  sessionId: string;
  jobTitle: string;
  jobDescription: string;
  candidateName: string;
  resumeText: string;
}): Promise<string | null> {
  const db = getSupabaseAdmin();
  if (!db) return null;
  const { data, error } = await db
    .from("screenings")
    .insert({
      session_id: input.sessionId,
      job_title: input.jobTitle,
      job_description: input.jobDescription,
      candidate_name: input.candidateName,
      resume_text: input.resumeText,
      status: "running",
    })
    .select("id")
    .single();
  if (error) throw new Error(`Supabase insert failed: ${error.message}`);
  return data.id as string;
}

export async function updateScreening(
  id: string,
  patch: Partial<
    Pick<ScreeningRow, "status" | "overall_score" | "verdict" | "report" | "trace" | "error">
  >,
): Promise<void> {
  const db = getSupabaseAdmin();
  if (!db) return;
  const { error } = await db.from("screenings").update(patch).eq("id", id);
  if (error) throw new Error(`Supabase update failed: ${error.message}`);
}

export async function listScreenings(sessionId: string, limit = 30): Promise<ScreeningSummaryRow[]> {
  const db = getSupabaseAdmin();
  if (!db) return [];
  const { data, error } = await db
    .from("screenings")
    .select("id, created_at, job_title, candidate_name, status, overall_score, verdict")
    .eq("session_id", sessionId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Supabase list failed: ${error.message}`);
  return (data ?? []) as ScreeningSummaryRow[];
}

export async function getScreening(id: string): Promise<ScreeningRow | null> {
  const db = getSupabaseAdmin();
  if (!db) return null;
  const { data, error } = await db.from("screenings").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Supabase get failed: ${error.message}`);
  return (data as ScreeningRow) ?? null;
}
