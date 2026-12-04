// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import { describe, expect, it, vi } from 'vitest';
import { routeIntent } from '../src/domain/intentPolicy';
import { MockIntentService } from '../src/services/intent/mock';
import { HttpIntentService } from '../src/services/intent/http';
import { parseIntentResponse } from '../src/services/intent/parse';
import { IntentServiceError } from '../src/services/intent/types';
import { INTENT_IDS } from '../src/domain/intents';

const r = (intent: any, confidence: number, abstained = false) => ({ intent, confidence, abstained, source: 'mock' as const });

describe('routeIntent', () => {
  it('acts at >= 0.70, confirms in [0.40, 0.70), otherwise shows buttons', () => {
    expect(routeIntent(r('comply', 0.7))).toEqual({ action: 'act', intent: 'comply' });
    expect(routeIntent(r('comply', 0.69))).toEqual({ action: 'confirm', intent: 'comply' });
    expect(routeIntent(r('comply', 0.4))).toEqual({ action: 'confirm', intent: 'comply' });
    expect(routeIntent(r('comply', 0.39))).toEqual({ action: 'buttons' });
  });
  it('never acts on an abstention, null intent or bad confidence', () => {
    expect(routeIntent(r(null, 0.9, true))).toEqual({ action: 'buttons' });
    expect(routeIntent(r('comply', 0.95, true))).toEqual({ action: 'buttons' });
    expect(routeIntent(r('comply', NaN))).toEqual({ action: 'buttons' });
  });
});

describe('MockIntentService', () => {
  const mock = new MockIntentService();
  it('is identified as a mock', async () => {
    expect(mock.kind).toBe('mock');
    expect((await mock.interpret('who are you really?')).source).toBe('mock');
  });
  const cases: [string, string][] = [
    ['Who are you really? Prove it.', 'verify_identity'],
    ["I'll ring the bank on its public number", 'callback_official'],
    ['Why does this have to happen right now? Such a hurry', 'question_urgency'],
    ['Where does that link actually go?', 'ask_link_destination'],
    ['Why do you need gift cards?', 'ask_payment_method'],
    ["I'm reporting you to the police", 'refuse_and_report'],
    ['What do you want from me?', 'ask_purpose'],
    ['Lovely weather tonight', 'smalltalk_other'],
  ];
  it.each(cases)('maps "%s" to %s', async (text, intent) => {
    const res = await mock.interpret(text);
    expect(res.intent).toBe(intent);
    expect(res.abstained).toBe(false);
  });
  it('abstains on gibberish', async () => {
    const res = await mock.interpret('qzxv blorp');
    expect(res.abstained).toBe(true);
    expect(res.intent).toBeNull();
  });
});

describe('parseIntentResponse', () => {
  it('accepts valid responses and abstentions', () => {
    expect(parseIntentResponse({ intent: 'comply', confidence: 0.9, abstained: false })).toEqual({ intent: 'comply', confidence: 0.9, abstained: false });
    expect(parseIntentResponse({ intent: null, confidence: 0.2, abstained: true })).toEqual({ intent: null, confidence: 0.2, abstained: true });
  });
  it('rejects malformed data', () => {
    for (const bad of [null, 'x', {}, { intent: 'nope', confidence: 0.9 }, { intent: 'comply', confidence: 2 }, { intent: 'comply' }, { intent: null, confidence: 0.5 }])
      expect(parseIntentResponse(bad)).toBeNull();
    expect(INTENT_IDS).toHaveLength(9);
  });
});

describe('HttpIntentService', () => {
  const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  it('returns provider results and marks the source', async () => {
    const f = vi.fn().mockResolvedValue(ok({ intent: 'verify_identity', confidence: 0.93, abstained: false }));
    const svc = new HttpIntentService({ fetchImpl: f as any });
    const res = await svc.interpret('who are you', { channel: 'email' });
    expect(res).toEqual({ intent: 'verify_identity', confidence: 0.93, abstained: false, source: 'provider' });
    const sent = JSON.parse(f.mock.calls[0][1].body);
    expect(sent).toEqual({ text: 'who are you', locale: 'en', context: { channel: 'email' } });
  });
  it('throws typed errors for http failures, malformed bodies and network failure', async () => {
    const mk = (f: any) => new HttpIntentService({ fetchImpl: f });
    await expect(mk(vi.fn().mockResolvedValue(ok({}, 500))).interpret('x', { channel: 'sms' })).rejects.toMatchObject({ reason: 'http' });
    await expect(mk(vi.fn().mockResolvedValue(ok({}, 429))).interpret('x', { channel: 'sms' })).rejects.toMatchObject({ reason: 'rate_limited' });
    await expect(mk(vi.fn().mockResolvedValue(ok({}, 503))).interpret('x', { channel: 'sms' })).rejects.toMatchObject({ reason: 'not_configured' });
    await expect(mk(vi.fn().mockResolvedValue(ok({ intent: 'bogus', confidence: 1 }))).interpret('x', { channel: 'sms' })).rejects.toMatchObject({ reason: 'malformed' });
    await expect(mk(vi.fn().mockRejectedValue(new Error('down'))).interpret('x', { channel: 'sms' })).rejects.toBeInstanceOf(IntentServiceError);
  });
  it('times out', async () => {
    const f = vi.fn((_u: string, init: RequestInit) => new Promise((_res, rej) => init.signal!.addEventListener('abort', () => rej(new Error('aborted')))));
    const svc = new HttpIntentService({ fetchImpl: f as any, timeoutMs: 20 });
    await expect(svc.interpret('x', { channel: 'dm' })).rejects.toMatchObject({ reason: 'timeout' });
  });
});

describe('proxy readiness (no false "Interpreter ready")', () => {
  it('offers typed questions only when the game server reports a configured interpreter', async () => {
    const { proxyReady } = await import('../src/services/intent');
    const respond = (status: number, body: unknown) => (async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })) as unknown as typeof fetch;
    expect(await proxyReady(respond(200, { ok: true, upstreamConfigured: true }))).toBe(true);
    expect(await proxyReady(respond(200, { ok: true, upstreamConfigured: false }))).toBe(false);
    expect(await proxyReady(respond(404, '<html>not found</html>'))).toBe(false);
    expect(await proxyReady(respond(200, '<!doctype html>'))).toBe(false);
    expect(await proxyReady((async () => { throw new TypeError('network'); }) as unknown as typeof fetch)).toBe(false);
    expect(await proxyReady(((_: unknown, init: RequestInit) => new Promise((_r, j) => init.signal!.addEventListener('abort', () => j(new Error('aborted'))))) as unknown as typeof fetch, 20)).toBe(false);
  });
});
