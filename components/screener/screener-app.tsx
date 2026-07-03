"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useTheme } from "next-themes";
import { ArrowLeft, ChevronDown, FileText, Moon, Sparkles, Sun, TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { getClientSessionId, SESSION_HEADER } from "@/lib/session";
import { streamScreening } from "@/lib/screening-client";
import type { HarnessEvent, TodoItem } from "@/lib/agent/events";
import type { ScreeningReport } from "@/lib/agent/report-schema";
import type { ScreeningSummaryRow } from "@/lib/supabase/server";

import { HarnessPanel, type HarnessActivity, type RunStatus } from "./harness-panel";
import { HistorySidebar } from "./history-sidebar";
import { Scorecard } from "./scorecard";
import { ScreeningForm, type ScreeningFormValues } from "./screening-form";
import { SAMPLE_SCREENING } from "./sample-data";

const EMPTY_FORM: ScreeningFormValues = {
  jobTitle: "",
  jobDescription: "",
  candidateName: "",
  resumeText: "",
};

const rise = {
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.16, 1, 0.3, 1] as const } },
  exit: { opacity: 0, y: -8, transition: { duration: 0.2 } },
};

export function ScreenerApp() {
  const [sessionId, setSessionId] = useState("");
  const [values, setValues] = useState<ScreeningFormValues>(EMPTY_FORM);
  const [view, setView] = useState<"form" | "run">("form");

  const [status, setStatus] = useState<RunStatus>("idle");
  const [statusMessage, setStatusMessage] = useState("");
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [activities, setActivities] = useState<HarnessActivity[]>([]);
  const [summary, setSummary] = useState("");
  const [report, setReport] = useState<ScreeningReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [activeId, setActiveId] = useState<string | null>(null);
  const [runMeta, setRunMeta] = useState({ candidateName: "", jobTitle: "" });
  const [showInputs, setShowInputs] = useState(false);

  const [history, setHistory] = useState<ScreeningSummaryRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [supabaseConfigured, setSupabaseConfigured] = useState(false);

  const refreshHistory = useCallback(async (sid: string) => {
    if (!sid) return;
    setHistoryLoading(true);
    try {
      const res = await fetch("/api/screenings", { headers: { [SESSION_HEADER]: sid } });
      const data = await res.json();
      setHistory(data.screenings ?? []);
      setSupabaseConfigured(Boolean(data.supabaseConfigured));
    } catch {
      /* history is non-critical */
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    const sid = getClientSessionId();
    setSessionId(sid);
    void refreshHistory(sid);
  }, [refreshHistory]);

  const handleEvent = useCallback((event: HarnessEvent) => {
    switch (event.type) {
      case "status":
        setStatusMessage(event.message);
        break;
      case "reset":
        setTodos([]);
        setActivities([]);
        setSummary("");
        setReport(null);
        break;
      case "plan":
        setTodos(event.todos);
        break;
      case "tool_start":
        setActivities((prev) => [
          ...prev,
          { id: event.id, kind: "tool", label: event.label, detail: event.detail, status: "running" },
        ]);
        break;
      case "tool_end":
        setActivities((prev) => prev.map((a) => (a.id === event.id ? { ...a, status: "done" } : a)));
        break;
      case "subagent_start":
        setActivities((prev) => [
          ...prev,
          {
            id: event.id,
            kind: "subagent",
            label: `Sub-agent: ${event.name.replace(/_/g, " ")}`,
            detail: event.task,
            status: "running",
          },
        ]);
        break;
      case "subagent_end":
        setActivities((prev) => prev.map((a) => (a.id === event.id ? { ...a, status: "done" } : a)));
        break;
      case "token":
        setSummary((prev) => prev + event.text);
        break;
      case "summary":
        setSummary(event.text);
        break;
      case "artifact":
        setReport(event.report);
        break;
      case "saved":
        setActiveId(event.screeningId);
        break;
      case "error":
        setError(event.message);
        setStatus("error");
        break;
      case "done":
        setStatus((prev) => (prev === "error" ? "error" : "done"));
        break;
    }
  }, []);

  const runScreening = useCallback(async () => {
    if (!values.jobDescription.trim() || !values.resumeText.trim()) return;
    setView("run");
    setStatus("running");
    setError(null);
    setTodos([]);
    setActivities([]);
    setSummary("");
    setReport(null);
    setActiveId(null);
    setStatusMessage("Warming up the screening harness…");
    setRunMeta({
      candidateName: values.candidateName || "Candidate",
      jobTitle: values.jobTitle || "Untitled role",
    });

    try {
      await streamScreening(values, sessionId, handleEvent);
    } catch (err) {
      setError((err as Error).message);
      setStatus("error");
    } finally {
      void refreshHistory(sessionId);
    }
  }, [values, sessionId, handleEvent, refreshHistory]);

  const loadFromHistory = useCallback(async (id: string) => {
    setView("run");
    setStatus("done");
    setError(null);
    setTodos([]);
    setActivities([]);
    setSummary("");
    setReport(null);
    setActiveId(id);

    try {
      const res = await fetch(`/api/screenings/${id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load screening.");
      const s = data.screening;
      setRunMeta({ candidateName: s.candidate_name || "Candidate", jobTitle: s.job_title || "Untitled role" });
      setValues({
        jobTitle: s.job_title ?? "",
        jobDescription: s.job_description ?? "",
        candidateName: s.candidate_name ?? "",
        resumeText: s.resume_text ?? "",
      });
      if (s.trace?.todos) setTodos(s.trace.todos);
      if (Array.isArray(s.trace?.steps)) {
        setActivities(
          s.trace.steps.map((label: string, i: number) => ({
            id: `step-${i}`,
            kind: "tool" as const,
            label,
            status: "done" as const,
          })),
        );
      }
      if (s.trace?.summary) setSummary(s.trace.summary);
      if (s.report) setReport(s.report);
      if (s.status === "error") {
        setError(s.error || "This screening failed.");
        setStatus("error");
      } else {
        setStatus("done");
      }
    } catch (err) {
      setError((err as Error).message);
      setStatus("error");
    }
  }, []);

  const newScreening = useCallback(() => {
    setView("form");
    setStatus("idle");
    setError(null);
    setTodos([]);
    setActivities([]);
    setSummary("");
    setReport(null);
    setActiveId(null);
    setValues(EMPTY_FORM);
  }, []);

  return (
    <div className="flex h-full min-h-0 flex-1">
      <aside className="hidden w-72 shrink-0 border-r border-border/70 md:block">
        <HistorySidebar
          screenings={history}
          activeId={activeId}
          supabaseConfigured={supabaseConfigured}
          loading={historyLoading}
          onSelect={loadFromHistory}
          onNew={newScreening}
        />
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-border/70 glass px-4 py-3 sm:px-6">
          <div className="flex size-8 items-center justify-center rounded-xl bg-gradient-to-br from-brand to-brand-2 shadow-lg shadow-brand/25">
            <Sparkles className="size-4 text-white" />
          </div>
          <div className="mr-auto">
            <div className="flex items-center gap-2">
              <span className="font-heading text-sm font-semibold tracking-tight">Caliber</span>
              <span className="hidden rounded-full bg-muted px-2 py-0.5 text-[0.65rem] font-medium text-muted-foreground ring-1 ring-inset ring-border sm:inline">
                LangGraph Deep Agent
              </span>
            </div>
            <p className="text-xs text-muted-foreground">AI recruiting screener</p>
          </div>
          <ThemeToggle />
        </header>

        <div className="min-h-0 flex-1 overflow-auto p-4 sm:p-6 md:p-8">
          <AnimatePresence mode="wait">
            {view === "form" ? (
              <motion.div key="form" {...rise} className="mx-auto max-w-3xl">
                <div className="mb-6 text-center">
                  <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                    Screen candidates with <span className="text-gradient">judgment</span>, not vibes.
                  </h1>
                  <p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">
                    Paste a role and a resume. A LangGraph deep agent plans, scores against a weighted rubric, checks
                    must-haves, drafts interview questions and outreach, then audits itself for bias.
                  </p>
                </div>
                <ScreeningForm
                  values={values}
                  onChange={(patch) => setValues((v) => ({ ...v, ...patch }))}
                  onRun={runScreening}
                  onLoadSample={() => setValues(SAMPLE_SCREENING)}
                  running={false}
                />
              </motion.div>
            ) : (
              <motion.div key="run" {...rise} className="mx-auto max-w-6xl space-y-4">
                <div className="flex flex-wrap items-center gap-3">
                  <Button variant="ghost" size="sm" onClick={newScreening} className="md:hidden">
                    <ArrowLeft className="size-4" /> New
                  </Button>
                  <div className="mr-auto min-w-0">
                    <h2 className="truncate text-lg font-semibold tracking-tight">{runMeta.candidateName}</h2>
                    <p className="truncate text-sm text-muted-foreground">{runMeta.jobTitle}</p>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => setShowInputs((v) => !v)}>
                    <FileText className="size-4" />
                    {showInputs ? "Hide inputs" : "View inputs"}
                    <ChevronDown className={cn("size-4 transition-transform", showInputs && "rotate-180")} />
                  </Button>
                  <Button variant="outline" size="sm" onClick={newScreening} className="hidden md:inline-flex">
                    New screening
                  </Button>
                </div>

                <AnimatePresence initial={false}>
                  {showInputs ? (
                    <motion.div
                      key="inputs"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      className="overflow-hidden"
                    >
                      <div className="grid gap-4 rounded-2xl bg-card p-4 shadow-sm ring-1 ring-foreground/10 md:grid-cols-2">
                        <div className="min-w-0">
                          <h4 className="mb-1.5 text-[0.7rem] font-semibold tracking-widest text-muted-foreground uppercase">
                            Job description
                          </h4>
                          <pre className="max-h-64 overflow-auto rounded-lg bg-muted/40 p-3 text-xs leading-relaxed whitespace-pre-wrap">
                            {values.jobDescription || "—"}
                          </pre>
                        </div>
                        <div className="min-w-0">
                          <h4 className="mb-1.5 text-[0.7rem] font-semibold tracking-widest text-muted-foreground uppercase">
                            Candidate resume
                          </h4>
                          <pre className="max-h-64 overflow-auto rounded-lg bg-muted/40 p-3 text-xs leading-relaxed whitespace-pre-wrap">
                            {values.resumeText || "—"}
                          </pre>
                        </div>
                      </div>
                    </motion.div>
                  ) : null}
                </AnimatePresence>

                <AnimatePresence>
                  {error ? (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      className="flex items-start gap-2.5 rounded-xl border border-red-500/25 bg-red-500/10 p-3.5 text-sm text-red-700 dark:text-red-300"
                    >
                      <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                      <div className="min-w-0">
                        <p className="font-medium">The screening hit an error</p>
                        <p className="mt-0.5 break-words opacity-90">{error}</p>
                      </div>
                    </motion.div>
                  ) : null}
                </AnimatePresence>

                <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
                  <HarnessPanel
                    status={status}
                    statusMessage={statusMessage}
                    todos={todos}
                    activities={activities}
                    summary={summary}
                  />
                  {report ? <Scorecard report={report} /> : <ScorecardPlaceholder running={status === "running"} />}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
}

function ScorecardPlaceholder({ running }: { running: boolean }) {
  return (
    <div className="rounded-2xl bg-card p-5 shadow-xl shadow-black/20 ring-1 ring-foreground/10 sm:p-6">
      <div className="flex items-center gap-5">
        <Skeleton className="size-[132px] shrink-0 rounded-full" />
        <div className="flex-1 space-y-2.5">
          <Skeleton className="h-5 w-24 rounded-full" />
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-3 w-52" />
        </div>
      </div>
      <p className="mt-5 text-sm text-muted-foreground">
        {running ? "Assembling the scorecard as the agent works…" : "The scorecard will appear here."}
      </p>
      {running ? (
        <div className="mt-4 space-y-2.5">
          <Skeleton className="h-2 w-full" />
          <Skeleton className="h-2 w-5/6" />
          <Skeleton className="h-2 w-4/6" />
        </div>
      ) : null}
    </div>
  );
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Toggle theme"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      {mounted && resolvedTheme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </Button>
  );
}
