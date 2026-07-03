"use client";

import { Clock, Loader2, Plus, TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import type { ScreeningSummaryRow } from "@/lib/supabase/server";

const VERDICT_DOT: Record<string, string> = {
  strong_yes: "bg-green-500",
  yes: "bg-emerald-500",
  lean_no: "bg-amber-500",
  no: "bg-red-500",
};

interface HistorySidebarProps {
  screenings: ScreeningSummaryRow[];
  activeId: string | null;
  supabaseConfigured: boolean;
  loading: boolean;
  onSelect: (id: string) => void;
  onNew: () => void;
}

export function HistorySidebar({
  screenings,
  activeId,
  supabaseConfigured,
  loading,
  onSelect,
  onNew,
}: HistorySidebarProps) {
  return (
    <div className="flex h-full flex-col">
      <div className="p-3">
        <Button onClick={onNew} className="w-full justify-start" variant="outline">
          <Plus className="size-4" />
          New screening
        </Button>
      </div>

      <div className="px-3 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">History</div>

      <ScrollArea className="flex-1 px-3 pb-3">
        {!supabaseConfigured ? (
          <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
            History is off. Add Supabase env vars to save and revisit screenings.
          </p>
        ) : loading ? (
          <div className="flex items-center gap-2 p-2 text-xs text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" /> Loading…
          </div>
        ) : screenings.length === 0 ? (
          <p className="p-2 text-xs text-muted-foreground">No screenings yet.</p>
        ) : (
          <ul className="space-y-1">
            {screenings.map((s) => (
              <li key={s.id}>
                <button
                  onClick={() => onSelect(s.id)}
                  className={cn(
                    "w-full rounded-md border border-transparent px-2.5 py-2 text-left transition-colors hover:bg-muted",
                    activeId === s.id && "border-border bg-muted",
                  )}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={cn("size-2 shrink-0 rounded-full", s.verdict ? VERDICT_DOT[s.verdict] : "bg-muted-foreground/40")}
                    />
                    <span className="truncate text-sm font-medium">{s.candidate_name || "Candidate"}</span>
                    {s.status === "completed" && s.overall_score != null ? (
                      <span className="ml-auto font-mono text-xs text-muted-foreground tabular-nums">{s.overall_score}</span>
                    ) : s.status === "error" ? (
                      <TriangleAlert className="ml-auto size-3.5 text-red-500" />
                    ) : s.status === "running" ? (
                      <Loader2 className="ml-auto size-3.5 animate-spin text-muted-foreground" />
                    ) : null}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1 pl-4 text-xs text-muted-foreground">
                    <span className="truncate">{s.job_title || "Untitled role"}</span>
                    <span className="ml-auto flex shrink-0 items-center gap-1">
                      <Clock className="size-3" />
                      {formatDate(s.created_at)}
                    </span>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </ScrollArea>
    </div>
  );
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  } catch {
    return "";
  }
}
