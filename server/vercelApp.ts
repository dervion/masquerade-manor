// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The Vercel Function: /api/intent, /readyz and /healthz from one function (static files are served by Vercel).
 * It reuses the production server (server/prod.ts) with serverless-safe state:
 * - Rate limits and the global token budget live in Upstash Redis (REST), shared by every instance and durable.
 *   Without a store the live interpreter stays OFF (the game offers the nine moves): limits that reset on every cold
 *   start would not bound spending.
 * - CLIENT_ID_SALT is required too, so per-player limits survive across instances.
 * - The client address comes from Vercel's x-real-ip header.
 * Per-instance state (circuit breaker, model availability) only makes a failing provider back off faster or slower;
 * any failure still returns the moves at once.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp, rulesFromEnv, type ServerConfig } from './prod';
import { MemoryLimiter, randomSalt } from './limiter';
import { RedisRestLimiter, RedisTokenBudget, redisFromEnv } from './redisStore';
import { upstreamFromEnv } from './upstream';

type Env = Record<string, string | undefined>;

export function vercelConfig(env: Env, fetchImpl: typeof fetch = fetch): { config: ServerConfig; live: boolean; problem?: string } {
  const choice = upstreamFromEnv(env, fetchImpl);
  const redis = redisFromEnv(env, fetchImpl);
  let problem = choice.problem;
  let upstream = choice.upstream, checker = choice.checker;
  if (upstream && !redis) problem = 'Live interpreter off: set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN (or connect Upstash for Redis) so limits and the token budget are durable';
  else if (upstream && !env.CLIENT_ID_SALT) problem = 'Live interpreter off: set CLIENT_ID_SALT (a long random secret) so per-player limits hold across instances';
  if (problem) { upstream = undefined; checker = undefined; }
  const rules = rulesFromEnv(env);
  const config: ServerConfig = {
    distDir: '/nonexistent', // Vercel serves the static files
    upstream, checker,
    describe: upstream ? choice.describe : { ...choice.describe, provider: 'none' },
    problem,
    limiter: redis ? new RedisRestLimiter(redis, rules) : new MemoryLimiter(rules),
    budget: redis ? new RedisTokenBudget(redis, choice.tokenBudget.maxTokens) : undefined,
    tokenBudget: choice.tokenBudget,
    salt: env.CLIENT_ID_SALT || randomSalt(),
    allowedOrigin: env.ALLOWED_ORIGIN || undefined,
    trustProxyHeader: env.TRUST_PROXY_HEADER || 'x-real-ip',
    fetchImpl,
  };
  return { config, live: !!upstream, problem };
}

const ROUTES: Record<string, string> = { intent: '/api/intent', readyz: '/readyz', healthz: '/healthz' };

/** Wraps the app: maps the rewrite (`/api/index?route=readyz`) back to the public path, and serves nothing else. */
export function createVercelHandler(env: Env, fetchImpl?: typeof fetch) {
  const { config, problem } = vercelConfig(env, fetchImpl);
  if (problem) console.warn(JSON.stringify({ warning: problem }));
  const app = createApp(config);
  return async (req: IncomingMessage, res: ServerResponse) => {
    const u = new URL(req.url ?? '/', 'http://x');
    const path = ROUTES[u.searchParams.get('route') ?? ''] ?? u.pathname;
    if (!Object.values(ROUTES).includes(path)) { res.statusCode = 404; res.setHeader('content-type', 'application/json'); return res.end('{"error":"not_found"}'); }
    req.url = path;
    return app(req, res);
  };
}
