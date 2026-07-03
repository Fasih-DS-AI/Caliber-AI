import { ChatGoogleGenerativeAI } from "@langchain/google-genai";

/**
 * A Gemini chat model that transparently rotates across multiple API keys.
 *
 * Gemini's free tier caps each key at ~20 requests/day, and one screening makes
 * several model calls. On a quota / 429 error this swaps to the next key mid-run
 * and retries the same call, so a single screening can span several free-tier
 * keys seamlessly — the agent never sees the failure.
 *
 * We reuse the library's own client construction (one `client` per key) instead
 * of rebuilding request config by hand, so there is nothing brittle to keep in
 * sync with the underlying SDK.
 */

// Persisted across requests (per server instance) so the next run resumes from
// the last working key instead of re-hitting an exhausted one every time.
let sharedIndex = 0;

interface RotatingModelFields {
  apiKeys: string[];
  model: string;
  temperature?: number;
  maxOutputTokens?: number;
  maxRetries?: number;
  thinkingConfig?: { thinkingBudget?: number };
  disableStreaming?: boolean;
}

function isQuotaError(err: unknown): boolean {
  const e = err as { status?: number; message?: string } | undefined;
  const msg = (e?.message || "").toLowerCase();
  return (
    e?.status === 429 ||
    msg.includes("429") ||
    msg.includes("too many requests") ||
    msg.includes("quota") ||
    msg.includes("resource_exhausted") ||
    msg.includes("rate limit")
  );
}

/** Key-specific failures (bad/blocked/denied key) — rotate to a different key. */
function isKeyError(err: unknown): boolean {
  const e = err as { status?: number; message?: string } | undefined;
  const msg = (e?.message || "").toLowerCase();
  return (
    e?.status === 401 ||
    e?.status === 403 ||
    msg.includes("401") ||
    msg.includes("403") ||
    msg.includes("denied access") ||
    msg.includes("permission denied") ||
    msg.includes("permission_denied") ||
    msg.includes("api key not valid") ||
    msg.includes("api_key_invalid") ||
    msg.includes("invalid api key") ||
    msg.includes("unauthorized")
  );
}

/** Transient, retry-worthy errors — Gemini "high demand" spikes, gateway blips. */
function isTransientError(err: unknown): boolean {
  const e = err as { status?: number; message?: string } | undefined;
  const msg = (e?.message || "").toLowerCase();
  return (
    e?.status === 500 ||
    e?.status === 502 ||
    e?.status === 503 ||
    e?.status === 504 ||
    msg.includes("503") ||
    msg.includes("500 internal") ||
    msg.includes("unavailable") ||
    msg.includes("high demand") ||
    msg.includes("overloaded") ||
    msg.includes("fetch failed") ||
    msg.includes("econnreset") ||
    msg.includes("etimedout")
  );
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class RotatingChatGoogleGenerativeAI extends ChatGoogleGenerativeAI {
  private readonly clients: unknown[];
  private index: number;

  constructor(fields: RotatingModelFields) {
    const { apiKeys, ...rest } = fields;
    const keys = apiKeys.length ? apiKeys : [""];
    super({ ...rest, apiKey: keys[0] });

    const selfClient = (this as unknown as { client: unknown }).client;
    this.clients = keys.map((key, i) =>
      i === 0 ? selfClient : (new ChatGoogleGenerativeAI({ ...rest, apiKey: key }) as unknown as { client: unknown }).client,
    );

    this.index = Math.min(sharedIndex, this.clients.length - 1);
    this.setClient(this.index);

    // IMPORTANT: @langchain/core reads `this.disableStreaming` but never assigns
    // it from constructor fields, so passing it is a no-op. Set it directly so
    // every call takes the non-streaming path — this both avoids the Gemini SDK's
    // flaky stream parser AND routes all calls through completionWithRetry (below)
    // where key rotation happens.
    (this as unknown as { disableStreaming: boolean }).disableStreaming = true;
  }

  private setClient(i: number) {
    (this as unknown as { client: unknown }).client = this.clients[i];
  }

  private rotate(): boolean {
    if (this.index >= this.clients.length - 1) return false;
    this.index += 1;
    sharedIndex = this.index;
    this.setClient(this.index);
    return true;
  }

  // Override the single non-streaming call point to add key rotation + transient
  // retry. Typed loosely to satisfy the override without importing SDK internals.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async completionWithRetry(request: any, options?: any): Promise<any> {
    const maxTransientRetries = 4;
    let transientRetries = 0;
    for (;;) {
      try {
        const client = (this as unknown as {
          client: { generateContent: (r: unknown, o: unknown) => Promise<unknown> };
        }).client;
        return await client.generateContent(request, { signal: options?.signal });
      } catch (err) {
        const e = err as { message?: string; status?: number };
        if (e?.message?.includes("400 Bad Request")) e.status = 400;

        // Quota / rate limit, or a bad/blocked key → move to the next key.
        if ((isQuotaError(err) || isKeyError(err)) && this.rotate()) continue;

        // Transient (503 "high demand", gateway blips) → back off and retry the
        // same key; these usually clear within a couple of seconds.
        if (isTransientError(err) && transientRetries < maxTransientRetries && !options?.signal?.aborted) {
          transientRetries += 1;
          await sleep(Math.min(700 * 2 ** (transientRetries - 1), 6000));
          continue;
        }
        throw err;
      }
    }
  }
}
