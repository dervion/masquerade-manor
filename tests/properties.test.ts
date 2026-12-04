// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
// Property-based tests for adaptive selection and the Manor's answers (spec: .kiro/specs/competition-excellence R2, R6).
// A small seeded generator (no dependency, no shrinking): every failure message includes the case seed to replay it.
import { describe, expect, it } from 'vitest';
import { allScenarios } from '../src/content';
import { GENUINE_SHARE, selectGuests } from '../src/domain/adaptive';
import { MAX_SWAPS, Night, type Decision } from '../src/domain/night';
import type { TellStats } from '../src/domain/progress';
import { makeRng } from '../src/domain/rng';
import { TELLS, type TellId } from '../src/domain/tells';

const all = allScenarios();
const TELL_IDS = Object.keys(TELLS) as TellId[];
const CASES = 400;

interface Case { seed: number; length: number; stats: TellStats; recent: string[]; decisions: Decision[]; inspect: boolean[] }

function genCase(caseSeed: number): Case {
  const r = makeRng(caseSeed);
  const int = (n: number) => Math.floor(r() * n);
  const stats: TellStats = {};
  for (const t of TELL_IDS) if (r() < 0.3) { const seen = 1 + int(5); stats[t] = { seen, missed: int(seen + 1) }; }
  const recent = all.filter(() => r() < 0.2).map((s) => s.id);
  // A third of the players trust everyone, so the swap cap is actually reached.
  const trusting = r() < 0.33;
  const decisions = Array.from({ length: 10 }, () => (trusting ? 'admit' : (['admit', 'bar', 'unmask'] as const)[int(3)]));
  return { seed: int(2 ** 31), length: 1 + int(10), stats, recent, decisions, inspect: Array.from({ length: 10 }, () => r() < 0.5) };
}

/** Plays a whole night and records what each decision saw. */
function play(c: Case) {
  const n = new Night({ scenarios: all, length: c.length, seed: c.seed, stats: c.stats, recentIds: c.recent });
  const initial = n.guests.map((g) => g.id);
  const decidedIds: string[] = [];
  const admitted: boolean[] = [];
  let i = 0;
  do {
    const sc = n.current.scenario;
    if (c.inspect[i]) { const clue = sc.clues.find((x) => x.tell || x.reassuring); if (clue) n.inspect(clue.id); }
    n.decide(c.decisions[i]);
    decidedIds.push(sc.id);
    admitted.push(c.decisions[i] === 'admit');
    i++;
  } while (n.next());
  return { n, initial, decidedIds, admitted };
}

describe('properties: guest selection', () => {
  it('always has the right length, no repeats, the fixed honest share, and is deterministic', () => {
    for (let k = 1; k <= CASES; k++) {
      const c = genCase(k);
      const a = selectGuests(all, c.length, c.seed, c.stats, c.recent);
      const msg = `case ${k}`;
      expect(a.length, msg).toBe(c.length);
      expect(new Set(a.map((s) => s.id)).size, msg).toBe(a.length);
      const honest = a.filter((s) => s.truth === 'genuine').length;
      expect(honest, msg).toBe(c.length >= 3 ? Math.max(1, Math.round(c.length * GENUINE_SHARE)) : 0);
      expect(selectGuests(all, c.length, c.seed, c.stats, c.recent).map((s) => s.id), msg).toEqual(a.map((s) => s.id));
    }
  });

  it('responds differently to different player histories', () => {
    const urgent = all.filter((s) => s.tells.includes('urgent_deadline')).map((s) => s.id);
    const count = (stats: TellStats) => {
      let n = 0;
      for (let seed = 1; seed <= 300; seed++) n += selectGuests(all, 10, seed, stats).filter((s) => urgent.includes(s.id)).length;
      return n;
    };
    const none = count({});
    const missedDeadlines = count({ urgent_deadline: { seen: 4, missed: 4 } });
    const missedAuthority = count({ authority_claim: { seen: 4, missed: 4 } });
    expect(missedDeadlines).toBeGreaterThan(none * 1.1);
    expect(missedDeadlines).toBeGreaterThan(missedAuthority);
    // Same seeds, different histories: the nights themselves differ for most seeds.
    let differ = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const a = selectGuests(all, 10, seed, { urgent_deadline: { seen: 4, missed: 4 } }).map((s) => s.id).join();
      const b = selectGuests(all, 10, seed, { false_alarm: { seen: 4, missed: 4 } }).map((s) => s.id).join();
      if (a !== b) differ++;
    }
    expect(differ).toBeGreaterThan(100);
  });
});

describe("properties: the Manor's answers during a night", () => {
  it('never rewrites the past, keeps length and honest count, swaps at most twice, and every link is sound', () => {
    let echoes = 0; let swaps = 0; let maxed = 0;
    for (let k = 1; k <= CASES; k++) {
      const c = genCase(k);
      const { n, initial, decidedIds, admitted } = play(c);
      const msg = `case ${k} (seed ${c.seed}, length ${c.length})`;
      const final = n.guests.map((g) => g.id);
      expect(final.length, msg).toBe(initial.length);
      expect(new Set(final).size, msg).toBe(final.length);
      expect(n.guests.filter((g) => g.truth === 'genuine').length, msg)
        .toBe(initial.filter((id) => all.find((s) => s.id === id)!.truth === 'genuine').length);
      // Every guest the player met is still in its place: the past is never rewritten.
      expect(final.slice(0, decidedIds.length), msg).toEqual(decidedIds);
      expect(n.swaps, msg).toBeLessThanOrEqual(MAX_SWAPS);
      for (const e of n.echoes) {
        const from = n.guests[e.fromIndex]; const to = n.guests[e.slot];
        expect(e.slot, msg).toBeGreaterThan(e.fromIndex);
        if (e.tell === 'false_alarm') {
          expect(from.truth, msg).toBe('genuine'); expect(to.truth, msg).toBe('genuine');
          expect(admitted[e.fromIndex], msg).toBe(false);
          expect(e.swapped, msg).toBe(false);
        } else {
          expect(admitted[e.fromIndex], msg).toBe(true);
          expect(from.tells, msg).toContain(e.tell);
          expect(to.truth, msg).toBe('impostor'); expect(to.tells, msg).toContain(e.tell);
        }
      }
      expect(new Set(n.echoes.map((e) => e.slot)).size, msg).toBe(n.echoes.length);
      echoes += n.echoes.length; swaps += n.swaps; if (n.swaps === MAX_SWAPS) maxed++;
      // Same seed and the same decisions: the same night.
      const again = play(c);
      expect(again.n.guests.map((g) => g.id), msg).toEqual(final);
      expect(again.n.echoes, msg).toEqual(n.echoes);
    }
    // The generator must actually exercise links and swaps, or the properties prove nothing.
    expect(echoes).toBeGreaterThan(CASES / 2);
    expect(swaps).toBeGreaterThan(20);
    expect(maxed, 'some nights must reach the swap cap').toBeGreaterThan(5);
  });

  it('responds to what the player does: the same night diverges after an admitted impostor', () => {
    let diverged = 0; let tried = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const a = new Night({ scenarios: all, length: 10, seed });
      if (a.current.scenario.truth !== 'impostor') continue;
      tried++;
      const b = new Night({ scenarios: all, length: 10, seed });
      a.decide('admit'); b.decide('bar');
      expect(b.echoes).toEqual([]);
      if (a.echoes.length) diverged++;
    }
    expect(tried).toBeGreaterThan(50);
    expect(diverged / tried).toBeGreaterThan(0.9);
  });
});
