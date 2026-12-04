// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, type ServerConfig } from '../server/prod';
import { clientIdOf, MemoryLimiter, SqliteLimiter, type Rule } from '../server/limiter';

const DatabaseSync = (process as any).getBuiltinModule?.('node:sqlite')?.DatabaseSync;
const dist = mkdtempSync(join(tmpdir(), 'mm-dist-'));
mkdirSync(join(dist, 'assets'), { recursive: true });
writeFileSync(join(dist, 'index.html'), '<!doctype html><title>Masquerade Manor</title>');
writeFileSync(join(dist, 'assets/index-abc123.js'), 'console.log(1)');

let servers: Server[] = [];
afterEach(() => { servers.forEach((s) => s.close()); servers = []; });
const start = async (over: Partial<ServerConfig> = {}) => {
  const logs: Record<string, unknown>[] = [];
  const upstream = vi.fn(async () => new Response(JSON.stringify({ intent: 'verify_identity', confidence: 0.9, abstained: false, debug: 'x' }), { status: 200 }));
  const app = createApp({ distDir: dist, apiUrl: 'https://provider.invalid/v1', apiKey: 'k-test', limiter: new MemoryLimiter(), salt: 'salt', fetchImpl: upstream as any, log: (e) => logs.push(e), ...over });
  const s = createServer(app); servers.push(s);
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
  return { base, logs, upstream };
};
const body = (text = 'who are you really?') => JSON.stringify({ text, locale: 'en', context: { channel: 'email' } });
const post = (base: string, b = body(), h: Record<string, string> = {}) => fetch(`${base}/api/intent`, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: b });

describe('production server: static files and headers', () => {
  it('serves the game with security headers, immutable caching for hashed files and an SPA fallback', async () => {
    const { base } = await start();
    const i = await fetch(base + '/');
    expect(i.status).toBe(200);
    expect(i.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(i.headers.get('x-content-type-options')).toBe('nosniff');
    expect(i.headers.get('strict-transport-security')).toContain('max-age');
    expect(i.headers.get('cache-control')).toBe('no-cache');
    const js = await fetch(base + '/assets/index-abc123.js');
    expect(js.headers.get('cache-control')).toContain('immutable');
    expect((await fetch(base + '/some/deep/link')).status).toBe(200);
  });
  it('refuses path traversal', async () => {
    const { base } = await start();
    const r = await fetch(base + '/..%2f..%2fetc%2fpasswd');
    expect([403, 200]).toContain(r.status);
    expect(await r.text()).not.toContain('root:');
  });
  it('reports health and readiness without secrets', async () => {
    const { base } = await start();
    expect(await (await fetch(base + '/healthz')).json()).toMatchObject({ ok: true });
    const ready = await (await fetch(base + '/readyz')).text();
    expect(JSON.parse(ready)).toMatchObject({ ok: true, upstreamConfigured: true, limiter: 'memory', circuit: 'closed' });
    expect(ready).not.toContain('k-test');
    expect(ready).not.toContain('provider.invalid');
  });
});

describe('production server: intent proxy', () => {
  it('answers, keeps the credential server-side and strips unknown upstream fields', async () => {
    const { base, upstream } = await start();
    const r = await post(base);
    expect(r.status).toBe(200);
    const t = await r.text();
    expect(JSON.parse(t)).toMatchObject({ intent: 'verify_identity', confidence: 0.9 });
    expect(t).not.toContain('debug');
    expect((upstream.mock.calls[0] as any)[1].headers.authorization).toBe('Bearer k-test');
  });
  it('rejects the wrong method, content type, origin, oversized and malformed bodies', async () => {
    const { base } = await start({ allowedOrigin: 'https://manor.example' });
    expect((await fetch(base + '/api/intent')).status).toBe(405);
    expect((await post(base, body(), { 'content-type': 'text/plain', origin: 'https://manor.example' })).status).toBe(415);
    expect((await post(base, body(), { origin: 'https://evil.example' })).status).toBe(403);
    expect((await post(base, body())).status).toBe(403);
    expect((await post(base, 'x'.repeat(3000), { origin: 'https://manor.example' })).status).toBe(413);
    expect((await post(base, '{bad', { origin: 'https://manor.example' })).status).toBe(400);
    expect((await post(base, body('a'.repeat(201)), { origin: 'https://manor.example' })).status).toBe(400);
    expect((await post(base, body(), { origin: 'https://manor.example' })).status).toBe(200);
  });
  it('answers 503 when no provider is configured, so the game falls back to buttons', async () => {
    const { base } = await start({ apiUrl: undefined, apiKey: undefined });
    expect((await post(base)).status).toBe(503);
  });
  it('limits per client and globally, with Retry-After', async () => {
    const rules: Rule[] = [{ name: 'client-minute', scope: 'client', max: 2, windowMs: 60_000 }, { name: 'global-minute', scope: 'global', max: 3, windowMs: 60_000 }];
    const { base } = await start({ limiter: new MemoryLimiter(rules), trustProxyHeader: 'x-forwarded-for' });
    const as = (ip: string) => post(base, body(), { 'x-forwarded-for': ip });
    expect((await as('1.1.1.1')).status).toBe(200);
    expect((await as('1.1.1.1')).status).toBe(200);
    const third = await as('1.1.1.1');
    expect(third.status).toBe(429);
    expect(Number(third.headers.get('retry-after'))).toBeGreaterThan(0);
    expect((await as('2.2.2.2')).status).toBe(200);
    expect((await as('3.3.3.3')).status).toBe(429);
  });
  it('opens a circuit after repeated upstream failures and stops calling the provider', async () => {
    const fail = vi.fn(async () => new Response('down', { status: 500 }));
    const { base, logs } = await start({ fetchImpl: fail as any, circuit: { failures: 3, coolOffMs: 60_000 } });
    for (let i = 0; i < 3; i++) expect((await post(base)).status).toBe(502);
    expect((await post(base)).status).toBe(503);
    expect(fail).toHaveBeenCalledTimes(3);
    expect(logs.some((l) => l.event === 'circuit_open')).toBe(true);
  });
  it('logs no player text, no IP address and no credential', async () => {
    const { base, logs } = await start({ trustProxyHeader: 'x-forwarded-for' });
    await post(base, body('my secret question about gift cards'), { 'x-forwarded-for': '203.0.113.9' });
    const all = JSON.stringify(logs);
    expect(logs.length).toBeGreaterThan(0);
    expect(all).not.toContain('gift cards');
    expect(all).not.toContain('203.0.113.9');
    expect(all).not.toContain('k-test');
  });
});

describe('durable rate limiting (SQLite)', () => {
  const rules: Rule[] = [{ name: 'client-minute', scope: 'client', max: 3, windowMs: 60_000 }, { name: 'global-day', scope: 'global', max: 5, windowMs: 86_400_000 }];
  it.skipIf(!DatabaseSync)('keeps counts across a restart and is shared by two limiter instances on one file', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'mm-rl-')), 'limits.sqlite');
    const now = 1_700_000_000_000;
    const a = new SqliteLimiter(file, rules, DatabaseSync);
    expect(a.check('c1', now).allowed).toBe(true);
    expect(a.check('c1', now).allowed).toBe(true);
    a.close();
    const b = new SqliteLimiter(file, rules, DatabaseSync); // "restart"
    const c = new SqliteLimiter(file, rules, DatabaseSync); // second process on the same host
    expect(b.check('c1', now).allowed).toBe(true);
    const blocked = c.check('c1', now);
    expect(blocked).toMatchObject({ allowed: false, rule: 'client-minute' });
    expect(b.check('c2', now).allowed).toBe(true);
    expect(c.check('c3', now).allowed).toBe(true);
    expect(b.check('c4', now)).toMatchObject({ allowed: false, rule: 'global-day' });
    expect(b.check('c1', now + 61_000)).toMatchObject({ allowed: false, rule: 'global-day' });
    b.close(); c.close();
  });
  it.skipIf(!DatabaseSync)('a refused request does not consume budget', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'mm-rl-')), 'limits.sqlite');
    const l = new SqliteLimiter(file, [{ name: 'client-minute', scope: 'client', max: 1, windowMs: 60_000 }], DatabaseSync);
    expect(l.check('x', 0).allowed).toBe(true);
    for (let i = 0; i < 5; i++) expect(l.check('x', 0).allowed).toBe(false);
    expect(l.check('x', 60_000).allowed).toBe(true);
    l.close();
  });
  it('pseudonymises client addresses', () => {
    expect(clientIdOf('203.0.113.9', 's1')).not.toContain('203');
    expect(clientIdOf('203.0.113.9', 's1')).toBe(clientIdOf('203.0.113.9', 's1'));
    expect(clientIdOf('203.0.113.9', 's1')).not.toBe(clientIdOf('203.0.113.9', 's2'));
  });
});
