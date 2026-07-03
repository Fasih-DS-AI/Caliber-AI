# Caliber — AI Recruiting Screener

A focused **LangGraph Deep Agent** that screens one candidate against one role and returns an
evidence-based scorecard, must-have checks, tailored interview questions, and draft outreach — the
kind of first pass a recruiter or hiring manager does before deciding whether to spend 30 minutes on
a call.

Built for the Z360 take-home. The domain (recruiting) mirrors Z360's own hiring workflow, needs only
a single LLM key to run, and is demoable in one click via **Load sample**.

---

## The problem it solves

Screening resumes is high-volume, inconsistent, and quietly biased. Two recruiters score the same
resume differently; the same recruiter scores differently at 9am and 5pm; and "gut feel" quietly
leans on name, school, or gaps. Caliber turns a job description + a resume into a **consistent,
evidence-cited scorecard** in under a minute, with a fixed weighted rubric, hard must-have gating, and
an independent fairness review.

## What it does (one capability, done well)

Paste a **job description** and a **candidate resume** → the agent:

1. **Plans** its work (visible to-do list).
2. **Extracts requirements**, marks must-haves, and **scores** every rubric dimension 1–5 with
   evidence — the scoring math is deterministic (see below).
3. **Guarantees an outreach draft** (personalized invite, or a respectful decline).
4. Runs an **independent fairness review** (a second, adversarial agent pass).
5. Produces a structured **scorecard**: recommendation, 0–100 fit score, per-dimension breakdown,
   must-have status, strengths/concerns, interview questions, and outreach — all persisted so you can
   revisit it from the history sidebar.

Every step streams to the UI live, so you can watch the harness work rather than staring at a spinner.

---

## The harness design (the interesting part)

Caliber is a real agent harness, not a chatbot with a system prompt. Concretely:

- **LangGraph Deep Agent** (`deepagents`) provides the batteries: a planning tool (`write_todos`) and
  a virtual filesystem scratchpad, all as a compiled LangGraph graph we stream.
- **Domain knowledge as data** — the scoring rubric (dimensions, weights, verdict bands) lives in
  [`lib/agent/rubric.ts`](lib/agent/rubric.ts) and is injected into the system prompt, so the
  instructions can never drift from the math.
- **Custom tools that own the mechanics, not the judgment** ([`lib/agent/tools.ts`](lib/agent/tools.ts)):
  - `evaluate_candidate` — the model supplies requirement checks and a 1–5 rating **with evidence**
    per dimension; the tool applies the fixed weights, computes the 0–100 score, maps it to a verdict
    band, and **caps the recommendation when a must-have is unmet** (a gate, not a deduction). Keeping
    this out of the LLM is what makes scores reproducible and comparable across candidates.
  - `save_screening_report` — validates the final report against a Zod schema and hands it to the
    server as the structured artifact.
- **Guaranteed deliverables** — if the model omits the outreach email, a dedicated `draftOutreach`
  pass fills it, so the "draft outreach" capability is always delivered.

Then a **verification layer** runs before the scorecard is finalized — this is what makes the output
trustworthy for a hiring decision rather than a plausible-sounding guess:

- **PII-blind scoring** ([`redact.ts`](lib/agent/redact.ts)) — the candidate's name, email, and profile
  links are redacted from the resume *before* the agent scores it, so the assessment can't lean on
  name-based ethnicity/gender. The real name is re-attached afterward for the outreach draft.
- **Calibrated ratings** — explicit 1–5 anchors ("a 5 is rare; what would drop this one point?") push
  the model to discriminate instead of handing out straight 5s.
- **Evidence grounding** ([`grounding.ts`](lib/agent/grounding.ts)) — every cited evidence claim is
  checked against the resume text (lenient on paraphrase, strict on figures). Fabricated metrics or
  off-resume claims get flagged.
- **Closed-loop reviewer** — an independent, *structured* review pass (`runBiasReview`) returns a
  concern flag; a concern **or** a grounding miss actually **lowers the report's confidence** and
  surfaces a caution. The review changes the outcome, it doesn't just decorate it.

### Architecture

```
Browser (Next.js, Tailwind, shadcn/ui)
  │  POST /api/screen   (NDJSON stream of harness events)
  ▼
Route handler (Node runtime)
  │  builds the Deep Agent, streams graph events → {plan, tool, subagent, artifact}
  ▼
LangGraph Deep Agent (deepagents) ── Gemini (via @langchain/google-genai)
  ├─ write_todos            (planning, built in)
  ├─ evaluate_candidate     (custom: gating + weighted scoring)
  └─ save_screening_report  (custom: validated artifact)
        │
        ├─ draftOutreach     (reviewer pass — guarantees outreach)
        └─ runBiasReview     (reviewer pass — fairness audit)
  │
  ▼
Supabase (Postgres)  ── screenings + reports persisted; history sidebar
```

---

## Tech stack

| Layer     | Choice |
| --------- | ------ |
| Frontend  | Next.js 16 (App Router), Tailwind CSS v4, shadcn/ui |
| Agent     | LangGraph Deep Agents (`deepagents`) on LangChain v1 |
| Model     | OpenAI (`@langchain/openai`) — primary; Google Gemini fallback with multi-key rotation |
| CV upload | PDF/DOCX/TXT text extraction (`unpdf`, `mammoth`) |
| UI motion | `motion` (Framer Motion) — animated score gauge, staggered reveals |
| Backend   | Supabase (Postgres) for persistence |
| Deploy    | Vercel |

---

## Getting started (local)

### Prerequisites
- Node.js 20+ (this was built and tested on Node 24)
- An OpenAI API key — https://platform.openai.com/api-keys (or a Gemini key as fallback)

### 1. Install and configure
```bash
npm install
cp .env.example .env.local
```
Fill in `.env.local`:
```
OPENAI_API_KEY=sk-...
OPENAI_MODEL=gpt-4o-mini                   # cheap + reliable; bump to gpt-4o for more depth
# Optional (enables history):
SUPABASE_URL=https://YOUR-PROJECT.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
```

### 2. Supabase (optional but recommended)
Create a project, then run [`supabase/schema.sql`](supabase/schema.sql) in the SQL editor. All DB
access is server-side with the **service role** key; the browser never touches Supabase, so RLS is on
with no public policies. Without Supabase the app still runs fully — history is just disabled.

### 3. Run
```bash
npm run dev      # http://localhost:3000
```
Click **Load sample** → **Run screening**.

---

## Deploying to Vercel
1. Push this repo to GitHub.
2. Import it in Vercel (framework auto-detected as Next.js).
3. Add the same environment variables from `.env.local` in **Project → Settings → Environment
   Variables**.
4. Deploy. The `/api/screen` route runs on the Node runtime with `maxDuration = 60`.

---

## Model provider

**OpenAI is the default** (`OPENAI_API_KEY`) — its tool-calling is the most reliable and one screening
costs a fraction of a cent on `gpt-4o-mini`. Bump `OPENAI_MODEL` to `gpt-4o` for deeper reports.

**Gemini fallback:** if `OPENAI_API_KEY` is empty and `GEMINI_API_KEYS` is set, the agent runs on
Gemini instead. Gemini's free tier is capped at ~20 requests/day **per key**, so you can supply several
comma-separated keys and the agent rotates to the next one automatically on a quota (429), blocked-key
(403), or overload (503) error. Rate-limit errors are surfaced to the user as a friendly message, and
if the free model stalls before finishing, the run is retried automatically.

---

## Design decisions & tradeoffs

- **Recruiting domain** — mirrors Z360's world, is highly demoable, and needs only one LLM key (no
  mandatory web search), so reviewers can test it without setup.
- **OpenAI primary, Gemini fallback** — OpenAI's tool-calling is the most reliable. The provider is
  chosen at runtime from env, so the app isn't locked to one vendor.
- **One `evaluate_candidate` tool instead of several** — fewer tools = more reliable function-calling
  and fewer model round-trips.
- **Fairness review as a server pass, not a native sub-agent** — a native sub-agent injects the deep
  agent's `task` tool, which some models handle poorly. A dedicated reviewer pass is more robust and
  easier to surface in the UI.
- **Non-streaming model calls** — token streaming is unnecessary (the harness timeline streams from
  graph node updates) and the Gemini SDK's stream parser is flaky, so calls use the non-streaming path.
- **Automatic retry + multi-key rotation** — if a run stalls before finishing it is retried; on the
  Gemini fallback, quota/blocked-key/overload errors rotate to the next key mid-run.
- **Anonymous sessions** — no login; a per-browser id groups history so reviewers can just open and use.

## Failure modes handled
- Missing/invalid model key → clear error at the source; provider auto-selected from env.
- Supabase unconfigured → persistence degrades to a no-op; the agent still runs.
- Model omits array fields / outreach → tolerant schema + a guaranteed outreach pass (no crash).
- Model stalls / rate limits / overload → retried and (on Gemini) key-rotated; otherwise surfaced to
  the UI as a friendly error with the run row saved as `error`.
- Scanned-image CV with no text layer → the upload endpoint returns a clear "try pasting" message.

## What I'd build next (with more time)
- Batch mode: rank a whole candidate pool against one JD.
- OCR for scanned/image-only PDFs (text-layer extraction is already in place).
- Recruiter feedback loop to calibrate rubric weights per role.
- Real auth + team workspaces, and RLS policies per user.
- Optional web-research tool (Tavily) for company/tech context (scaffolding is already in place).

## Project structure
```
app/
  api/screen/route.ts          # streaming agent endpoint (NDJSON)
  api/screenings/…             # history list + detail
  page.tsx, layout.tsx
components/screener/            # form, live harness panel, scorecard, history
lib/agent/                      # rubric, prompt, tools, report schema, agent builder
lib/supabase/server.ts          # server-side persistence
supabase/schema.sql             # database schema
```
