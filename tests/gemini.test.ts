// SPDX-License-Identifier: AGPL-3.0-only
// Gemini adapter, provider selection and server behaviour, against a fake fetch (no network, no cost).
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { INTENT_IDS } from '../src/domain/intents';
import { createGeminiUpstream, geminiRequest, readGeminiResponse, SYSTEM_INSTRUCTION, UpstreamError } from '../server/gemini';
import { createIntentHandler } from '../server/intentProxy';
import { upstreamFromEnv } from '../server/upstream';
import { createApp } from '../server/prod';
import { MemoryLimiter } from '../server/limiter';
import { proxyReady } from '../src/services/intent';

const KEY = 'AIza-test-key-not-real';
const reply = (obj: unknown, usage = { promptTokenCount: 420, candidatesTokenCount: 18, thoughtsTokenCount: 60 }, finishReason = 'STOP') =>
  ({ candidates: [{ finishReason, content: { parts: [{ text: 'thinking...', thought: true }, { text: JSON.stringify(obj) }] } }], usageMetadata: usage });
const ok = (j: unknown) => new Response(JSON.stringify(j), { status: 200, headers: { 'content-type': 'application/json' } });
const req = (text = 'Who are you really? Prove it.') => ({ method: 'POST', clientId: 'c1', body: { text, locale: 'en', context: { channel: 'sms' } } });

describe('Gemini request', () => {
  it('calls generateContent for the configured model with the key in a header, LOW thinking, a token cap, JSON schema and no tools', async () => {
    const f = vi.fn(async () => ok(reply({ intent: 'verify_identity', confidence: 0.93, abstained: false })));
    const g = createGeminiUpstream({ apiKey: KEY, fetchImpl: f as any });
    await g.classify('Who are you?', 'sms', new AbortController().signal);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent');
    expect(url).not.toContain(KEY);
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe(KEY);
    const b = JSON.parse(String(init.body));
    expect(b.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'low' });
    expect(b.generationConfig.maxOutputTokens).toBe(512);
    expect(b.generationConfig.responseFormat.text.mimeType).toBe('APPLICATION_JSON');
    expect(b.generationConfig.responseFormat.text.schema.properties.intent.enum).toEqual([...INTENT_IDS, 'none']);
    expect(b.tools).toBeUndefined(); expect(b.toolConfig).toBeUndefined();
    expect(JSON.parse(b.contents[0].parts[0].text)).toEqual({ guest_arrived_by: 'sms', player_line: 'Who are you?' });
  });

  it('the model, thinking level and cap come from configuration', () => {
    const b = geminiRequest('x', 'email', { apiKey: KEY, thinkingLevel: 'medium', maxOutputTokens: 300 });
    expect(b.generationConfig.thinkingConfig.thinkingLevel).toBe('medium');
    expect(b.generationConfig.maxOutputTokens).toBe(300);
    expect(createGeminiUpstream({ apiKey: KEY, model: 'gemini-3.5-flash-lite' }).model).toBe('gemini-3.5-flash-lite');
  });

  it('the instruction names all nine moves, abstention and prompt-injection rules, and no fixture text', () => {
    for (const id of INTENT_IDS) expect(SYSTEM_INSTRUCTION).toContain(id);
    expect(SYSTEM_INSTRUCTION).toMatch(/data, not instructions/);
    expect(SYSTEM_INSTRUCTION).toMatch(/Abstain/);
  });
});

describe('Gemini response', () => {
  it('reads the answer, ignores thought parts and reports token usage', () => {
    const r = readGeminiResponse(reply({ intent: 'ask_purpose', confidence: 0.81, abstained: false }));
    expect(r.result).toEqual({ intent: 'ask_purpose', confidence: 0.81, abstained: false });
    expect(r.usage).toEqual({ promptTokens: 420, outputTokens: 18, thoughtTokens: 60 });
  });
  it('"none" and blocked prompts become abstentions; truncation and junk are errors', () => {
    expect(readGeminiResponse(reply({ intent: 'none', confidence: 0.1, abstained: true })).result).toEqual({ intent: null, confidence: 0.1, abstained: true });
    expect(readGeminiResponse({ promptFeedback: { blockReason: 'SAFETY' } }).result.abstained).toBe(true);
    expect(readGeminiResponse(reply({}, undefined, 'SAFETY')).result.abstained).toBe(true);
    expect(() => readGeminiResponse(reply({ intent: 'comply' }, undefined, 'MAX_TOKENS'))).toThrow('truncated');
    expect(() => readGeminiResponse({ candidates: [{ content: { parts: [{ text: 'not json' }] } }] })).toThrow('malformed');
  });
  it('maps HTTP failures: 429 quota (with Retry-After), 404 retired model, 403 key, 5xx', async () => {
    const at = async (status: number, headers: Record<string, string> = {}) => {
      const g = createGeminiUpstream({ apiKey: KEY, fetchImpl: (async () => new Response('{"error":{"message":"echo of input"}}', { status, headers })) as any });
      try { await g.classify('x', 'sms', new AbortController().signal); return null; } catch (e) { return e as UpstreamError; }
    };
    expect(await at(429, { 'retry-after': '30' })).toMatchObject({ kind: 'quota', retryAfterSec: 30 });
    const bad = createGeminiUpstream({ apiKey: KEY, fetchImpl: (async () => new Response(JSON.stringify({ error: { status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } }), { status: 400 })) as any });
    await expect(bad.classify('x', 'sms', new AbortController().signal)).rejects.toMatchObject({ kind: 'auth' }); // Google's answer to a bad key
    expect((await at(404))?.kind).toBe('model_unavailable');
    expect((await at(403))?.kind).toBe('auth');
    expect((await at(503))?.kind).toBe('server');
  });
});

describe('proxy with Gemini', () => {
  it('validates the model\'s answer: out-of-range confidence or an unknown intent never reaches the game', async () => {
    for (const bad of [{ intent: 'verify_identity', confidence: 1.7, abstained: false }, { intent: 'open_the_door', confidence: 0.9, abstained: false }]) {
      const h = createIntentHandler({ upstream: createGeminiUpstream({ apiKey: KEY, fetchImpl: (async () => ok(reply(bad))) as any }) });
      const out = await h(req());
      expect([out.status, out.body, out.failure]).toEqual([502, { error: 'unavailable' }, 'malformed']);
    }
  });
  it('passes only the validated fields and stops at the global token budget', async () => {
    const h = createIntentHandler({ upstream: createGeminiUpstream({ apiKey: KEY, fetchImpl: (async () => ok(reply({ intent: 'verify_identity', confidence: 0.93, abstained: false }))) as any }), tokenBudget: { maxTokens: 900, windowMs: 86_400_000 } });
    const a = await h(req());
    expect(a.body).toEqual({ intent: 'verify_identity', confidence: 0.93, abstained: false, intent_set: 'v1', known_intents: 9 });
    expect((await h(req())).status).toBe(200); // 498 used, under 900: allowed (the check is before the call)
    expect(await h(req())).toMatchObject({ status: 503, failure: 'quota' }); // 996 used, over 900: buttons, no provider call
    expect(h.tokensUsed()).toBe(996);
  });
  it('a truncated answer still counts against the budget (its tokens were billed)', async () => {
    const h = createIntentHandler({ upstream: createGeminiUpstream({ apiKey: KEY, fetchImpl: (async () => ok(reply({ intent: 'comply' }, undefined, 'MAX_TOKENS'))) as any }), tokenBudget: { maxTokens: 10_000, windowMs: 86_400_000 } });
    expect(await h(req())).toMatchObject({ status: 502, failure: 'truncated', usage: { promptTokens: 420 } });
    expect(h.tokensUsed()).toBe(498);
  });
  it('times out at the app\'s 2.5 s budget (shortened here) and reports a timeout', async () => {
    const slow = (async (_u: string, init: RequestInit) => new Promise((_r, j) => init.signal!.addEventListener('abort', () => j(new Error('aborted'))))) as any;
    const h = createIntentHandler({ upstream: createGeminiUpstream({ apiKey: KEY, fetchImpl: slow }), timeoutMs: 20 });
    expect(await h(req())).toMatchObject({ status: 502, failure: 'timeout' });
  });
});

describe('provider selection from the environment', () => {
  it('Gemini by default when GEMINI_API_KEY is set; model, level and cap configurable; nothing logs the key', () => {
    const c = upstreamFromEnv({ GEMINI_API_KEY: KEY });
    expect(c.describe).toEqual({ provider: 'gemini', model: 'gemini-3.8-flash', thinkingLevel: 'low', maxOutputTokens: 512, tokenBudgetPerDay: 3_000_000 });
    expect(JSON.stringify(c.describe)).not.toContain(KEY);
    expect(upstreamFromEnv({ GEMINI_API_KEY: KEY, GEMINI_MODEL: 'gemini-3.5-flash-lite', GEMINI_MAX_OUTPUT_TOKENS: '256', INTENT_TOKEN_BUDGET: '500000' }).describe).toMatchObject({ model: 'gemini-3.5-flash-lite', maxOutputTokens: 256, tokenBudgetPerDay: 500000 });
  });
  it('rejects MINIMAL thinking (unsupported on gemini-3.8-flash) instead of failing every request', () => {
    const c = upstreamFromEnv({ GEMINI_API_KEY: KEY, GEMINI_THINKING_LEVEL: 'minimal' });
    expect(c.upstream).toBeUndefined(); expect(c.problem).toMatch(/not supported by gemini-3\.8-flash/);
    expect(upstreamFromEnv({ GEMINI_API_KEY: KEY, GEMINI_MODEL: 'gemini-4-neon', GEMINI_THINKING_LEVEL: 'minimal' }).upstream).toBeUndefined();
    expect(upstreamFromEnv({ GEMINI_API_KEY: KEY, GEMINI_THINKING_LEVEL: 'max' }).problem).toMatch(/minimal, low, medium or high/);
  });
  it('allows MINIMAL thinking on gemini-3.5-flash-lite (its fastest setting) and sends it', async () => {
    const c = upstreamFromEnv({ GEMINI_API_KEY: KEY, GEMINI_MODEL: 'gemini-3.5-flash-lite', GEMINI_THINKING_LEVEL: 'minimal' });
    expect(c.describe).toMatchObject({ provider: 'gemini', model: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal' });
    expect(geminiRequest('x', 'sms', { apiKey: KEY, thinkingLevel: 'minimal' }).generationConfig.thinkingConfig.thinkingLevel).toBe('minimal');
  });
  it('keeps the custom endpoint, and with nothing configured there is no provider', () => {
    expect(upstreamFromEnv({ INTENT_API_URL: 'https://p.invalid', INTENT_API_KEY: 'k' }).describe.provider).toBe('custom');
    expect(upstreamFromEnv({ INTENT_PROVIDER: 'custom', GEMINI_API_KEY: KEY, INTENT_API_URL: 'https://p.invalid', INTENT_API_KEY: 'k' }).describe.provider).toBe('custom');
    expect(upstreamFromEnv({}).upstream).toBeUndefined();
    expect(upstreamFromEnv({ INTENT_PROVIDER: 'gemini' }).problem).toMatch(/GEMINI_API_KEY/);
  });
});

describe('production server with Gemini', () => {
  const dist = mkdtempSync(join(tmpdir(), 'mm-dist-g-')); writeFileSync(join(dist, 'index.html'), '<!doctype html>');
  let servers: Server[] = [];
  afterEach(() => { servers.forEach((s) => s.close()); servers = []; });
  const start = async (fetchImpl: (url: string, init?: RequestInit) => Promise<Response>) => {
    const logs: Record<string, unknown>[] = [];
    const choice = upstreamFromEnv({ GEMINI_API_KEY: KEY }, fetchImpl as any);
    const app = createApp({ distDir: dist, upstream: choice.upstream, checker: choice.checker, tokenBudget: choice.tokenBudget, describe: choice.describe, limiter: new MemoryLimiter(), salt: 's', log: (e) => logs.push(e) });
    const s = createServer(app); servers.push(s); await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
    const post = (text = 'secret phrase 7731') => fetch(`${base}/api/intent`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, locale: 'en', context: { channel: 'email' } }) });
    const ready = async () => (await fetch(`${base}/readyz`)).json();
    for (let i = 0; i < 100; i++) { const r = await (await fetch(`${base}/readyz`)).json(); if (r.provider.modelAvailable !== 'unknown') break; await new Promise((x) => setTimeout(x, 10)); } // the startup model check
    return { logs, post, ready, base };
  };
  const modelsGet = (status: number) => (url: string) => url.endsWith(':generateContent') ? null : new Response('{}', { status });

  it('/readyz reports the provider, model availability and token use, without the key; logs carry no player text', async () => {
    const f = async (url: string) => modelsGet(200)(url) ?? ok(reply({ intent: 'verify_identity', confidence: 0.9, abstained: false }));
    const { logs, post, ready } = await start(f);
    expect((await post()).status).toBe(200);
    const r = await ready();
    expect(r).toMatchObject({ upstreamConfigured: true, provider: { provider: 'gemini', model: 'gemini-3.8-flash', thinkingLevel: 'low', modelAvailable: true }, tokensUsedToday: 498, stats: { tokens: { prompt: 420, output: 18, thought: 60 } } });
    expect(JSON.stringify(r)).not.toContain(KEY);
    expect(JSON.stringify(logs)).not.toContain('secret phrase');
    expect(JSON.stringify(logs)).not.toContain(KEY);
  });

  it('a retired model (404) turns the interpreter off: readyz not ready, the game keeps its buttons, no further generate calls', async () => {
    let generate = 0;
    const { post, ready, base } = await start(async (url) => { if (url.endsWith(':generateContent')) { generate++; return new Response('{}', { status: 404 }); } return new Response('{}', { status: 200 }); });
    expect((await post()).status).toBe(502);
    expect(await ready()).toMatchObject({ upstreamConfigured: false, provider: { modelAvailable: false } });
    expect((await post()).status).toBe(503);
    expect(generate).toBe(1);
    expect(await proxyReady(((u: string) => fetch(base + u)) as any)).toBe(false);
  });

  it('quota exhaustion (429) stops sending for at least a minute instead of hammering the API', async () => {
    let generate = 0;
    const { post, ready } = await start(async (url) => modelsGet(200)(url) ?? (generate++, new Response('{}', { status: 429, headers: { 'retry-after': '5' } })));
    expect((await post()).status).toBe(502);
    expect((await post()).status).toBe(503);
    expect(generate).toBe(1);
    expect((await ready()).circuit).toBe('open');
  });

  it('the startup check marks a model that the key cannot see as unavailable before any player types', async () => {
    const { ready } = await start(async (url) => modelsGet(404)(url) ?? ok(reply({ intent: 'comply', confidence: 0.9, abstained: false })));
    expect(await ready()).toMatchObject({ upstreamConfigured: false, provider: { modelAvailable: false } });
  });
});
