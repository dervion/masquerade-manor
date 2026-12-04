// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import { createHmac, randomBytes } from 'node:crypto';

/**
 * Rate limiting for the intent proxy. Fixed windows, checked per client and globally.
 * - MemoryLimiter: development only (lost on restart, per process).
 * - SqliteLimiter: durable across restarts and shared by every process using the same file (single host).
 * Keys never contain raw IP addresses: the client id is an HMAC with a secret salt.
 */
export interface Rule { name: string; scope: 'client' | 'global'; max: number; windowMs: number }
export interface Decision { allowed: boolean; rule?: string; retryAfterSec?: number }
export interface Limiter { readonly kind: string; check(clientId: string, now?: number): Decision | Promise<Decision> }

export const DEFAULT_RULES: Rule[] = [
  { name: 'client-minute', scope: 'client', max: 30, windowMs: 60_000 },
  { name: 'client-day', scope: 'client', max: 400, windowMs: 86_400_000 },
  { name: 'global-minute', scope: 'global', max: 600, windowMs: 60_000 },
  { name: 'global-day', scope: 'global', max: 20_000, windowMs: 86_400_000 },
];

const keysFor = (rules: Rule[], clientId: string, now: number) => rules.map((r) => {
  const win = Math.floor(now / r.windowMs);
  return { rule: r, key: `${r.name}:${r.scope === 'client' ? clientId : '*'}:${win}`, expires: (win + 1) * r.windowMs };
});

export class MemoryLimiter implements Limiter {
  readonly kind = 'memory';
  private counts = new Map<string, { n: number; expires: number }>();
  constructor(private rules: Rule[] = DEFAULT_RULES) {}
  check(clientId: string, now = Date.now()): Decision {
    const ks = keysFor(this.rules, clientId, now);
    for (const k of ks) { const c = this.counts.get(k.key); if (c && c.n >= k.rule.max) return { allowed: false, rule: k.rule.name, retryAfterSec: Math.ceil((k.expires - now) / 1000) }; }
    for (const k of ks) { const c = this.counts.get(k.key); this.counts.set(k.key, { n: (c?.n ?? 0) + 1, expires: k.expires }); }
    if (this.counts.size > 20_000) for (const [k, v] of this.counts) if (v.expires <= now) this.counts.delete(k);
    return { allowed: true };
  }
}

export class SqliteLimiter implements Limiter {
  readonly kind = 'sqlite';
  private db: any;
  private get: any; private bump: any; private purge: any; private begin: any; private commit: any; private rollback: any;
  private lastPurge = 0;
  constructor(path: string, private rules: Rule[] = DEFAULT_RULES, DatabaseSync?: any) {
    // node:sqlite is loaded lazily so the module also works where it is unavailable (the memory limiter is used there).
    const Ctor = DatabaseSync ?? (globalThis as any).process?.getBuiltinModule?.('node:sqlite')?.DatabaseSync;
    if (!Ctor) throw new Error('node:sqlite is not available in this Node version');
    this.db = new Ctor(path);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 2000; CREATE TABLE IF NOT EXISTS hits (k TEXT PRIMARY KEY, n INTEGER NOT NULL, expires INTEGER NOT NULL)');
    this.get = this.db.prepare('SELECT n FROM hits WHERE k = ?');
    this.bump = this.db.prepare('INSERT INTO hits (k, n, expires) VALUES (?, 1, ?) ON CONFLICT(k) DO UPDATE SET n = n + 1');
    this.purge = this.db.prepare('DELETE FROM hits WHERE expires <= ?');
    this.begin = this.db.prepare('BEGIN IMMEDIATE'); this.commit = this.db.prepare('COMMIT'); this.rollback = this.db.prepare('ROLLBACK');
  }
  check(clientId: string, now = Date.now()): Decision {
    const ks = keysFor(this.rules, clientId, now);
    this.begin.run();
    try {
      for (const k of ks) { const row = this.get.get(k.key) as { n: number } | undefined; if (row && row.n >= k.rule.max) { this.commit.run(); return { allowed: false, rule: k.rule.name, retryAfterSec: Math.ceil((k.expires - now) / 1000) }; } }
      for (const k of ks) this.bump.run(k.key, k.expires);
      if (now - this.lastPurge > 60_000) { this.purge.run(now); this.lastPurge = now; }
      this.commit.run();
      return { allowed: true };
    } catch (e) { try { this.rollback.run(); } catch { /* already rolled back */ } throw e; }
  }
  close(): void { this.db.close(); }
}

/** Opaque, non-reversible client id. The salt is a server secret; rotate it to forget all clients. */
export function clientIdOf(ip: string, salt: string): string {
  return createHmac('sha256', salt).update(ip).digest('base64url').slice(0, 22);
}
export const randomSalt = () => randomBytes(32).toString('base64url');
