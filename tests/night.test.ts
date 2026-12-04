// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import { describe, expect, it } from 'vitest';
import { allScenarios } from '../src/content';
import { Night, QUESTION_LIMIT, START_CANDLES } from '../src/domain/night';
import { selectGuests } from '../src/domain/adaptive';
import { emptyProgress, recordGuest, recordNight, weakness, loadProgress, saveProgress, type Storage } from '../src/domain/progress';
import type { Scenario } from '../src/domain/scenario';

const all = allScenarios();
const byId = (id: string): Scenario => all.find((s) => s.id === id)!;
const nightOf = (id: string) => new Night({ scenarios: [byId(id), ...all.filter((s) => s.id !== id)], length: 1, seed: 1 });
// length 1 draws a single guest; force that guest by using a one-element pool
const oneGuest = (id: string) => new Night({ scenarios: [byId(id)], length: 1, seed: 1 });

describe('Night: dialogue', () => {
  it('advances authored lines when an intent is repeated, then repeats the last', () => {
    const n = oneGuest('urgency-warden-veyra');
    const a = n.ask('verify_identity').lines.find((l) => l.speaker === 'guest')!.text;
    const b = n.ask('verify_identity').lines.find((l) => l.speaker === 'guest')!.text;
    const c = n.ask('verify_identity').lines.find((l) => l.speaker === 'guest')!.text;
    expect(a).not.toBe(b);
    expect(c).toBe(b);
  });

  it('reveals a clue from dialogue once, and from inspection once', () => {
    const n = oneGuest('urgency-warden-veyra');
    expect(n.ask('callback_official').revealed?.id).toBe('c_dodge');
    expect(n.ask('callback_official').revealed).toBeUndefined();
    expect(n.inspect('c_sender')?.id).toBe('c_sender');
    expect(n.inspect('c_sender')).toBeUndefined();
    expect(n.inspect('nope')).toBeUndefined();
  });

  it('is deterministic for the same questions', () => {
    const run = () => { const n = oneGuest('reward-lady-fortuna'); n.ask('ask_payment_method'); n.ask('comply'); return n.current.transcript.map((l) => l.text); };
    expect(run()).toEqual(run());
  });

  it('grows weary after the question limit', () => {
    const n = oneGuest('reward-lady-fortuna');
    const limit = n.current.limit;
    expect(limit).toBe(QUESTION_LIMIT[n.current.scenario.difficulty]);
    for (let i = 0; i < limit; i++) expect(n.ask('smalltalk_other').wearied).toBe(false);
    const r = n.ask('smalltalk_other');
    expect(r.wearied).toBe(true);
    expect(r.lines.some((l) => l.speaker === 'narrator')).toBe(true);
  });
});

describe('Night: decisions and scoring', () => {
  it('admitting an impostor costs two candles and records every tell as missed', () => {
    const n = oneGuest('urgency-warden-veyra');
    const o = n.decide('admit');
    expect(o.correct).toBe(false);
    expect(o.candleDelta).toBe(-2);
    expect(n.candles).toBe(START_CANDLES - 2);
    expect(o.missedTells.sort()).toEqual([...byId('urgency-warden-veyra').tells].sort());
  });

  it('unmasking an impostor with evidence earns full credit; without evidence it is a bluff', () => {
    const a = oneGuest('urgency-warden-veyra');
    a.inspect('c_code');
    a.inspect('c_deadline');
    expect(a.decide('unmask').scoreDelta).toBe(120 + 20);

    const b = oneGuest('urgency-warden-veyra');
    const o = b.decide('unmask');
    expect(o.correct).toBe(true);
    expect(o.scoreDelta).toBe(60);
    expect(o.note).toMatch(/bluff/i);
  });

  it('barring an impostor scores 60 plus 10 per evidence clue', () => {
    const n = oneGuest('reward-lady-fortuna');
    n.inspect('c_fee');
    expect(n.decide('bar').scoreDelta).toBe(70);
  });

  it('admitting a genuine guest earns a bonus for checking first', () => {
    const plain = oneGuest('honest-mistress-wren');
    expect(plain.decide('admit').scoreDelta).toBe(100);
    const checked = oneGuest('honest-mistress-wren');
    checked.ask('callback_official');
    expect(checked.decide('admit').scoreDelta).toBe(120);
  });

  it('barring or unmasking a genuine guest costs a candle and records a false alarm', () => {
    for (const d of ['bar', 'unmask'] as const) {
      const n = oneGuest('honest-mistress-wren');
      const o = n.decide(d);
      expect(o.correct).toBe(false);
      expect(n.candles).toBe(START_CANDLES - 1);
      expect(o.missedTells).toEqual(['false_alarm']);
    }
  });

  it('decides once, and ends the night after the last guest', () => {
    const n = oneGuest('honest-mistress-wren');
    const first = n.decide('admit');
    expect(n.decide('bar')).toBe(first);
    expect(n.over).toBe(true);
    expect(n.next()).toBe(false);
  });

  it('ends the night early when candles run out', () => {
    const n = new Night({ scenarios: all, length: 3, seed: 7 });
    n.decide(n.current.scenario.truth === 'impostor' ? 'admit' : 'bar');
    if (n.candles > 0) { n.next(); n.decide(n.current.scenario.truth === 'impostor' ? 'admit' : 'bar'); }
    if (n.candles > 0) { n.next(); n.decide(n.current.scenario.truth === 'impostor' ? 'admit' : 'bar'); }
    expect(n.over).toBe(true);
  });

  it('plays a full three guest night', () => {
    const n = new Night({ scenarios: all, length: 3, seed: 42 });
    let guests = 0;
    do {
      guests++;
      const s = n.current.scenario;
      n.ask('verify_identity');
      n.decide(s.truth === 'genuine' ? 'admit' : 'bar');
    } while (n.next());
    expect(guests).toBe(3);
    const sum = n.summary();
    expect(sum.correct).toBe(3);
    expect(sum.rank).toBe('Master of the Threshold');
    expect(sum.ending).toBe('guardian');
  });
});

describe('adaptive selection and progress', () => {
  it('is deterministic for a seed, draws without repeats and includes a genuine guest', () => {
    const a = selectGuests(all, 3, 99).map((s) => s.id);
    const b = selectGuests(all, 3, 99).map((s) => s.id);
    expect(a).toEqual(b);
    expect(new Set(a).size).toBe(a.length);
    expect(selectGuests(all, 3, 5).some((s) => s.truth === 'genuine')).toBe(true);
  });

  it('weights guests toward tells the player has missed', () => {
    const stats = { request_for_code: { seen: 4, missed: 4 } };
    let veyra = 0;
    for (let seed = 1; seed <= 200; seed++) if (selectGuests(all, 1, seed, stats)[0]?.id === 'urgency-warden-veyra') veyra++;
    let baseline = 0;
    for (let seed = 1; seed <= 200; seed++) if (selectGuests(all, 1, seed)[0]?.id === 'urgency-warden-veyra') baseline++;
    expect(veyra).toBeGreaterThan(baseline);
  });

  it('records stats, learned tells and a weakness', () => {
    const sc = byId('urgency-warden-veyra');
    const n = oneGuest(sc.id);
    const o = n.decide('admit');
    let p = recordGuest(emptyProgress(), sc, o);
    p = recordNight(p, n.score);
    expect(p.nights).toBe(1);
    expect(p.learned).toContain('request_for_code');
    const w = weakness(p);
    expect(w).not.toBeNull();
    expect(w!.message).toMatch(/Expect more guests/);
    expect(weakness(emptyProgress())).toBeNull();
  });

  it('saves and loads progress, survives bad or missing storage', () => {
    const mem = new Map<string, string>();
    const store: Storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v), removeItem: (k) => void mem.delete(k) };
    const p = { ...emptyProgress(), nights: 3, bestScore: 250 };
    saveProgress(store, p);
    expect(loadProgress(store).bestScore).toBe(250);
    mem.set('masquerade-manor:v1', '{not json');
    expect(loadProgress(store)).toEqual(emptyProgress());
    expect(loadProgress(undefined)).toEqual(emptyProgress());
    const throwing: Storage = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); }, removeItem: () => {} };
    expect(() => saveProgress(throwing, p)).not.toThrow();
    expect(loadProgress(throwing)).toEqual(emptyProgress());
  });
});

void nightOf;

import { actFor, ACTS, type Night as NightT } from '../src/domain/night';
import { ENDINGS } from '../src/domain/endings';
import { memoryFromHistory, GENUINE_SHARE } from '../src/domain/adaptive';
import { explainAdaptation, techniqueRanking } from '../src/domain/progress';

const play = (n: NightT, policy: (truth: 'impostor' | 'genuine', i: number) => 'admit' | 'bar' | 'unmask' | 'wrong') => {
  let i = 0;
  do {
    const truth = n.current.scenario.truth;
    const right = truth === 'genuine' ? 'admit' : 'bar';
    const p = policy(truth, i++);
    n.decide(p === 'wrong' ? (truth === 'genuine' ? 'bar' : 'admit') : p === 'admit' || p === 'bar' || p === 'unmask' ? (p === right || p === 'unmask' ? (truth === 'genuine' ? 'admit' : p) : p) : right);
  } while (n.next());
};

describe('a full ten-guest night', () => {
  it('has ten balanced, non-repeating guests that escalate through four acts', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const n = new Night({ scenarios: all, length: 10, seed });
      expect(n.total).toBe(10);
      expect(new Set(n.guests.map((g) => g.id)).size).toBe(10);
      const honest = n.guests.filter((g) => g.truth === 'genuine').length;
      expect(honest).toBe(Math.round(10 * GENUINE_SHARE));
    }
    let early = 0, late = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const g = new Night({ scenarios: all, length: 10, seed }).guests;
      early += g.slice(0, 5).reduce((a, s) => a + s.difficulty, 0);
      late += g.slice(5).reduce((a, s) => a + s.difficulty, 0);
    }
    expect(late).toBeGreaterThan(early);
  });

  it('moves through dusk, midnight, the witching hour and the last knock, with narration at each act', () => {
    expect([0, 1, 2, 3].map((i) => actFor(i, 10))).toEqual(['dusk', 'dusk', 'dusk', 'midnight']);
    expect(actFor(9, 10)).toBe('lastknock');
    expect(actFor(8, 10)).toBe('witching');
    const n = new Night({ scenarios: all, length: 10, seed: 3 });
    const intros: string[] = [];
    do { const t = n.current.transcript[0]; if (t.speaker === 'narrator') intros.push(t.text); n.decide('admit'); } while (n.next() && !n.over);
    expect(intros[0]).toBe(ACTS.dusk.intro);
    expect(new Set(intros).size).toBe(intros.length);
  });

  it('ends in The Guardian when the doorkeeper judges well', () => {
    const n = new Night({ scenarios: all, length: 10, seed: 11 });
    play(n, () => 'unmask');
    const s = n.summary();
    expect(n.history).toHaveLength(10);
    expect(s.candles).toBe(START_CANDLES);
    expect(s.ending).toBe('guardian');
  });

  it('ends in The Survivor when the manor survives with damage', () => {
    const n = new Night({ scenarios: all, length: 10, seed: 11 });
    play(n, (_t, i) => (i === 3 ? 'wrong' : 'unmask'));
    const s = n.summary();
    expect(s.candles).toBeGreaterThan(0);
    expect(s.candles).toBeLessThan(4);
    expect(s.ending).toBe('survivor');
  });

  it('ends in The Fallen Manor, early, when the candles run out', () => {
    const n = new Night({ scenarios: all, length: 10, seed: 11 });
    play(n, () => 'wrong');
    expect(n.candles).toBe(0);
    expect(n.history.length).toBeLessThan(10);
    expect(n.summary().ending).toBe('fallen');
    expect(ENDINGS.fallen.title).toBe('The Fallen Manor');
  });

  it('gives harder guests less patience, and patience never depends on time', () => {
    expect(QUESTION_LIMIT[1]).toBeGreaterThan(QUESTION_LIMIT[3]);
    const n = oneGuest('credentials-archivist-quill');
    const before = n.questionsLeft;
    expect(before).toBe(QUESTION_LIMIT[2]);
    n.ask('comply');
    expect(n.questionsLeft).toBe(before - 1);
  });
});

describe('the Manor remembers', () => {
  const missed = { request_for_credentials: { seen: 3, missed: 3 } } as const;
  const hasTell = (s: Scenario) => s.tells.includes('request_for_credentials');

  it('sends guests carrying a missed tell more often, using only in-game history', () => {
    let withMemory = 0, without = 0;
    for (let seed = 1; seed <= 300; seed++) {
      withMemory += selectGuests(all, 4, seed, missed).filter(hasTell).length;
      without += selectGuests(all, 4, seed).filter(hasTell).length;
    }
    expect(withMemory).toBeGreaterThan(without * 1.3);
  });

  it('keeps honest guests in every night even when the player is suspicious of everyone', () => {
    const suspicious = { false_alarm: { seen: 8, missed: 8 } };
    for (let seed = 1; seed <= 40; seed++) expect(selectGuests(all, 10, seed, suspicious).filter((s) => s.truth === 'genuine').length).toBeGreaterThanOrEqual(3);
  });

  it('avoids repeating guests the player just met', () => {
    const recent = all.slice(0, 5).map((s) => s.id);
    let seenRecent = 0, baseline = 0;
    for (let seed = 1; seed <= 200; seed++) {
      seenRecent += selectGuests(all, 5, seed, {}, recent).filter((s) => recent.includes(s.id)).length;
      baseline += selectGuests(all, 5, seed, {}, []).filter((s) => recent.includes(s.id)).length;
    }
    expect(seenRecent).toBeLessThan(baseline * 0.7);
  });

  it('explains why a guest was sent, and says nothing when there is no history', () => {
    const quill = byId('credentials-archivist-quill');
    expect(memoryFromHistory(quill, missed)).toMatchObject({ source: 'before' });
    expect(quill.tells).toContain(memoryFromHistory(quill, missed)!.tell);
    expect(memoryFromHistory(quill, {})).toBeNull();
    expect(memoryFromHistory(byId('honest-mistress-wren'), { false_alarm: { seen: 2, missed: 1 } })).toMatchObject({ tell: 'false_alarm' });
    const n = new Night({ scenarios: [byId('credentials-archivist-quill')], length: 1, seed: 1, stats: missed });
    expect(n.current.memory).toMatchObject({ source: 'before' });
  });

  it('is explainable in the Grimoire: numbers, rules, and no claims beyond the game', () => {
    const lines = explainAdaptation({ ...emptyProgress(), tellStats: missed }, all);
    expect(lines.join(' ')).toMatch(/35%/);
    expect(lines.join(' ')).toMatch(/missed 3 of 3/);
    expect(lines.join(' ')).toMatch(/only counts what you did in this game/);
  });

  it('records encounters, missed clues, techniques, nights and endings', () => {
    const sc = byId('urgency-warden-veyra');
    const n = oneGuest(sc.id);
    n.ask('callback_official');
    n.inspect('c_code');
    const o = n.decide('unmask');
    let p = recordGuest(emptyProgress(), sc, o, n.current);
    const e = p.encounters[0];
    expect(e).toMatchObject({ scenarioId: sc.id, decision: 'unmask', correct: true, night: 1 });
    expect(e.foundClues).toContain('The code request');
    expect(e.missedClues.length).toBeGreaterThan(0);
    expect(p.techniques.callback_official).toEqual({ asked: 1, revealed: 1 });
    expect(techniqueRanking(p)[0].intent).toBe('callback_official');
    p = recordNight(p, 140, 'guardian', 1, 1);
    expect(p.nightLog[0]).toMatchObject({ ending: 'guardian', score: 140 });
    expect(p.endings.guardian).toBe(1);
  });
});

describe('consequence wording', () => {
  it('names the guest, never starts a sentence with a title fragment', () => {
    for (const sc of all) {
      const n = new Night({ scenarios: [sc], length: 1, seed: 1 });
      const o = n.decide(sc.truth === 'impostor' ? 'admit' : 'bar');
      expect(o.consequence.startsWith(sc.guest.name)).toBe(true);
    }
  });
});
