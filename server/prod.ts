// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
/**
 * Production server: serves the built game (dist/), the intent proxy and health checks from one small Node process.
 * HTTPS is terminated by the host (Fly.io, Render, a load balancer); this process speaks plain HTTP behind it.
 *
 * Environment (all optional except where noted):
 *   PORT                         default 8080
 *   GEMINI_API_KEY, GEMINI_MODEL, GEMINI_THINKING_LEVEL, GEMINI_MAX_OUTPUT_TOKENS, INTENT_PROVIDER, INTENT_TOKEN_BUDGET
 *                                live Gemini interpreter (see server/upstream.ts; default model gemini-3.8-flash, thinking low)
 *   INTENT_API_URL, INTENT_API_KEY   custom provider endpoint and credential
 *                                (with no provider, /api/intent answers 503 and the game uses buttons)
 *   RATE_LIMIT_DB                path to the SQLite file for durable limits (default: in-memory, NOT durable)
 *   CLIENT_ID_SALT               secret used to pseudonymise client IPs (default: random per start)
 *   ALLOWED_ORIGIN               e.g. https://masquerade-manor.example ; requests from other origins are refused
 *   TRUST_PROXY_HEADER           header carrying the real client IP, e.g. fly-client-ip or x-forwarded-for
 *   RATE_LIMITS                  JSON array of rules to override the defaults (see server/limiter.ts)
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { createIntentHandler, type Upstream } from './intentProxy';
import { REQUEST_TIMEOUT_MS } from '../src/domain/intents';
import type { UpstreamFailure } from './gemini';
import { upstreamFromEnv, type ModelChecker, type UpstreamChoice } from './upstream';
import type { TokenBudget } from './redisStore';
import { SECURITY_HEADERS } from './securityHeaders';
import { clientIdOf, DEFAULT_RULES, MemoryLimiter, randomSalt, SqliteLimiter, type Limiter, type Rule } from './limiter';

export interface ServerConfig {
  distDir: string;
  apiUrl?: string; apiKey?: string;
  /** A configured provider (server/upstream.ts). Takes precedence over apiUrl/apiKey. */
  upstream?: Upstream;
  /** The provider's model check (Gemini, OpenAI): confirms the model exists (models.get) and rechecks after a 404. */
  checker?: ModelChecker;
  tokenBudget?: { maxTokens: number; windowMs: number };
  /** A shared, durable token budget (serverless). Replaces the per-process `tokenBudget` when set. */
  budget?: TokenBudget;
  describe?: UpstreamChoice['describe'];
  /** Why the interpreter is off although a key may be set (e.g. no durable store on a serverless host). Shown in /readyz. */
  problem?: string;
  limiter: Limiter;
  salt: string;
  allowedOrigin?: string;
  trustProxyHeader?: string;
  fetchImpl?: typeof fetch;
  log?: (entry: Record<string, unknown>) => void;
  circuit?: { failures: number; coolOffMs: number };
}

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.avif': 'image/avif', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' };

const MAX_BODY = 2048;

export function createApp(cfg: ServerConfig) {
  const log = cfg.log ?? ((e) => console.log(JSON.stringify(e)));
  const dist = resolve(cfg.distDir);
  const circuitCfg = cfg.circuit ?? { failures: 5, coolOffMs: 30_000 };
  let consecutiveFailures = 0, openUntil = 0;
  const started = Date.now();
  const stats = { requests: 0, ok: 0, limited: 0, upstreamErrors: 0, rejected: 0, failures: {} as Partial<Record<UpstreamFailure, number>>, tokens: { prompt: 0, output: 0, thought: 0 } };

  // The proxy handler does validation, timeout and response sanitising. Limiting and the circuit breaker wrap it here.
  const handler = createIntentHandler({ apiUrl: cfg.apiUrl, apiKey: cfg.apiKey, upstream: cfg.upstream, tokenBudget: cfg.budget ? undefined : cfg.tokenBudget, fetchImpl: cfg.fetchImpl, rateLimit: { max: Number.MAX_SAFE_INTEGER, windowMs: 60_000 } });

  // Model availability (Gemini, OpenAI): unknown until models.get answers; false after a 404 (retired or not on this key).
  // While false, /readyz reports the interpreter as not ready (the game offers the moves) and requests are not sent.
  let modelAvailable: boolean | 'unknown' = cfg.checker ? 'unknown' : true;
  let nextModelCheck = 0;
  const MODEL_RECHECK_MS = 10 * 60_000;
  const checkModel = async () => {
    if (!cfg.checker) return;
    nextModelCheck = Date.now() + MODEL_RECHECK_MS;
    try { modelAvailable = await cfg.checker.modelAvailable(AbortSignal.timeout(5000)); }
    catch (e) { log({ t: new Date().toISOString(), event: 'model_check_failed', kind: e instanceof Error ? e.message : 'error' }); return; }
    log({ t: new Date().toISOString(), event: 'model_check', model: cfg.checker.model, available: modelAvailable });
  };
  void checkModel();
  // /readyz is called on every page load: read a shared budget only when a provider is live, at most every 15 s.
  let tokensCache = { at: 0, value: null as number | null };
  const tokensToday = async (): Promise<number | null> => {
    if (!cfg.budget) return handler.tokensUsed();
    if (!handler.upstream) return null;
    if (Date.now() - tokensCache.at > 15_000) tokensCache = { at: Date.now(), value: await cfg.budget.used().catch(() => null) };
    return tokensCache.value;
  };
  const coolOff = (ms: number, why: string) => { openUntil = Math.max(openUntil, Date.now() + ms); consecutiveFailures = 0; log({ t: new Date().toISOString(), event: 'circuit_open', reason: why, coolOffMs: ms }); };

  const headers = (res: ServerResponse, extra: Record<string, string> = {}) => {
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
    for (const [k, v] of Object.entries(extra)) res.setHeader(k, v);
  };
  const json = (res: ServerResponse, status: number, body: unknown, extra: Record<string, string> = {}) => {
    headers(res, { 'content-type': 'application/json', 'cache-control': 'no-store', ...extra });
    res.statusCode = status; res.end(JSON.stringify(body));
  };
  const clientIp = (req: IncomingMessage) => {
    const h = cfg.trustProxyHeader ? req.headers[cfg.trustProxyHeader.toLowerCase()] : undefined;
    const v = Array.isArray(h) ? h[0] : h;
    return (v ? v.split(',')[0].trim() : req.socket.remoteAddress) || 'unknown';
  };

  async function intent(req: IncomingMessage, res: ServerResponse) {
    const t0 = Date.now();
    // The player's request gives up at 2.5 s; keep 200 ms for the answer to travel back.
    const deadline = t0 + REQUEST_TIMEOUT_MS - 200;
    const client = clientIdOf(clientIp(req), cfg.salt);
    // Sanitised log line: no player text, no IP, no credential. Only what is needed to run the service.
    const done = (status: number, outcome: string) => { log({ t: new Date().toISOString(), route: '/api/intent', status, outcome, ms: Date.now() - t0, client: client.slice(0, 8) }); };
    stats.requests++;
    if (req.method !== 'POST') { stats.rejected++; done(405, 'method'); return json(res, 405, { error: 'bad_request' }, { allow: 'POST' }); }
    const origin = req.headers.origin;
    if (cfg.allowedOrigin && origin !== cfg.allowedOrigin) { stats.rejected++; done(403, 'origin'); return json(res, 403, { error: 'bad_request' }); }
    if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) { stats.rejected++; done(415, 'content_type'); return json(res, 415, { error: 'bad_request' }); }
    let size = 0; const chunks: Buffer[] = [];
    try { for await (const c of req) { size += (c as Buffer).length; if (size > MAX_BODY) { stats.rejected++; done(413, 'too_large'); return json(res, 413, { error: 'bad_request' }); } chunks.push(c as Buffer); } }
    catch { done(400, 'read'); return json(res, 400, { error: 'bad_request' }); }
    // Some serverless runtimes hand over a request whose body was already read and parsed (Vercel's `req.body`).
    const raw = chunks.length ? Buffer.concat(chunks).toString('utf8') : (() => { try { const b = (req as { body?: unknown }).body; return b === undefined ? '' : typeof b === 'string' ? b : JSON.stringify(b); } catch { return ''; } })();
    if (raw.length > MAX_BODY) { stats.rejected++; done(413, 'too_large'); return json(res, 413, { error: 'bad_request' }); }
    let body: unknown; try { body = JSON.parse(raw); } catch { stats.rejected++; done(400, 'json'); return json(res, 400, { error: 'bad_request' }); }

    let d; try { d = await cfg.limiter.check(client); } catch { d = { allowed: false, rule: 'limiter_error', retryAfterSec: 5 }; }
    if (!d.allowed) { stats.limited++; done(429, `limited:${d.rule}`); return json(res, 429, { error: 'rate_limited' }, { 'retry-after': String(d.retryAfterSec ?? 60) }); }
    if (modelAvailable === false) { if (Date.now() >= nextModelCheck) void checkModel(); done(503, 'model_unavailable'); return json(res, 503, { error: 'unavailable' }); }
    if (Date.now() < openUntil) { done(503, 'circuit_open'); return json(res, 503, { error: 'unavailable' }, { 'retry-after': String(Math.ceil((openUntil - Date.now()) / 1000)) }); }

    // Shared token budget (serverless): checked before the call, added after; a store error keeps the buttons (fail closed).
    if (cfg.budget && handler.upstream) {
      let left = false; try { left = (await cfg.budget.used()) < cfg.budget.maxTokens; } catch { /* fail closed */ }
      if (!left) { stats.failures.quota = (stats.failures.quota ?? 0) + 1; done(503, 'unavailable:budget'); return json(res, 503, { error: 'unavailable' }); }
    }
    const out = await handler({ method: 'POST', clientId: client, body, timeoutMs: deadline - Date.now() });
    if (cfg.budget && out.usage) { const n = out.usage.promptTokens + out.usage.outputTokens + out.usage.thoughtTokens; try { await cfg.budget.add(n); } catch { log({ t: new Date().toISOString(), event: 'budget_store_error' }); } }
    if (out.usage) { stats.tokens.prompt += out.usage.promptTokens; stats.tokens.output += out.usage.outputTokens; stats.tokens.thought += out.usage.thoughtTokens; }
    if (out.failure) stats.failures[out.failure] = (stats.failures[out.failure] ?? 0) + 1;
    if (out.status === 502) {
      stats.upstreamErrors++;
      // Quota exhaustion, a retired model and a rejected key are not fixed by retrying: stop sending for a while.
      if (out.failure === 'quota') coolOff(Math.max(60, out.retryAfterSec ?? 0) * 1000, 'quota');
      else if (out.failure === 'auth') coolOff(MODEL_RECHECK_MS, 'auth');
      else if (out.failure === 'model_unavailable') { modelAvailable = false; nextModelCheck = Date.now() + MODEL_RECHECK_MS; log({ t: new Date().toISOString(), event: 'model_unavailable', model: cfg.checker?.model }); }
      else if (++consecutiveFailures >= circuitCfg.failures) coolOff(circuitCfg.coolOffMs, 'failures');
    }
    else if (out.status === 200) { stats.ok++; consecutiveFailures = 0; }
    done(out.status, out.status === 200 ? 'ok' : out.failure ? `${out.body.error}:${out.failure}` : String(out.body.error));
    return json(res, out.status, out.body);
  }

  function serveStatic(req: IncomingMessage, res: ServerResponse) {
    if (req.method !== 'GET' && req.method !== 'HEAD') { headers(res); res.statusCode = 405; return res.end(); }
    const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
    let p = normalize(join(dist, url));
    if (p !== dist && !p.startsWith(dist + sep)) { headers(res); res.statusCode = 403; return res.end(); }
    if (!existsSync(p) || statSync(p).isDirectory()) p = join(dist, 'index.html'); // single-page app fallback
    if (!existsSync(p)) { headers(res); res.statusCode = 404; return res.end('Not built. Run npm run build.'); }
    const immutable = p.includes(`${sep}assets${sep}index-`); // hashed bundle files
    headers(res, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream', 'cache-control': immutable ? 'public, max-age=31536000, immutable' : p.endsWith('manifest.json') || p.endsWith('.html') ? 'no-cache' : 'public, max-age=86400' });
    res.statusCode = 200;
    if (req.method === 'HEAD') return res.end();
    createReadStream(p).pipe(res);
  }

  return async function app(req: IncomingMessage, res: ServerResponse) {
    const path = (req.url ?? '/').split('?')[0];
    try {
      if (path === '/api/intent') return await intent(req, res);
      if (path === '/healthz') return json(res, 200, { ok: true, uptimeSec: Math.round((Date.now() - started) / 1000) });
      if (path === '/readyz') return json(res, 200, { ok: true, upstreamConfigured: !!handler.upstream && modelAvailable !== false, provider: { ...(cfg.describe ?? { provider: handler.upstream?.name ?? 'none' }), modelAvailable, ...(cfg.problem ? { problem: cfg.problem } : {}) }, limiter: cfg.limiter.kind, budget: cfg.budget?.kind ?? 'memory', circuit: Date.now() < openUntil ? 'open' : 'closed', tokensUsedToday: await tokensToday(), stats });
      return serveStatic(req, res);
    } catch { if (!res.headersSent) json(res, 500, { error: 'internal' }); else res.destroy(); }
  };
}

export function rulesFromEnv(env: Record<string, string | undefined> = process.env): Rule[] {
  try { const r = JSON.parse(env.RATE_LIMITS ?? ''); if (Array.isArray(r) && r.every((x) => x && typeof x.max === 'number' && typeof x.windowMs === 'number')) return r; } catch { /* defaults */ }
  return DEFAULT_RULES;
}

// Started directly (node dist-server/prod.mjs or vite-node server/prod.ts)
const isMain = (() => { try { return resolve(process.argv[1] ?? '') === resolve(new URL(import.meta.url).pathname); } catch { return false; } })();
if (isMain) {
  const root = resolve(new URL('..', import.meta.url).pathname);
  const dbPath = process.env.RATE_LIMIT_DB;
  const limiter: Limiter = dbPath ? new SqliteLimiter(dbPath, rulesFromEnv()) : new MemoryLimiter(rulesFromEnv());
  if (!dbPath) console.warn(JSON.stringify({ warning: 'RATE_LIMIT_DB not set: using in-memory limits, which reset on restart' }));
  const salt = process.env.CLIENT_ID_SALT || randomSalt();
  const choice = upstreamFromEnv(process.env);
  if (choice.problem) console.warn(JSON.stringify({ warning: choice.problem }));
  const app = createApp({ distDir: process.env.DIST_DIR ?? join(root, 'dist'), upstream: choice.upstream, checker: choice.checker, tokenBudget: choice.tokenBudget, describe: choice.describe, limiter, salt, allowedOrigin: process.env.ALLOWED_ORIGIN || undefined, trustProxyHeader: process.env.TRUST_PROXY_HEADER || undefined });
  // connectionsCheckingInterval makes Node enforce headersTimeout/requestTimeout promptly (default sweep is 30 s).
  const server = createServer({ requestTimeout: 10_000, headersTimeout: 5_000, keepAliveTimeout: 5_000, connectionsCheckingInterval: 1_000 }, app);
  const port = Number(process.env.PORT ?? 8080);
  server.listen(port, () => console.log(JSON.stringify({ started: new Date().toISOString(), port, limiter: limiter.kind, upstreamConfigured: !!choice.upstream, ...choice.describe })));
  const stop = () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 5000).unref(); };
  process.on('SIGTERM', stop); process.on('SIGINT', stop);
}
