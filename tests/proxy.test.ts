// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import { describe, expect, it, vi } from 'vitest';
import { createIntentHandler } from '../server/intentProxy';

const good = { text: 'who are you really?', locale: 'en', context: { channel: 'email' } };
const upstreamOk = () => new Response(JSON.stringify({ intent: 'verify_identity', confidence: 0.9, abstained: false, secret_internal: 'x' }), { status: 200 });
const mk = (over: object = {}) => createIntentHandler({ apiUrl: 'https://provider.invalid/v1', apiKey: 'test-key', fetchImpl: vi.fn().mockImplementation(async () => upstreamOk()) as any, ...over });
const req = (body: unknown, clientId = 'c1', method = 'POST') => ({ method, clientId, body });

describe('intent proxy', () => {
  it('returns 503 when not configured', async () => {
    const h = createIntentHandler({});
    expect(await h(req(good))).toEqual({ status: 503, body: { error: 'not_configured' } });
  });

  it('forwards a valid request with the credential server-side and passes only validated fields back', async () => {
    const fetchImpl = vi.fn().mockImplementation(async () => upstreamOk());
    const h = mk({ fetchImpl });
    const res = await h(req(good));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ intent: 'verify_identity', confidence: 0.9, abstained: false });
    expect(JSON.stringify(res.body)).not.toContain('secret_internal');
    expect(JSON.stringify(res.body)).not.toContain('test-key');
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://provider.invalid/v1');
    expect(init.headers.authorization).toBe('Bearer test-key');
    expect(JSON.parse(init.body)).toEqual({ capability: 'intent-recognition', intent_set: 'v1', text: 'who are you really?', locale: 'en', context: { channel: 'email' } });
  });

  it('validates input', async () => {
    const h = mk();
    expect((await h(req(null))).status).toBe(400);
    expect((await h(req({ ...good, text: '' }))).status).toBe(400);
    expect((await h(req({ ...good, text: 'a'.repeat(201) }))).status).toBe(400);
    expect((await h(req({ ...good, locale: 'fr' }))).status).toBe(400);
    expect((await h(req({ ...good, context: { channel: 'pigeon' } }))).status).toBe(400);
    expect((await h(req(good, 'c1', 'GET'))).status).toBe(405);
  });

  it('rate limits per client and recovers after the window', async () => {
    let t = 0;
    const h = mk({ rateLimit: { max: 2, windowMs: 1000 }, now: () => t });
    expect((await h(req(good))).status).toBe(200);
    expect((await h(req(good))).status).toBe(200);
    expect((await h(req(good))).status).toBe(429);
    expect((await h(req(good, 'other'))).status).toBe(200);
    t = 1500;
    expect((await h(req(good))).status).toBe(200);
  });

  it('sanitizes upstream errors, malformed upstream bodies and timeouts', async () => {
    const down = mk({ fetchImpl: vi.fn().mockResolvedValue(new Response('boom stack trace', { status: 500 })) });
    const pub = (r: { status: number; body: unknown; failure?: string }) => ({ status: r.status, body: r.body, failure: r.failure });
    expect(pub(await down(req(good)))).toEqual({ status: 502, body: { error: 'unavailable' }, failure: 'server' });
    const bad = mk({ fetchImpl: vi.fn().mockResolvedValue(new Response(JSON.stringify({ intent: 'zzz', confidence: 3 }))) });
    expect(pub(await bad(req(good)))).toEqual({ status: 502, body: { error: 'unavailable' }, failure: 'malformed' });
    const slow = mk({ timeoutMs: 20, fetchImpl: vi.fn((_u: string, init: RequestInit) => new Promise((_r, rej) => init.signal!.addEventListener('abort', () => rej(new Error('x'))))) });
    expect(pub(await slow(req(good)))).toEqual({ status: 502, body: { error: 'unavailable' }, failure: 'timeout' });
  });
});
