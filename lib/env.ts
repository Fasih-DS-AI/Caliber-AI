/**
 * Centralized, server-only environment access.
 *
 * Everything here reads secrets, so it must never be imported into a client
 * component. Keeping it in one place means the failure modes (missing key,
 * unconfigured Supabase) are handled consistently and surfaced with clear
 * messages instead of cryptic runtime errors deep in the agent.
 */

/** OpenAI is the primary provider (most reliable tool-calling). */
export function getOpenAIApiKey(): string | undefined {
  return process.env.OPENAI_API_KEY || undefined;
}

export function getOpenAIModel(): string {
  return process.env.OPENAI_MODEL || "gpt-4o-mini";
}

/**
 * All configured Gemini API keys, in order (fallback provider). Supports a
 * comma/newline-separated GEMINI_API_KEYS, plus GEMINI_API_KEY and
 * GEMINI_API_KEY_2..5. Returns [] when none are set.
 */
export function getGeminiApiKeys(): string[] {
  const keys: string[] = [];
  const push = (v?: string) => {
    (v || "")
      .split(/[\n,]/)
      .map((k) => k.trim())
      .filter(Boolean)
      .forEach((k) => keys.push(k));
  };
  push(process.env.GEMINI_API_KEYS);
  push(process.env.GEMINI_API_KEY);
  push(process.env.GOOGLE_API_KEY);
  for (let i = 2; i <= 5; i++) push(process.env[`GEMINI_API_KEY_${i}`]);
  return Array.from(new Set(keys));
}

/**
 * Gemini model id. Defaults to gemini-2.5-flash-lite, which has the most usable
 * free-tier quota (the flash daily free quota is very small). For higher-quality
 * assessments, set GEMINI_MODEL=gemini-2.5-flash (recommended once billing is
 * enabled on the Gemini API).
 */
export function getGeminiModel(): string {
  return process.env.GEMINI_MODEL || "gemini-2.5-flash-lite";
}

/** Optional web-search key. When absent, the web_search tool degrades gracefully. */
export function getTavilyApiKey(): string | undefined {
  return process.env.TAVILY_API_KEY || undefined;
}

export interface SupabaseConfig {
  url: string;
  serviceRoleKey: string;
}

/**
 * Supabase is used entirely server-side with the service role key. Returns null
 * (rather than throwing) when unconfigured so the agent still runs locally
 * without a database — persistence is simply skipped and the UI is told so.
 */
export function getSupabaseConfig(): SupabaseConfig | null {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) return null;
  return { url, serviceRoleKey };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}
