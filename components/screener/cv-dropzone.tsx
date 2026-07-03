"use client";

import { useRef, useState } from "react";
import { FileText, Loader2, UploadCloud } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";

interface CvDropzoneProps {
  onExtracted: (text: string, filename: string) => void;
  disabled?: boolean;
}

export function CvDropzone({ onExtracted, disabled }: CvDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [filename, setFilename] = useState<string | null>(null);

  const handleFile = async (file: File | undefined) => {
    if (!file || busy) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/extract", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not read that file.");
      setFilename(data.filename || file.name);
      onExtracted(data.text, data.filename || file.name);
      toast.success(`Loaded ${data.filename || file.name}`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (!disabled) handleFile(e.dataTransfer.files?.[0]);
      }}
      onClick={() => !disabled && !busy && inputRef.current?.click()}
      onKeyDown={(e) => {
        if ((e.key === "Enter" || e.key === " ") && !disabled && !busy) inputRef.current?.click();
      }}
      className={cn(
        "group relative flex min-h-40 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-6 py-8 text-center transition-all outline-none",
        dragging ? "scale-[0.99] border-brand bg-brand/8" : "border-border hover:border-brand/50 hover:bg-muted/40",
        "focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/30",
        disabled && "pointer-events-none opacity-60",
      )}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.docx,.txt,.md,.rtf"
        className="hidden"
        onChange={(e) => {
          handleFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {busy ? (
        <>
          <Loader2 className="size-6 animate-spin text-brand" />
          <p className="text-sm text-muted-foreground">Reading your CV…</p>
        </>
      ) : filename ? (
        <>
          <div className="flex size-11 items-center justify-center rounded-xl bg-brand/12 text-brand">
            <FileText className="size-5" />
          </div>
          <p className="max-w-full truncate text-sm font-medium">{filename}</p>
          <p className="text-xs text-muted-foreground">Loaded — click to replace</p>
        </>
      ) : (
        <>
          <div className="flex size-11 items-center justify-center rounded-xl bg-muted text-muted-foreground transition-colors group-hover:bg-brand/12 group-hover:text-brand">
            <UploadCloud className="size-5" />
          </div>
          <p className="text-sm font-medium">Drop your CV here, or click to upload</p>
          <p className="text-xs text-muted-foreground">PDF, DOCX, or TXT</p>
        </>
      )}
    </div>
  );
}
