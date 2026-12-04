// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import { makeRng } from './rng';
import type { Scenario } from './scenario';
import type { TellStats } from './progress';
import type { TellId } from './tells';
import type { Memory } from './memory';

export const GENUINE_SHARE = 0.35;

function missRate(stats: TellStats, tell: TellId): number {
  const st = stats[tell];
  return st ? st.missed / (st.seen + 1) : 0;
}

/** Sampling weight: 1 + 4 x (sum of the miss rates of the scenario's tells), reduced for recently played guests. */
export function scenarioWeight(s: Scenario, stats: TellStats, recentIds: readonly string[]): number {
  const miss = s.truth === 'genuine' ? missRate(stats, 'false_alarm') : s.tells.reduce((a, t) => a + missRate(stats, t), 0);
  const base = 1 + 4 * miss;
  return recentIds.includes(s.id) ? base * 0.3 : base;
}

function weightedPick(pool: Scenario[], count: number, rng: () => number, stats: TellStats, recent: readonly string[]): Scenario[] {
  const rest = [...pool];
  const out: Scenario[] = [];
  while (out.length < count && rest.length) {
    const weights = rest.map((s) => scenarioWeight(s, stats, recent));
    const total = weights.reduce((a, b) => a + b, 0);
    let r = rng() * total;
    let idx = 0;
    for (; idx < rest.length - 1; idx++) { r -= weights[idx]; if (r < 0) break; }
    out.push(rest.splice(idx, 1)[0]);
  }
  return out;
}

/**
 * Chooses a night's guests. Deterministic for a given seed.
 * - About 35% honest guests (at least one when length >= 3).
 * - Impostors and honest guests are each drawn without repeats, weighted toward tells the player has missed.
 * - Order escalates by difficulty with some jitter, so the night builds to its hardest encounters.
 */
export function selectGuests(all: readonly Scenario[], length: number, seed: number, stats: TellStats = {}, recentIds: readonly string[] = []): Scenario[] {
  const rng = makeRng(seed);
  const genuine = all.filter((s) => s.truth === 'genuine');
  const impostors = all.filter((s) => s.truth === 'impostor');
  const n = Math.min(length, all.length);
  let g = n >= 3 ? Math.max(1, Math.round(n * GENUINE_SHARE)) : 0;
  g = Math.min(g, genuine.length);
  let i = Math.min(n - g, impostors.length);
  g = Math.min(genuine.length, n - i);
  const picked = [...weightedPick(impostors, i, rng, stats, recentIds), ...weightedPick(genuine, g, rng, stats, recentIds)];
  return picked
    .map((s) => ({ s, key: s.difficulty + rng() * 1.3 }))
    .sort((a, b) => a.key - b.key)
    .map((x) => x.s);
}

/** Why the Manor chose this guest from earlier nights, or null when it was not shaped by the player's history. */
export function memoryFromHistory(s: Scenario, stats: TellStats): Memory | null {
  if (s.truth === 'genuine') {
    const st = stats.false_alarm;
    return st && st.missed > 0 ? { source: 'before', tell: 'false_alarm', channel: s.channel } : null;
  }
  let best: { tell: TellId; rate: number } | null = null;
  for (const t of s.tells) {
    const st = stats[t];
    if (!st || st.missed < 1) continue;
    const rate = missRate(stats, t);
    if (!best || rate > best.rate) best = { tell: t, rate };
  }
  return best ? { source: 'before', tell: best.tell, channel: s.channel } : null;
}
