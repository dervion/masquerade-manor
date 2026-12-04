// SPDX-License-Identifier: AGPL-3.0-only
// OpenAI adapter and provider selection, against a fake fetch (no network, no cost).
import { describe, expect, it, vi } from 'vitest';
import { INTENT_IDS } from '../src/domain/intents';
import { createOpenAIUpstream, openaiRequest, readOpenAIResponse } from '../server/openai';
import { createIntentHandler } from '../server/intentProxy';
import { upstreamFromEnv } from '../server/upstream';
import type { UpstreamError } from '../server/gemini';

const KEY = 'test-openai-key-not-real';
const reply = (obj: unknown, extra: Record<string, unknown> = {}) => ({ status: 'completed', output: [{ type: 'reasoning', summary: [] }, { type: 'message', content: [{ type: 'output_text', text: JSON.stringify(obj) }] }], usage: { input_tokens: 600, output_tokens: 30, output_tokens_details: { reasoning_tokens: 10 } }, ...extra });
const ok = (j: unknown) => new Response(JSON.stringify(j), { status: 200 });
const req = (text = 'Who are you really?') => ({ method: 'POST', clientId: 'c1', body: { text, locale: 'en', context: { channel: 'email' } } });

describe('OpenAI request', () => {
  it('calls the Responses API for gpt-6-luna with a Bearer key, no reasoning, a token cap, strict JSON schema, no tools, not stored', async () => {
    const f = vi.fn(async () => ok(reply({ intent: 'verify_identity', confidence: 0.9, abstained: false })));
    await createOpenAIUpstream({ apiKey: KEY, fetchImpl: f as any }).classify('Who are you?', 'email', new AbortController().signal);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.openai.com/v1/responses');
    expect(url).not.toContain(KEY);
    expect((init.headers as Record<string, string>).authorization).toBe(`Bearer ${KEY}`);
    const b = JSON.parse(String(init.body));
    expect([b.model, b.reasoning.effort, b.max_output_tokens, b.store]).toEqual(['gpt-6-luna', 'none', 256, false]);
    expect(b.text.format).toMatchObject({ type: 'json_schema', strict: true, name: 'intent' });
    expect(b.text.format.schema.additionalProperties).toBe(false);
    expect(b.text.format.schema.properties.intent.enum).toEqual([...INTENT_IDS, 'none']);
    expect(b.tools).toBeUndefined();
    expect(JSON.parse(b.input[0].content)).toEqual({ guest_arrived_by: 'email', player_line: 'Who are you?' });
  });
  it('model, effort and cap come from configuration', () => {
    const b = openaiRequest('x', 'sms', { apiKey: KEY, model: 'gpt-5-nano', reasoningEffort: 'minimal', maxOutputTokens: 128 });
    expect([b.model, b.reasoning.effort, b.max_output_tokens]).toEqual(['gpt-5-nano', 'minimal', 128]);
  });
});

describe('OpenAI response', () => {
  it('reads the message, ignores reasoning items, and splits reasoning tokens out of output tokens', () => {
    const r = readOpenAIResponse(reply({ intent: 'question_urgency', confidence: 0.8, abstained: false }));
    expect(r.result).toEqual({ intent: 'question_urgency', confidence: 0.8, abstained: false });
    expect(r.usage).toEqual({ promptTokens: 600, outputTokens: 20, thoughtTokens: 10 });
  });
  it('"none", a refusal and a content filter become abstentions; truncation and junk are errors that keep their usage', () => {
    expect(readOpenAIResponse(reply({ intent: 'none', confidence: 0.1, abstained: true })).result.abstained).toBe(true);
    expect(readOpenAIResponse({ status: 'completed', output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'no' }] }] }).result.abstained).toBe(true);
    expect(readOpenAIResponse({ status: 'incomplete', incomplete_details: { reason: 'content_filter' } }).result.abstained).toBe(true);
    let e: UpstreamError | undefined;
    try { readOpenAIResponse({ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' }, usage: { input_tokens: 600, output_tokens: 256 } }); } catch (x) { e = x as UpstreamError; }
    expect([e?.kind, e?.usage?.outputTokens]).toEqual(['truncated', 256]);
    expect(() => readOpenAIResponse({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: 'nope' }] }] })).toThrow('malformed');
  });
  it('maps 429, 404, 401 and model_not_found, from the status or the error code', async () => {
    const at = async (status: number, body: unknown = {}) => {
      const g = createOpenAIUpstream({ apiKey: KEY, fetchImpl: (async () => new Response(JSON.stringify(body), { status })) as any });
      try { await g.classify('x', 'sms', new AbortController().signal); return null; } catch (e) { return (e as UpstreamError).kind; }
    };
    expect(await at(429, { error: { type: 'insufficient_quota' } })).toBe('quota');
    expect(await at(404)).toBe('model_unavailable');
    expect(await at(400, { error: { code: 'model_not_found' } })).toBe('model_unavailable');
    expect(await at(401, { error: { code: 'invalid_api_key' } })).toBe('auth');
    expect(await at(500)).toBe('server');
  });
});

describe('proxy and selection with OpenAI', () => {
  it('only validated fields reach the game; a truncated answer still counts against the budget', async () => {
    let n = 0;
    const f = (async () => (n++ === 0 ? ok(reply({ intent: 'ask_purpose', confidence: 0.85, abstained: false })) : ok({ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' }, usage: { input_tokens: 600, output_tokens: 256 } }))) as any;
    const h = createIntentHandler({ upstream: createOpenAIUpstream({ apiKey: KEY, fetchImpl: f }), tokenBudget: { maxTokens: 10_000, windowMs: 86_400_000 } });
    expect((await h(req())).body).toEqual({ intent: 'ask_purpose', confidence: 0.85, abstained: false, intent_set: 'v1', known_intents: 9 });
    expect(await h(req())).toMatchObject({ status: 502, failure: 'truncated' });
    expect(h.tokensUsed()).toBe(630 + 856);
  });
  it('OPENAI_API_KEY alone selects OpenAI with gpt-6-luna and effort none; Gemini wins when both keys are set unless INTENT_PROVIDER says otherwise', () => {
    expect(upstreamFromEnv({ OPENAI_API_KEY: KEY }).describe).toEqual({ provider: 'openai', model: 'gpt-6-luna', reasoningEffort: 'none', maxOutputTokens: 256, tokenBudgetPerDay: 3_000_000 });
    expect(upstreamFromEnv({ OPENAI_API_KEY: KEY, GEMINI_API_KEY: 'g' }).describe.provider).toBe('gemini');
    expect(upstreamFromEnv({ OPENAI_API_KEY: KEY, GEMINI_API_KEY: 'g', INTENT_PROVIDER: 'openai' }).describe.provider).toBe('openai');
    expect(upstreamFromEnv({ OPENAI_API_KEY: KEY, OPENAI_REASONING_EFFORT: 'max' }).problem).toMatch(/OPENAI_REASONING_EFFORT/);
    expect(upstreamFromEnv({ INTENT_PROVIDER: 'openai' }).problem).toMatch(/OPENAI_API_KEY/);
    expect(JSON.stringify(upstreamFromEnv({ OPENAI_API_KEY: KEY }).describe)).not.toContain(KEY);
  });
  it('the availability check uses GET /models/{id} and reports a retired model as unavailable', async () => {
    const seen: string[] = [];
    const g = createOpenAIUpstream({ apiKey: KEY, fetchImpl: (async (u: string, i: RequestInit) => { seen.push(`${i.method} ${u}`); return new Response('{}', { status: u.endsWith('gpt-6-luna') ? 200 : 404 }); }) as any });
    expect(await g.modelAvailable()).toBe(true);
    expect(seen).toEqual(['GET https://api.openai.com/v1/models/gpt-6-luna']);
    expect(await createOpenAIUpstream({ apiKey: KEY, model: 'gpt-5-nano', fetchImpl: (async () => new Response('{}', { status: 404 })) as any }).modelAvailable()).toBe(false);
  });
});
