import type { NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MAX_CHARS = 24_000;

/**
 * Extract plain text from an uploaded CV so it can be dropped into the resume
 * field. Supports PDF (unpdf), DOCX (mammoth), and plain text. Everything runs
 * server-side; the client just uploads the file and gets text back.
 */
export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return Response.json({ error: "No file was uploaded." }, { status: 400 });
    }

    const name = file.name || "resume";
    const ext = name.toLowerCase().split(".").pop() || "";
    const buffer = Buffer.from(await file.arrayBuffer());

    let text = "";
    if (ext === "pdf" || file.type === "application/pdf") {
      const { extractText, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(new Uint8Array(buffer));
      const res = await extractText(pdf, { mergePages: true });
      text = Array.isArray(res.text) ? res.text.join("\n") : res.text;
    } else if (ext === "docx" || file.type.includes("word") || file.type.includes("officedocument")) {
      const mammoth = await import("mammoth");
      const extractRawText = (mammoth.default ?? mammoth).extractRawText;
      const res = await extractRawText({ buffer });
      text = res.value;
    } else {
      // txt / md / anything else → best-effort UTF-8 decode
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
    if (text.length > MAX_CHARS) text = text.slice(0, MAX_CHARS);

    return Response.json({ text, filename: name });
  } catch (err) {
    return Response.json({ error: `Could not read that file: ${(err as Error).message}` }, { status: 500 });
  }
}
