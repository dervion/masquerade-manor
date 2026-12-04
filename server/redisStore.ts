// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Durable rate limits and global token budget over the Upstash Redis REST API (fetch only, no dependency), for
 * serverless hosts such as Vercel where local files and memory do not survive or are not shared between instances.
 * Docs (fetched 2026-12-03): upstash.com/docs/redis/features/restapi (`POST {url}/pipeline`, Bearer token).
 * Keys hold only counters: `mm:<rule>:<pseudonymous client id or *>:<window>` and `mm:tokens:<day>`. No player text.
 * Any store error denies the request (fail closed), so an outage can never remove the spending limits.
 */
import { DEFAULT_RULES, type Decision, type Limiter, type Rule } from './limiter';

export interface RedisRest { url: string; token: string; fetchImpl?: typeof fetch; timeoutMs?: number }

export async function pipeline(r: RedisRest, cmds: (string | number)[][]): Promise<unknown[]> {
  const res = await (r.fetchImpl ?? fetch)(`${r.url.replace(/\/$/, '')}/pipeline`, {
    method: 'POST', headers: { authorization: `Bearer ${r.token}`, 'content-type': 'application/json' },
    body: JSON.stringify(cmds), signal: AbortSignal.timeout(r.timeoutMs ?? 400),
  });
  if (!res.ok) throw new Error(`store ${res.status}`);
  const out = (await res.json()) as { result?: unknown; error?: string }[];
  if (!Array.isArray(out) || out.some((x) => x?.error)) throw new Error('store error');
  return out.map((x) => x.result);
}

/**
 * Atomic check-then-increment, the same semantics as the memory and SQLite limiters: every rule is checked first and
 * the counters move only when all pass, so a client that is already limited cannot use up the global allowance.
 * Returns the 1-based index of the first rule that refuses, or 0 when allowed.
 */
export const LIMIT_SCRIPT = `for i=1,#KEYS do
  if tonumber(redis.call('GET', KEYS[i]) or '0') >= tonumber(ARGV[i]) then return i end
end
for i=1,#KEYS do
  redis.call('INCR', KEYS[i])
  redis.call('PEXPIREAT', KEYS[i], ARGV[#KEYS + i])
end
return 0`;

export class RedisRestLimiter implements Limiter {
  readonly kind = 'redis';
  constructor(private r: RedisRest, private rules: Rule[] = DEFAULT_RULES) {}
  async check(clientId: string, now = Date.now()): Promise<Decision> {
    const ks = this.rules.map((rule) => { const w = Math.floor(now / rule.windowMs); return { rule, key: `mm:${rule.name}:${rule.scope === 'client' ? clientId : '*'}:${w}`, expires: (w + 1) * rule.windowMs }; });
    const [denied] = await pipeline(this.r, [['EVAL', LIMIT_SCRIPT, ks.length, ...ks.map((k) => k.key), ...ks.map((k) => k.rule.max), ...ks.map((k) => k.expires + 60_000)]]);
    const i = Number(denied);
    if (!Number.isInteger(i) || i < 0 || i > ks.length) throw new Error('store error');
    return i === 0 ? { allowed: true } : { allowed: false, rule: ks[i - 1].rule.name, retryAfterSec: Math.ceil((ks[i - 1].expires - now) / 1000) };
  }
}

/** A global token budget per day, shared by every instance. */
export interface TokenBudget {
  readonly kind: string;
  readonly maxTokens: number;
  used(now?: number): Promise<number>;
  add(tokens: number, now?: number): Promise<void>;
}

const DAY = 86_400_000;
export class RedisTokenBudget implements TokenBudget {
  readonly kind = 'redis';
  constructor(private r: RedisRest, readonly maxTokens: number) {}
  private key(now: number) { return `mm:tokens:${Math.floor(now / DAY)}`; }
  async used(now = Date.now()) { const [v] = await pipeline(this.r, [['GET', this.key(now)]]); return Number(v) || 0; }
  async add(tokens: number, now = Date.now()) {
    if (tokens <= 0) return;
    const k = this.key(now);
    await pipeline(this.r, [['INCRBY', k, Math.round(tokens)], ['PEXPIREAT', k, (Math.floor(now / DAY) + 2) * DAY]]);
  }
}

/** Upstash credentials from the environment: its own names, or the names the Vercel Marketplace integration sets. */
export function redisFromEnv(env: Record<string, string | undefined>, fetchImpl?: typeof fetch): RedisRest | undefined {
  const url = env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN;
  return url && token && /^https?:\/\//.test(url) ? { url, token, fetchImpl } : undefined;
}
