// SPDX-License-Identifier: AGPL-3.0-only
/**
 * OpenAI Responses API adapter for the intent proxy (server-side only; the key never reaches the browser).
 * Endpoint: POST {base}/responses, `Authorization: Bearer <key>`. Docs fetched 2026-12-03 from developers.openai.com:
 * pricing, deprecations, models/gpt-6-luna (reasoning.effort none ... max), guides/structured-outputs
 * (`text.format` type json_schema, strict, additionalProperties false).
 *
 * Default model gpt-6-luna: the cheapest active text model listed with structured outputs ($0.10 / $0.50 per 1M
 * tokens). gpt-5-nano is cheaper ($0.05 / $0.40) but deprecated with shutdown on 2026-12-11, before judging.
 * Same prompt and schema as the Gemini adapter, same contract out; no tools; `store: false` (no stored response).
 */
import { RESPONSE_SCHEMA, SYSTEM_INSTRUCTION, UpstreamError, errorReason, failureFor, type Usage } from './gemini';

export interface OpenAIConfig {
  apiKey: string;
  /** Default gpt-6-luna. Change with OPENAI_MODEL. */
  model?: string;
  /** none (default), minimal, low, medium or high, as the model supports. */
  reasoningEffort?: string;
  /** Hard cap per request, including reasoning tokens. */
  maxOutputTokens?: number;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

export const OPENAI_DEFAULTS = { model: 'gpt-6-luna', reasoningEffort: 'none', maxOutputTokens: 256, baseUrl: 'https://api.openai.com/v1' } as const;

/** Standard-tier USD per 1M tokens (output includes reasoning), fetched 2026-12-03. For eval estimates only. */
export const OPENAI_PRICES: Record<string, { until?: string; input: number; output: number }[]> = {
  'gpt-6-luna': [{ input: 0.1, output: 0.5 }],
  'gpt-5-nano': [{ until: '2026-12-11 (shutdown)', input: 0.05, output: 0.4 }],
};

const STRICT_SCHEMA = { ...RESPONSE_SCHEMA, additionalProperties: false };

export function openaiRequest(text: string, channel: string, cfg: OpenAIConfig) {
  return {
    model: cfg.model || OPENAI_DEFAULTS.model,
    instructions: SYSTEM_INSTRUCTION,
    input: [{ role: 'user', content: JSON.stringify({ guest_arrived_by: channel, player_line: text }) }],
    // No `tools`: no web search, file search, code interpreter or function calls.
    text: { format: { type: 'json_schema', name: 'intent', strict: true, schema: STRICT_SCHEMA } },
    reasoning: { effort: cfg.reasoningEffort ?? OPENAI_DEFAULTS.reasoningEffort },
    max_output_tokens: cfg.maxOutputTokens ?? OPENAI_DEFAULTS.maxOutputTokens,
    store: false,
  };
}

/** Extracts {intent, confidence, abstained}. A refusal or content filter becomes an abstention. */
export function readOpenAIResponse(json: unknown): { result: Record<string, unknown>; usage: Usage } {
  const o = (json ?? {}) as Record<string, any>;
  const u = o.usage ?? {};
  const reasoning = Number(u.output_tokens_details?.reasoning_tokens) || 0;
  const usage: Usage = { promptTokens: Number(u.input_tokens) || 0, outputTokens: Math.max(0, (Number(u.output_tokens) || 0) - reasoning), thoughtTokens: reasoning };
  const abstain = { result: { intent: null, confidence: 0, abstained: true }, usage };
  if (o.status === 'incomplete') {
    if (o.incomplete_details?.reason === 'content_filter') return abstain;
    throw new UpstreamError('truncated', undefined, usage);
  }
  const parts: any[] = (Array.isArray(o.output) ? o.output : []).filter((x: any) => x?.type === 'message').flatMap((m: any) => (Array.isArray(m.content) ? m.content : []));
  if (parts.some((p) => p?.type === 'refusal')) return abstain;
  const text = parts.filter((p) => p?.type === 'output_text' && typeof p.text === 'string').map((p) => p.text).join('');
  let r: any; try { r = JSON.parse(text); } catch { throw new UpstreamError('malformed', undefined, usage); }
  if (!r || typeof r !== 'object') throw new UpstreamError('malformed', undefined, usage);
  const none = r.intent === 'none' || r.abstained === true;
  return { result: { intent: none ? null : r.intent, confidence: r.confidence, abstained: none }, usage };
}

export function createOpenAIUpstream(cfg: OpenAIConfig) {
  const model = cfg.model || OPENAI_DEFAULTS.model;
  const base = (cfg.baseUrl || OPENAI_DEFAULTS.baseUrl).replace(/\/$/, '');
  const fetchImpl = cfg.fetchImpl ?? fetch;
  const auth = { authorization: `Bearer ${cfg.apiKey}` };
  return {
    name: 'openai' as const,
    model,
    reasoningEffort: cfg.reasoningEffort ?? OPENAI_DEFAULTS.reasoningEffort,
    maxOutputTokens: cfg.maxOutputTokens ?? OPENAI_DEFAULTS.maxOutputTokens,
    async classify(text: string, channel: string, signal: AbortSignal) {
      let res: Response;
      try { res = await fetchImpl(`${base}/responses`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify(openaiRequest(text, channel, { ...cfg, model })), signal }); }
      catch { throw new UpstreamError(signal.aborted ? 'timeout' : 'network'); }
      if (!res.ok) throw failureFor(res.status, res.headers?.get?.('retry-after') ?? null, await errorReason(res));
      let json: unknown; try { json = await res.json(); } catch { throw new UpstreamError('malformed'); }
      return readOpenAIResponse(json);
    },
    /** GET /models/{model}: metadata only, nothing generated. */
    async modelAvailable(signal?: AbortSignal): Promise<boolean> {
      const res = await fetchImpl(`${base}/models/${encodeURIComponent(model)}`, { method: 'GET', headers: auth, signal });
      if (res.status === 404) return false;
      if (!res.ok) throw failureFor(res.status, null, await errorReason(res));
      return true;
    },
  };
}
export type OpenAIUpstream = ReturnType<typeof createOpenAIUpstream>;
