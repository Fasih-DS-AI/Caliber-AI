import type { NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MAX_CHARS = 24_000;
const MAX_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_EXTENSIONS = new Set(["pdf", "docx", "doc", "txt", "md", "rtf", "text"]);

/**
 * Extract plain text from an uploaded CV. Supports PDF (unpdf), DOCX (mammoth),
 * and plain text. Rejects anything that isn't a real document — an unknown
 * extension, an oversized file, or a file whose extracted "text" is mostly
 * non-printable bytes (e.g. an .exe or image renamed to .pdf).
 */
export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return Response.json({ error: "No file was uploaded." }, { status: 400 });
    }

    if (file.size > MAX_BYTES) {
      return Response.json({ error: "That file is too large (max 10 MB)." }, { status: 413 });
    }

    const name = file.name || "resume";
    const ext = name.toLowerCase().split(".").pop() || "";
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return Response.json(
        { error: "Unsupported file type. Please upload a PDF, DOCX, or TXT resume." },
        { status: 415 },
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    let text = "";
    if (ext === "pdf" || file.type === "application/pdf") {
      const { extractText, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(new Uint8Array(buffer));
      const res = await extractText(pdf, { mergePages: true });
      text = Array.isArray(res.text) ? res.text.join("\n") : res.text;
    } else if (ext === "docx" || ext === "doc" || file.type.includes("word") || file.type.includes("officedocument")) {
      const mammoth = await import("mammoth");
      const extractRawText = (mammoth.default ?? mammoth).extractRawText;
      const res = await extractRawText({ buffer });
      text = res.value;
    } else {
      // txt / md / rtf → best-effort UTF-8 decode
      text = buffer.toString("utf-8");
    }

    text = text
      .replace(/\r\n/g, "\n")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

    if (!text) {
      return Response.json(
        { error: "Couldn't read any text from that file (a scanned image PDF?). Try pasting the resume instead." },
        { status: 422 },
      );
    }

    // Guard against binaries renamed to a document extension: real text is
    // almost entirely printable, whereas decoded binary is mostly control
    // characters and Unicode replacement characters.
    if (readableRatio(text) < 0.85) {
      return Response.json(
        { error: "That file doesn't look like a text document. Please upload a real PDF, DOCX, or TXT resume." },
        { status: 422 },
      );
    }

    if (text.length > MAX_CHARS) text = text.slice(0, MAX_CHARS);

    return Response.json({ text, filename: name });
  } catch {
    // A parser throwing usually means the bytes aren't the claimed format.
    return Response.json(
      { error: "Could not read that file — please upload a valid PDF, DOCX, or TXT resume." },
      { status: 422 },
    );
  }
}

/** Fraction of the first chunk that is ordinary printable/whitespace text. */
function readableRatio(s: string): number {
  const sample = s.slice(0, 5000);
  let total = 0;
  let ok = 0;
  for (const ch of sample) {
    total++;
    const c = ch.codePointAt(0) ?? 0;
    if (c === 0xfffd) continue; // Unicode replacement char = failed decode
    if (c === 9 || c === 10 || c === 13) {
      ok++;
      continue;
    }
    if (c < 32) continue; // other control characters
    ok++;
  }
  return total === 0 ? 0 : ok / total;
}
