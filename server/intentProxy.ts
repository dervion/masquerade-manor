// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import { INTENT_IDS, MAX_TEXT_LENGTH, REQUEST_TIMEOUT_MS } from '../src/domain/intents';
import { parseIntentResponse } from '../src/services/intent/parse';
import { UpstreamError, type UpstreamFailure, type Usage } from './gemini';

/** `timeoutMs`: what is left of the player's 2.5 s budget after limits and budget checks (defaults to the full budget). */
export interface ProxyRequest { method: string; clientId: string; body: unknown; timeoutMs?: number }
/** `failure`, `usage` and `retryAfterSec` are for the server's own stats and circuit; only `body` reaches the browser. */
export interface ProxyResponse { status: number; body: Record<string, unknown>; failure?: UpstreamFailure; usage?: Usage; retryAfterSec?: number }

/** A provider behind the proxy. Returns the raw result in the proxy contract; the proxy validates it. */
export interface Upstream {
  name: 'gemini' | 'openai' | 'custom';
  model?: string;
  classify(text: string, channel: string, signal: AbortSignal): Promise<{ result: unknown; usage?: Usage }>;
}

export interface ProxyConfig {
  /** Custom endpoint (the original contract, docs/service/INTENT_RECOGNITION_REQUIREMENTS.md). Used when `upstream` is absent. */
  apiUrl?: string;
  apiKey?: string;
  /** Any other provider, e.g. Gemini (server/gemini.ts). */
  upstream?: Upstream;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /** Max requests per client per window. */
  rateLimit?: { max: number; windowMs: number };
  /** Global cap on provider tokens (prompt + output + thinking) per window, across all clients. Checked before each
   *  call, so a window can overshoot by at most the requests already in flight (each bounded by maxOutputTokens). */
  tokenBudget?: { maxTokens: number; windowMs: number };
  now?: () => number;
}

const CHANNELS = ['email', 'sms', 'dm', 'call', 'letter'];
const err = (status: number, error: string, extra: Partial<ProxyResponse> = {}): ProxyResponse => ({ status, body: { error }, ...extra });

/** The original custom-endpoint upstream, unchanged in behaviour. */
export function customUpstream(apiUrl: string, apiKey: string, fetchImpl: typeof fetch = fetch): Upstream {
  return {
    name: 'custom',
    async classify(text, channel, signal) {
      let res: Response;
      try {
        res = await fetchImpl(apiUrl, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
          body: JSON.stringify({ capability: 'intent-recognition', intent_set: 'v1', text, locale: 'en', context: { channel } }),
          signal,
        });
      } catch { throw new UpstreamError(signal.aborted ? 'timeout' : 'network'); }
      if (!res.ok) throw new UpstreamError(res.status === 429 ? 'quota' : res.status >= 500 ? 'server' : 'bad_request');
      try { return { result: await res.json() }; } catch { throw new UpstreamError('malformed'); }
    },
  };
}

/**
 * Rate-limited, validating proxy for the external intent-recognition service.
 * Credentials come from configuration only. Player text is forwarded and never logged or stored.
 * The per-client limit here is a simple in-memory guard (dev server). Production limits live in server/prod.ts
 * (SQLite on Fly.io) and server/redisStore.ts (Upstash on Vercel).
 */
export function createIntentHandler(cfg: ProxyConfig) {
  const timeoutMs = cfg.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const limit = cfg.rateLimit ?? { max: 30, windowMs: 60_000 };
  const now = cfg.now ?? Date.now;
  const upstream = cfg.upstream ?? (cfg.apiUrl && cfg.apiKey ? customUpstream(cfg.apiUrl, cfg.apiKey, cfg.fetchImpl ?? fetch) : undefined);
  const hits = new Map<string, number[]>();
  const budget = { window: -1, used: 0 };

  function allowed(clientId: string): boolean {
    const t = now();
    const recent = (hits.get(clientId) ?? []).filter((x) => t - x < limit.windowMs);
    if (recent.length >= limit.max) { hits.set(clientId, recent); return false; }
    recent.push(t);
    hits.set(clientId, recent);
    if (hits.size > 5000) for (const [k, v] of hits) if (v.every((x) => t - x >= limit.windowMs)) hits.delete(k);
    return true;
  }
  const budgetLeft = () => {
    if (!cfg.tokenBudget) return true;
    const w = Math.floor(now() / cfg.tokenBudget.windowMs);
    if (w !== budget.window) { budget.window = w; budget.used = 0; }
    return budget.used < cfg.tokenBudget.maxTokens;
  };

  async function handle(req: ProxyRequest): Promise<ProxyResponse> {
    if (req.method !== 'POST') return err(405, 'bad_request');
    if (!upstream) return err(503, 'not_configured');
    if (!allowed(req.clientId)) return err(429, 'rate_limited');

    const b = req.body as Record<string, unknown> | null;
    if (typeof b !== 'object' || b === null) return err(400, 'bad_request');
    const text = typeof b.text === 'string' ? b.text.trim() : '';
    if (text.length < 1 || text.length > MAX_TEXT_LENGTH) return err(400, 'bad_request');
    if (b.locale !== 'en') return err(400, 'bad_request');
    const ctx = b.context as Record<string, unknown> | undefined;
    const channel = ctx?.channel;
    if (typeof channel !== 'string' || !CHANNELS.includes(channel)) return err(400, 'bad_request');
    if (!budgetLeft()) return err(503, 'unavailable', { failure: 'quota' });

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), Math.max(1, Math.min(timeoutMs, req.timeoutMs ?? timeoutMs)));
    try {
      const { result, usage } = await upstream.classify(text, channel, ctrl.signal);
      if (usage) budget.used += usage.promptTokens + usage.outputTokens + usage.thoughtTokens;
      const parsed = parseIntentResponse(result);
      if (!parsed) return err(502, 'unavailable', { failure: 'malformed', usage });
      // Only the validated fields are passed through; provider internals never reach the browser.
      return { status: 200, body: { intent: parsed.intent, confidence: parsed.confidence, abstained: parsed.abstained, intent_set: 'v1', known_intents: INTENT_IDS.length }, usage };
    } catch (e) {
      const failure = e instanceof UpstreamError ? e.kind : ctrl.signal.aborted ? 'timeout' : 'network';
      const usage = e instanceof UpstreamError ? e.usage : undefined;
      if (usage) budget.used += usage.promptTokens + usage.outputTokens + usage.thoughtTokens; // billed even though it failed
      return err(502, 'unavailable', { failure, usage, retryAfterSec: e instanceof UpstreamError ? e.retryAfterSec : undefined });
    } finally {
      clearTimeout(timer);
    }
  }
  return Object.assign(handle, { upstream, tokensUsed: () => (budgetLeft(), budget.used) });
}
