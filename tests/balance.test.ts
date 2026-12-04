// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import { describe, expect, it } from 'vitest';
import { allScenarios } from '../src/content';
import { INTENT_IDS } from '../src/domain/intents';
import { Night } from '../src/domain/night';
import { POLICIES, questionsToEvidence, simulate } from '../src/tools/balance';

const all = allScenarios();
const pol = (prefix: string) => Object.entries(POLICIES).find(([k]) => k.startsWith(prefix))![1];
const run = (prefix: string) => simulate(all, pol(prefix), 300, 10, false);

describe('game balance (300 seeded ten-guest nights per strategy)', () => {
  it('rewards following the evidence: careful play reaches The Guardian', () => {
    expect(run('careful').endings.guardian).toBe(300);
    expect(run('quick').endings.guardian).toBe(300);
  });

  it('cannot be won by rejecting everyone: honest guests are always there', () => {
    const s = run('suspicious');
    expect(s.endings.guardian).toBe(0);
    expect(s.meanScore).toBeLessThan(run('careful').meanScore * 0.35);
  });

  it('cannot be won by trusting everyone: the manor falls', () => {
    expect(run('trusts').endings.fallen).toBeGreaterThanOrEqual(295);
  });

  it('cannot be won by judging on how a message looks, or by luck', () => {
    expect(run('instinct').endings.guardian).toBe(0);
    expect(run('instinct').meanAccuracy).toBeLessThan(0.7);
    expect(run('coin').endings.guardian).toBeLessThanOrEqual(15);
  });

  it('makes questioning matter: reading alone is not enough to win reliably', () => {
    const reader = run('reader');
    expect(reader.endings.guardian / 300).toBeLessThan(0.15);
    expect(reader.meanScore).toBeLessThan(run('careful').meanScore * 0.85);
  });

  it('adaptation does not make careful play harder or break the night', () => {
    const s = simulate(all, pol('careful'), 100, 10, true);
    expect(s.endings.guardian).toBe(100);
  });
});

describe('evidence design', () => {
  const info = all.map((s) => ({ s, ...questionsToEvidence(s) }));

  it('difficulty 1 shows its evidence in the missive; difficulty 3 keeps all of it behind questions', () => {
    for (const { s, free } of info) {
      if (s.difficulty === 1) expect(free, s.id).toBeGreaterThan(0);
      if (s.difficulty === 3) expect(free, s.id).toBe(0);
    }
  });

  it('every guest yields two pieces of evidence within four questions, well inside the guest\'s patience', () => {
    const limit = { 1: 10, 2: 8, 3: 7 } as const;
    for (const { s, free, byQuestions } of info) {
      const idx = byQuestions.findIndex((n) => n >= 2);
      const needed = free >= 2 ? 0 : idx === -1 ? Infinity : idx + 1;
      expect(needed, s.id).toBeLessThanOrEqual(4);
      expect(needed, s.id).toBeLessThan(limit[s.difficulty]);
      expect(INTENT_IDS.filter((i) => s.responses[i].reveals).length, s.id).toBeGreaterThanOrEqual(2);
    }
  });

  it('the two core skills, asking for proof and offering to check independently, uncover evidence for hard guests', () => {
    const evidence = (s: (typeof all)[number], id?: string) => { const c = s.clues.find((x) => x.id === id); return !!c && (s.truth === 'impostor' ? !!c.tell : !!c.reassuring); };
    for (const s of all.filter((x) => x.difficulty === 3)) {
      const hit = evidence(s, s.responses.verify_identity.reveals) || evidence(s, s.responses.callback_official.reveals);
      expect(hit, s.id).toBe(true);
    }
  });
});

describe('all 25 guests, one at a time', () => {
  const sim = (sc: (typeof all)[number], policy: string) => {
    const n = new Night({ scenarios: [sc], length: 1, seed: 1 });
    const d = pol(policy)(n, () => 0.5);
    return { n, o: n.decide(d) };
  };
  it.each(all.map((s) => [s.id, s] as const))('%s: careful play is right, with clear feedback; admitting or barring blindly is wrong where it should be', (_id, sc) => {
    const careful = sim(sc, 'careful');
    expect(careful.o.correct).toBe(true);
    expect(careful.n.current.transcript[0].text.length).toBeGreaterThan(20);
    const trusting = sim(sc, 'trusts');
    const suspicious = sim(sc, 'suspicious');
    if (sc.truth === 'impostor') { expect(trusting.o.consequence.startsWith(sc.guest.name)).toBe(true); expect(trusting.o.correct).toBe(false); expect(trusting.o.candleDelta).toBe(-2); expect(suspicious.o.correct).toBe(true); }
    else { expect(suspicious.o.consequence.startsWith(sc.guest.name)).toBe(true); expect(trusting.o.correct).toBe(true); expect(suspicious.o.correct).toBe(false); expect(suspicious.o.missedTells).toEqual(['false_alarm']); }
    expect(trusting.o.headline.length).toBeGreaterThan(3);
  });
});
