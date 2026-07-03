import type { NextRequest } from "next/server";

import { getScreening } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Fetch a single screening (with its full report + trace) to reopen from history. */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const screening = await getScreening(id);
    if (!screening) {
      return Response.json({ error: "Screening not found." }, { status: 404 });
    }
    return Response.json({ screening });
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 500 });
  }
}
