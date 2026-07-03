import type { NextRequest } from "next/server";

import { isSupabaseConfigured } from "@/lib/env";
import { SESSION_HEADER } from "@/lib/session";
import { listScreenings } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** List the current visitor's screenings for the history sidebar. */
export async function GET(req: NextRequest) {
  const sessionId =
    req.headers.get(SESSION_HEADER) || req.nextUrl.searchParams.get("sessionId") || "";

  if (!sessionId) {
    return Response.json({ screenings: [], supabaseConfigured: isSupabaseConfigured() });
  }

  try {
    const screenings = await listScreenings(sessionId);
    return Response.json({ screenings, supabaseConfigured: isSupabaseConfigured() });
  } catch (err) {
    return Response.json(
      { error: (err as Error).message, screenings: [], supabaseConfigured: isSupabaseConfigured() },
      { status: 500 },
    );
  }
}
