// SPDX-License-Identifier: AGPL-3.0-only
// Vercel configuration rules and the Upstash REST store, with fake fetch (no network).
import { describe, expect, it, vi } from 'vitest';
import { vercelConfig } from '../server/vercelApp';
import { RedisRestLimiter, RedisTokenBudget, redisFromEnv } from '../server/redisStore';
import { createApp } from '../server/prod';
import { MemoryLimiter } from '../server/limiter';
import { createIntentHandler } from '../server/intentProxy';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

const KEY = { GEMINI_API_KEY: 'k-test' };
const STORE = { UPSTASH_REDIS_REST_URL: 'https://store.invalid', UPSTASH_REDIS_REST_TOKEN: 't' };

/** A tiny in-memory Redis behind the /pipeline REST shape. */
function fakeRedis(fail = false) {
  const m = new Map<string, number>(); const calls: unknown[] = [];
  const f = (async (url: string, init: RequestInit) => {
    calls.push(url);
    if (fail) return new Response('down', { status: 503 });
    expect(url).toMatch(/\/pipeline$/);
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer t');
    const cmds = JSON.parse(String(init.body)) as (string | number)[][];
    return new Response(JSON.stringify(cmds.map(([c, k, v, ...rest]) => {
      if (c === 'EVAL') { // the limiter script: check all, then increment all
        const n = Number(v); const keys = rest.slice(0, n).map(String), max = rest.slice(n, 2 * n).map(Number);
        for (let i = 0; i < n; i++) if ((m.get(keys[i]) ?? 0) >= max[i]) return { result: i + 1 };
        for (const key of keys) m.set(key, (m.get(key) ?? 0) + 1);
        return { result: 0 };
      }
      if (c === 'INCR' || c === 'INCRBY') { const n = (m.get(String(k)) ?? 0) + (c === 'INCR' ? 1 : Number(v)); m.set(String(k), n); return { result: n }; }
      if (c === 'GET') return { result: m.has(String(k)) ? String(m.get(String(k))) : null };
      return { result: 1 };
    })));
  }) as unknown as typeof fetch;
  return { f, m, calls };
}

describe('Vercel configuration', () => {
  it('no key: no provider, the moves only', () => {
    const v = vercelConfig({});
    expect(v.live).toBe(false);
    expect(v.config.upstream).toBeUndefined();
  });
  it('a key without a durable store or a salt keeps the interpreter off and says why', () => {
    expect(vercelConfig({ ...KEY, CLIENT_ID_SALT: 's' }).problem).toMatch(/UPSTASH_REDIS_REST_URL/);
    expect(vercelConfig({ ...KEY, ...STORE }).problem).toMatch(/CLIENT_ID_SALT/);
    expect(vercelConfig({ ...KEY, ...STORE }).live).toBe(false);
  });
  it('key, store and salt: LIVE with durable limits and budget, Vercel client address header, Gemini defaults', () => {
    const v = vercelConfig({ ...KEY, ...STORE, CLIENT_ID_SALT: 's' });
    expect(v.live).toBe(true);
    expect([v.config.limiter.kind, v.config.budget?.kind, v.config.trustProxyHeader]).toEqual(['redis', 'redis', 'x-real-ip']);
    expect(v.config.describe).toMatchObject({ provider: 'gemini', model: 'gemini-3.8-flash', thinkingLevel: 'low' });
  });
  it('reads the names the Vercel Marketplace integration sets', () => {
    expect(redisFromEnv({ KV_REST_API_URL: 'https://kv.invalid', KV_REST_API_TOKEN: 'x' })).toMatchObject({ url: 'https://kv.invalid', token: 'x' });
  });
});

describe('Upstash REST store', () => {
  it('per-client and global limits are counted in the shared store, across limiter instances', async () => {
    const { f } = fakeRedis(); const r = { url: 'https://store.invalid', token: 't', fetchImpl: f };
    const rules = [{ name: 'c', scope: 'client' as const, max: 2, windowMs: 60_000 }, { name: 'g', scope: 'global' as const, max: 3, windowMs: 60_000 }];
    const a = new RedisRestLimiter(r, rules), b = new RedisRestLimiter(r, rules);
    expect((await a.check('p1', 1000)).allowed).toBe(true);
    expect((await b.check('p1', 1000)).allowed).toBe(true);
    expect(await a.check('p1', 1000)).toMatchObject({ allowed: false, rule: 'c' });
    for (let i = 0; i < 5; i++) await a.check('p1', 1000); // a limited client keeps trying...
    expect((await b.check('p2', 1000)).allowed).toBe(true); // ...and cannot use up the global allowance (3)
    expect(await b.check('p3', 1000)).toMatchObject({ allowed: false, rule: 'g' });
    expect((await a.check('p1', 61_000)).allowed).toBe(true); // a new window
  });
  it('the token budget is shared and daily', async () => {
    const { f } = fakeRedis(); const r = { url: 'https://store.invalid', token: 't', fetchImpl: f };
    const a = new RedisTokenBudget(r, 1000), b = new RedisTokenBudget(r, 1000);
    await a.add(700, 5); await b.add(400, 5);
    expect(await a.used(5)).toBe(1100);
    expect(await b.used(86_400_000 + 5)).toBe(0);
  });
  it('a store failure throws, so the server denies the request (fail closed)', async () => {
    const { f } = fakeRedis(true); const r = { url: 'https://store.invalid', token: 't', fetchImpl: f };
    await expect(new RedisRestLimiter(r).check('p1')).rejects.toThrow();
    await expect(new RedisTokenBudget(r, 10).used()).rejects.toThrow();
  });
});

describe('fail closed through the real server', () => {
  const serve = async (app: (q: IncomingMessage, r: ServerResponse) => unknown) => { const srv = createServer(app); await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r)); return { srv, base: `http://127.0.0.1:${(srv.address() as AddressInfo).port}` }; };
  const post = (base: string) => fetch(`${base}/api/intent`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'who are you?', locale: 'en', context: { channel: 'sms' } }) });
  const upstream = { name: 'custom' as const, classify: async () => ({ result: { intent: 'verify_identity', confidence: 0.9, abstained: false }, usage: { promptTokens: 10, outputTokens: 1, thoughtTokens: 0 } }) };
  it('a store outage refuses at the limiter (429) or the budget (503): the game shows the moves, the provider is not called', async () => {
    const down = { url: 'https://store.invalid', token: 't', fetchImpl: fakeRedis(true).f };
    const classify = vi.fn(upstream.classify);
    const a = await serve(createApp({ distDir: '/x', upstream: { ...upstream, classify }, limiter: new RedisRestLimiter(down), salt: 's', log: () => {} }));
    const b = await serve(createApp({ distDir: '/x', upstream: { ...upstream, classify }, limiter: new MemoryLimiter(), budget: new RedisTokenBudget(down, 1000), salt: 's', log: () => {} }));
    expect((await post(a.base)).status).toBe(429);
    expect((await post(b.base)).status).toBe(503);
    expect(classify).not.toHaveBeenCalled();
    a.srv.close(); b.srv.close();
  });
  it('the provider gets only what is left of the player\'s 2.5 s after the store calls', async () => {
    let seen = 0;
    const h = createIntentHandler({ upstream: { name: 'custom', classify: async (_t, _c, signal) => { const t0 = Date.now(); await new Promise((r) => signal.addEventListener('abort', r)); seen = Date.now() - t0; throw new Error('aborted'); } } });
    await h({ method: 'POST', clientId: 'c', body: { text: 'hi there', locale: 'en', context: { channel: 'sms' } }, timeoutMs: 60 });
    expect(seen).toBeLessThan(500);
  });
});

describe('Vercel build refusals', () => {
  const run = (env: Record<string, string>) => spawnSync(process.execPath, ['scripts/vercel-build.mjs'], { env: { ...process.env, ...env }, encoding: 'utf8' });
  it('refuses the private repository, the mock, the local override on Vercel and the demo seed on Vercel', () => {
    // In the private repository the build refuses; in the published candidate (it has the marker) it is allowed.
    if (!existsSync('PUBLICATION_CANDIDATE.json')) { const r1 = run({}); expect(r1.status).toBe(1); expect(r1.stderr).toMatch(/not the public release candidate/); }
    expect(run({ MM_VERCEL_LOCAL_VERIFY: '1', VITE_INTENT_MODE: 'mock' }).stderr).toMatch(/VITE_INTENT_MODE=mock/);
    expect(run({ MM_VERCEL_LOCAL_VERIFY: '1', VERCEL: '1' }).stderr).toMatch(/refused on Vercel/);
    expect(run({ VITE_DEMO_SEED: '1', VERCEL: '1' }).stderr).toMatch(/VITE_DEMO_SEED=1/);
  });
});
