-- Caliber — AI Recruiting Screener
-- Supabase schema. Run this in the Supabase SQL editor (or via `supabase db push`).
--
-- Design notes:
--   * No end-user auth. Reviewers can open the live URL and use it immediately.
--   * The browser NEVER talks to Supabase directly. All DB access happens in
--     Next.js server routes using the SERVICE ROLE key, so RLS is enabled with
--     no public policies (the service role bypasses RLS; the anon key is blocked).
--   * A client-generated `session_id` (localStorage) groups a visitor's
--     screenings without requiring an account.

create extension if not exists "pgcrypto";

-- One row per screening run (JD + resume -> structured scorecard).
create table if not exists public.screenings (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  session_id     text not null,                    -- anonymous visitor id
  job_title      text not null default '',
  job_description text not null default '',
  candidate_name text not null default '',
  resume_text    text not null default '',
  status         text not null default 'pending',  -- pending | running | completed | error
  overall_score  integer,                          -- 0-100 (from the scoring tool)
  verdict        text,                             -- strong_yes | yes | lean_no | no
  report         jsonb,                            -- the full structured scorecard artifact
  trace          jsonb,                            -- harness activity: summary + steps
  error          text
);

create index if not exists screenings_session_created_idx
  on public.screenings (session_id, created_at desc);

-- Reserved for future follow-up chat about a candidate.
create table if not exists public.messages (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  screening_id uuid not null references public.screenings (id) on delete cascade,
  role         text not null,                      -- user | assistant | system | tool
  content      text not null default '',
  meta         jsonb
);

create index if not exists messages_screening_created_idx
  on public.messages (screening_id, created_at asc);

-- Keep updated_at fresh on screenings.
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists screenings_set_updated_at on public.screenings;
create trigger screenings_set_updated_at
  before update on public.screenings
  for each row execute function public.set_updated_at();

-- Lock the tables down. All access is server-side via the service role, which
-- bypasses RLS. With RLS enabled and no policies, the public anon key gets nothing.
alter table public.screenings enable row level security;
alter table public.messages   enable row level security;

-- The service role bypasses RLS but still needs table privileges. Supabase
-- usually sets these via default privileges, but grant explicitly to be safe.
grant usage on schema public to service_role;
grant all privileges on public.screenings to service_role;
grant all privileges on public.messages   to service_role;
