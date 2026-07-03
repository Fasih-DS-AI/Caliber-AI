"use client";

import { useState } from "react";
import { FileText, Sparkles, Wand2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { CvDropzone } from "./cv-dropzone";

export interface ScreeningFormValues {
  jobTitle: string;
  jobDescription: string;
  candidateName: string;
  resumeText: string;
}

interface ScreeningFormProps {
  values: ScreeningFormValues;
  onChange: (patch: Partial<ScreeningFormValues>) => void;
  onRun: () => void;
  onLoadSample: () => void;
  running: boolean;
}

export function ScreeningForm({ values, onChange, onRun, onLoadSample, running }: ScreeningFormProps) {
  const [resumeTab, setResumeTab] = useState<"paste" | "upload">("paste");
  // Require enough text to be a real JD/resume (also guards against spam like "ss").
  const canRun = values.jobDescription.trim().length >= 40 && values.resumeText.trim().length >= 40;

  return (
    <div className="overflow-hidden rounded-2xl bg-card text-card-foreground shadow-xl shadow-black/20 ring-1 ring-foreground/10">
      <div className="flex items-start justify-between gap-3 border-b border-border/70 px-5 py-4 sm:px-6">
        <div>
          <h2 className="text-base font-semibold">New screening</h2>
          <p className="text-sm text-muted-foreground">
            Add a job description and a candidate&apos;s resume — the agent does the rest.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={onLoadSample} disabled={running} className="shrink-0">
          <Wand2 className="size-3.5" />
          Load sample
        </Button>
      </div>

      <div className="space-y-5 p-5 sm:p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="jobTitle" label="Role title">
            <Input
              id="jobTitle"
              placeholder="e.g. Senior Backend Engineer"
              value={values.jobTitle}
              onChange={(e) => onChange({ jobTitle: e.target.value })}
              disabled={running}
            />
          </Field>
          <Field id="candidateName" label="Candidate name">
            <Input
              id="candidateName"
              placeholder="e.g. Alex Rivera"
              value={values.candidateName}
              onChange={(e) => onChange({ candidateName: e.target.value })}
              disabled={running}
            />
          </Field>
        </div>

        <Field id="jobDescription" label="Job description" icon>
          <Textarea
            id="jobDescription"
            placeholder="Paste the job description, including must-have and nice-to-have requirements…"
            value={values.jobDescription}
            onChange={(e) => onChange({ jobDescription: e.target.value })}
            disabled={running}
            className="min-h-36 resize-y"
          />
        </Field>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label className="flex items-center gap-1.5">
              <FileText className="size-3.5" /> Candidate resume
            </Label>
          </div>
          <Tabs value={resumeTab} onValueChange={(v) => setResumeTab(v as "paste" | "upload")}>
            <TabsList>
              <TabsTrigger value="paste">Paste</TabsTrigger>
              <TabsTrigger value="upload">Upload CV</TabsTrigger>
            </TabsList>
            <TabsContent value="paste" className="mt-3">
              <Textarea
                placeholder="Paste the candidate's resume / CV text…"
                value={values.resumeText}
                onChange={(e) => onChange({ resumeText: e.target.value })}
                disabled={running}
                className="min-h-36 resize-y"
              />
            </TabsContent>
            <TabsContent value="upload" className="mt-3">
              <CvDropzone
                disabled={running}
                onExtracted={(text) => {
                  onChange({ resumeText: text });
                  setResumeTab("paste");
                }}
              />
              <p className="mt-2 text-xs text-muted-foreground">
                We extract the text on the server and drop it into the Paste tab so you can review it.
              </p>
            </TabsContent>
          </Tabs>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="max-w-xs text-xs text-muted-foreground">
            Plans, scores against a weighted rubric, checks must-haves, and drafts outreach.
          </p>
          <Button
            onClick={onRun}
            disabled={!canRun || running}
            size="lg"
            className="group relative shrink-0 overflow-hidden"
          >
            <span className="animate-sheen" />
            <Sparkles className="size-4" />
            Run screening
          </Button>
        </div>
      </div>
    </div>
  );
}

function Field({
  id,
  label,
  icon,
  children,
}: {
  id: string;
  label: string;
  icon?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id} className={icon ? "flex items-center gap-1.5" : undefined}>
        {icon ? <FileText className="size-3.5" /> : null}
        {label}
      </Label>
      {children}
    </div>
  );
}
