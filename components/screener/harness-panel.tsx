"use client";

import { AnimatePresence, motion } from "motion/react";
import { CheckCircle2, Circle, ListChecks, Loader2, Sparkles, UserCog, Wrench } from "lucide-react";

import { cn } from "@/lib/utils";
import type { TodoItem } from "@/lib/agent/events";

export type RunStatus = "idle" | "running" | "done" | "error";

export interface HarnessActivity {
  id: string;
  kind: "tool" | "subagent";
  label: string;
  detail?: string;
  status: "running" | "done";
}

interface HarnessPanelProps {
  status: RunStatus;
  statusMessage?: string;
  todos: TodoItem[];
  activities: HarnessActivity[];
  summary: string;
}

export function HarnessPanel({ status, statusMessage, todos, activities, summary }: HarnessPanelProps) {
  const running = status === "running";
  const showThinking = running && todos.length === 0 && activities.length === 0;

  return (
    <div className="overflow-hidden rounded-2xl bg-card text-card-foreground shadow-xl shadow-black/20 ring-1 ring-foreground/10">
      <div className="flex items-center gap-2 border-b border-border/70 px-5 py-3.5">
        <Sparkles className="size-4 text-brand" />
        <span className="text-sm font-medium">Harness activity</span>
        {running ? (
          <span className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-brand/70" />
              <span className="relative inline-flex size-2 rounded-full bg-brand" />
            </span>
            working
          </span>
        ) : status === "done" ? (
          <span className="ml-auto text-xs text-emerald-500">complete</span>
        ) : null}
      </div>

      <div className="space-y-5 p-5">
        {showThinking ? (
          <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            {statusMessage || "Thinking…"}
          </div>
        ) : null}

        {todos.length > 0 ? (
          <div>
            <SectionLabel icon={ListChecks}>Plan</SectionLabel>
            <ul className="space-y-2">
              {todos.map((t, i) => {
                // Once the run is complete, show the whole plan as done (the agent
                // writes its plan once and doesn't re-mark each item).
                const st = status === "done" ? "completed" : t.status;
                return (
                  <motion.li
                    key={i}
                    layout
                    initial={{ opacity: 0, x: -6 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                    className="flex items-start gap-2.5 text-sm"
                  >
                    <TodoIcon status={st} />
                    <span
                      className={cn(
                        "transition-colors",
                        st === "completed" && "text-muted-foreground line-through",
                        st === "in_progress" && "text-foreground",
                      )}
                    >
                      {t.content}
                    </span>
                  </motion.li>
                );
              })}
            </ul>
          </div>
        ) : null}

        {activities.length > 0 ? (
          <div>
            <SectionLabel icon={Wrench}>Tools &amp; agents</SectionLabel>
            <ul className="space-y-2">
              <AnimatePresence initial={false}>
                {activities.map((a) => {
                  const running = a.status === "running" && status !== "done";
                  return (
                    <motion.li
                      key={a.id}
                      layout
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                      className="flex items-start gap-2.5 text-sm"
                    >
                      <span className="mt-0.5">
                        {running ? (
                          <Loader2 className="size-4 animate-spin text-brand" />
                        ) : (
                          <CheckCircle2 className="size-4 text-emerald-500" />
                        )}
                      </span>
                      {a.kind === "subagent" ? (
                        <UserCog className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                      ) : (
                        <Wrench className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                      )}
                      <span className="min-w-0">
                        <span className={cn(running && "text-foreground")}>{a.label}</span>
                        {a.detail ? <span className="text-muted-foreground"> · {a.detail}</span> : null}
                      </span>
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ul>
          </div>
        ) : null}

        {summary ? (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="flex items-start gap-2.5 rounded-xl bg-brand/8 px-3.5 py-3 text-sm ring-1 ring-inset ring-brand/15"
          >
            <Sparkles className="mt-0.5 size-4 shrink-0 text-brand" />
            <p className="leading-relaxed text-foreground/90">{summary}</p>
          </motion.div>
        ) : null}
      </div>
    </div>
  );
}

function SectionLabel({ icon: Icon, children }: { icon: typeof ListChecks; children: React.ReactNode }) {
  return (
    <div className="mb-2.5 flex items-center gap-1.5 text-[0.7rem] font-semibold tracking-widest text-muted-foreground uppercase">
      <Icon className="size-3.5" />
      {children}
    </div>
  );
}

function TodoIcon({ status }: { status: TodoItem["status"] }) {
  if (status === "completed") return <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" />;
  if (status === "in_progress") return <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-brand" />;
  return <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground/40" />;
}
