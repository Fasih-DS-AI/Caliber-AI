"use client";

import { useState } from "react";
import { motion } from "motion/react";
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  Copy,
  HelpCircle,
  Mail,
  MinusCircle,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import type { ScreeningReport } from "@/lib/agent/report-schema";

import { ScoreGauge } from "./score-gauge";

const VERDICT: Record<string, { label: string; pill: string }> = {
  strong_yes: {
    label: "Strong yes",
    pill: "bg-emerald-500/12 text-emerald-700 ring-emerald-500/25 dark:text-emerald-300",
  },
  yes: { label: "Yes", pill: "bg-teal-500/12 text-teal-700 ring-teal-500/25 dark:text-teal-300" },
  lean_no: { label: "Lean no", pill: "bg-amber-500/12 text-amber-700 ring-amber-500/30 dark:text-amber-300" },
  no: { label: "No", pill: "bg-red-500/12 text-red-700 ring-red-500/25 dark:text-red-300" },
};

const MUST_HAVE: Record<string, { icon: typeof CheckCircle2; cls: string; label: string }> = {
  met: { icon: CheckCircle2, cls: "text-emerald-600 dark:text-emerald-400", label: "Met" },
  partial: { icon: MinusCircle, cls: "text-amber-600 dark:text-amber-400", label: "Partial" },
  missing: { icon: XCircle, cls: "text-red-600 dark:text-red-400", label: "Missing" },
  unclear: { icon: HelpCircle, cls: "text-muted-foreground", label: "Unclear" },
};

const container = {
  hidden: {},
  show: { transition: { staggerChildren: 0.055, delayChildren: 0.05 } },
};
const item = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.16, 1, 0.3, 1] as const } },
};

export function Scorecard({ report }: { report: ScreeningReport }) {
  const verdict = VERDICT[report.recommendation] ?? VERDICT.lean_no;

  return (
    <motion.div
      variants={container}
      initial="hidden"
      animate="show"
      className="overflow-hidden rounded-2xl bg-card text-card-foreground shadow-2xl shadow-black/30 ring-1 ring-foreground/10"
    >
      {/* Hero */}
      <motion.div variants={item} className="relative border-b border-border/70 p-5 sm:p-6">
        <div
          className="pointer-events-none absolute inset-x-0 -top-16 h-32 opacity-60"
          style={{ background: "radial-gradient(60% 100% at 50% 0, color-mix(in oklch, var(--brand) 20%, transparent), transparent)" }}
          aria-hidden
        />
        <div className="relative flex flex-col items-center gap-5 sm:flex-row sm:items-center">
          <ScoreGauge score={report.overallScore} verdict={report.recommendation} />
          <div className="min-w-0 flex-1 text-center sm:text-left">
            <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset", verdict.pill)}>
                {verdict.label}
              </span>
              <span className="text-xs text-muted-foreground">
                <span className="capitalize">{report.confidence}</span> confidence
                {report.confidenceAdjusted ? (
                  <span className="text-amber-600 dark:text-amber-400"> · lowered after review</span>
                ) : null}
              </span>
            </div>
            <h2 className="mt-2 truncate text-xl font-semibold tracking-tight">
              {report.candidateName || "Candidate"}
            </h2>
            <p className="truncate text-sm text-muted-foreground">{report.roleTitle}</p>
            {report.summary ? (
              <p className="mt-2.5 text-[0.95rem] leading-relaxed text-foreground/90">{report.summary}</p>
            ) : null}
          </div>
        </div>

        {report.recommendedNextStep ? (
          <div className="relative mt-4 flex items-center gap-2.5 rounded-xl bg-brand/10 px-3.5 py-2.5 text-sm ring-1 ring-inset ring-brand/20">
            <ArrowRight className="size-4 shrink-0 text-brand" />
            <span>
              <span className="font-medium">Next: </span>
              <span className="text-foreground/90">{report.recommendedNextStep}</span>
            </span>
          </div>
        ) : null}
      </motion.div>

      {/* Detail */}
      <motion.div variants={item} className="p-5 sm:p-6">
        <Tabs defaultValue="assessment">
          <TabsList className="w-full">
            <TabsTrigger value="assessment">Assessment</TabsTrigger>
            <TabsTrigger value="interview">
              Interview
              {report.interviewQuestions.length ? (
                <span className="ml-1.5 text-xs text-muted-foreground">{report.interviewQuestions.length}</span>
              ) : null}
            </TabsTrigger>
            <TabsTrigger value="outreach">Outreach</TabsTrigger>
          </TabsList>

          <TabsContent value="assessment" className="mt-5 space-y-6">
            {report.dimensions.length > 0 ? (
              <Section title="Rubric breakdown">
                <div className="space-y-3.5">
                  {report.dimensions.map((d, i) => (
                    <div key={`${d.key}-${i}`}>
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <span className="text-sm font-medium">{d.label || d.key}</span>
                        <span className="font-mono text-xs text-muted-foreground tabular-nums">{d.rating}/5</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                        <motion.div
                          className="h-full rounded-full"
                          style={{ background: "linear-gradient(90deg, var(--brand), var(--brand-2))" }}
                          initial={{ width: 0 }}
                          animate={{ width: `${(d.rating / 5) * 100}%` }}
                          transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1], delay: 0.1 + i * 0.07 }}
                        />
                      </div>
                      {d.evidence ? (
                        <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{d.evidence}</p>
                      ) : null}
                    </div>
                  ))}
                </div>
              </Section>
            ) : null}

            {report.mustHaves.length > 0 ? (
              <Section title="Must-have requirements">
                <ul className="space-y-2">
                  {report.mustHaves.map((m, i) => {
                    const s = MUST_HAVE[m.status] ?? MUST_HAVE.unclear;
                    const Icon = s.icon;
                    return (
                      <li key={i} className="flex items-start gap-2.5 text-sm">
                        <Icon className={cn("mt-0.5 size-4 shrink-0", s.cls)} />
                        <div className="min-w-0">
                          <span className="font-medium">{m.requirement}</span>
                          <span className={cn("ml-2 text-xs", s.cls)}>{s.label}</span>
                          {m.note ? <p className="text-xs text-muted-foreground">{m.note}</p> : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </Section>
            ) : null}

            <div className="grid gap-5 sm:grid-cols-2">
              {report.strengths.length > 0 ? (
                <Section title="Strengths">
                  <ChipList items={report.strengths} tone="pos" />
                </Section>
              ) : null}
              {report.concerns.length > 0 ? (
                <Section title="Concerns">
                  <ChipList items={report.concerns} tone="warn" />
                </Section>
              ) : null}
            </div>

            {report.cautions && report.cautions.length > 0 ? (
              <div className="rounded-xl border border-amber-500/25 bg-amber-500/8 p-3.5 text-sm">
                <div className="flex items-center gap-1.5 font-medium text-amber-700 dark:text-amber-300">
                  <TriangleAlert className="size-4" /> Cautions
                </div>
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-amber-800/90 dark:text-amber-200/85">
                  {report.cautions.map((c, i) => (
                    <li key={i}>{c}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {report.grounding || report.fairnessReview ? (
              <div className="space-y-2.5 rounded-xl border border-dashed border-border p-3.5 text-sm">
                {report.grounding ? (
                  <div className="flex items-center gap-1.5">
                    <ShieldCheck
                      className={cn(
                        "size-4 shrink-0",
                        report.grounding.flagged > 0 ? "text-amber-500" : "text-emerald-500",
                      )}
                    />
                    <span className="font-medium">Evidence check</span>
                    <span className="text-muted-foreground">
                      {report.grounding.verified} claim{report.grounding.verified === 1 ? "" : "s"} verified
                      {report.grounding.flagged > 0 ? ` · ${report.grounding.flagged} flagged` : " against the resume"}
                    </span>
                  </div>
                ) : null}
                {report.fairnessReview ? (
                  <div className="flex items-start gap-2">
                    <ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand" />
                    <div>
                      <span className="font-medium">Fairness review: </span>
                      <span className="text-muted-foreground">{report.fairnessReview}</span>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </TabsContent>

          <TabsContent value="interview" className="mt-5">
            {report.interviewQuestions.length > 0 ? (
              <ol className="space-y-2.5">
                {report.interviewQuestions.map((q, i) => (
                  <li
                    key={i}
                    className="rounded-xl border border-border/70 bg-background/40 p-3.5 transition-colors hover:border-border"
                  >
                    <div className="flex gap-2.5">
                      <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md bg-brand/12 font-mono text-xs font-medium text-brand">
                        {i + 1}
                      </span>
                      <div>
                        <p className="text-sm font-medium">{q.question}</p>
                        {q.rationale ? <p className="mt-1 text-xs text-muted-foreground">Why: {q.rationale}</p> : null}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <Empty>No interview questions were generated.</Empty>
            )}
          </TabsContent>

          <TabsContent value="outreach" className="mt-5">
            {report.outreachEmail?.body ? (
              <OutreachEmail subject={report.outreachEmail.subject} body={report.outreachEmail.body} />
            ) : (
              <Empty>No outreach draft was generated.</Empty>
            )}
          </TabsContent>
        </Tabs>
      </motion.div>
    </motion.div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="mb-2.5 flex items-center gap-1.5 text-[0.7rem] font-semibold tracking-widest text-muted-foreground uppercase">
        {title}
      </h4>
      {children}
    </div>
  );
}

function ChipList({ items, tone }: { items: string[]; tone: "pos" | "warn" }) {
  const Icon = tone === "pos" ? Sparkles : TriangleAlert;
  const cls =
    tone === "pos"
      ? "border-emerald-500/20 bg-emerald-500/5 text-emerald-600 dark:text-emerald-400"
      : "border-amber-500/20 bg-amber-500/5 text-amber-600 dark:text-amber-400";
  return (
    <ul className="space-y-1.5">
      {items.map((text, i) => (
        <li key={i} className={cn("flex items-start gap-2 rounded-lg border p-2.5 text-sm", cls)}>
          <Icon className="mt-0.5 size-3.5 shrink-0" />
          <span className="text-foreground/90">{text}</span>
        </li>
      ))}
    </ul>
  );
}

function OutreachEmail({ subject, body }: { subject: string; body: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${subject ? `Subject: ${subject}\n\n` : ""}${body}`);
      setCopied(true);
      toast.success("Outreach copied to clipboard");
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Could not copy — select and copy manually.");
    }
  };

  return (
    <div className="overflow-hidden rounded-xl border border-border/70">
      <div className="flex items-center justify-between gap-2 border-b border-border/70 bg-muted/40 px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <Mail className="size-4 shrink-0 text-muted-foreground" />
          <span className="truncate text-sm font-medium">{subject || "(no subject)"}</span>
        </div>
        <Button variant="ghost" size="sm" onClick={copy} className="shrink-0">
          <Copy className="size-3.5" />
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <pre className="max-h-80 overflow-auto p-4 font-sans text-sm leading-relaxed whitespace-pre-wrap">{body}</pre>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
      <Circle className="size-4" />
      {children}
    </div>
  );
}
