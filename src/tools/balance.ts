// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import { INTENT_IDS } from '../domain/intents';
import { makeRng } from '../domain/rng';
import { Night, type Decision } from '../domain/night';
import type { Scenario } from '../domain/scenario';
import type { Ending } from '../domain/endings';
import { emptyProgress, recordGuest, recordNight, type Progress } from '../domain/progress';

export type Policy = (n: Night, rng: () => number) => Decision;

const exploreAll = (n: Night) => { const sc = n.current.scenario; for (const s of [sc.message.from, sc.message.subject, ...sc.message.body]) if (s?.clue) n.inspect(s.clue); };
const sawTell = (n: Night) => n.current.found.some((id) => n.current.scenario.clues.find((c) => c.id === id)?.tell);

// A rough, deliberately naive "looks suspicious" reader: it only sees surface words in the message.
const SUSPICIOUS_WORDS = /(urgent|today|midnight|hours|warrant|account|pay|fee|gift|crypto|password|transfer|suspended|refund|prize|won|code|new number|secret|do not tell|keep this)/i;
const looksSuspicious = (sc: Scenario) => SUSPICIOUS_WORDS.test([sc.message.from, sc.message.subject, ...sc.message.body].map((s) => s?.t ?? '').join(' '));

export const POLICIES: Record<string, Policy> = {
  'careful (inspects the missive, asks to verify and call back, follows the evidence)': (n) => {
    exploreAll(n); n.ask('verify_identity'); n.ask('callback_official');
    return sawTell(n) ? 'unmask' : 'admit';
  },
  'quick (reads the missive and asks one question)': (n) => { exploreAll(n); n.ask('callback_official'); return sawTell(n) ? 'unmask' : 'admit'; },
  'reader (inspects the missive, never asks a question)': (n) => { exploreAll(n); return sawTell(n) ? 'unmask' : 'admit'; },
  'instinct (never investigates, judges on how the message looks)': (n) => (looksSuspicious(n.current.scenario) ? 'bar' : 'admit'),
  'suspicious of everyone (bars every guest)': () => 'bar',
  'trusts everyone (admits every guest)': () => 'admit',
  'coin flip': (_n, rng) => (rng() < 0.5 ? 'admit' : 'bar'),
};

export interface Summary { nights: number; endings: Record<Ending, number>; meanScore: number; meanCandles: number; meanAccuracy: number; meanGuests: number }

export function simulate(scenarios: Scenario[], policy: Policy, nights = 500, length = 10, adaptive = false): Summary {
  const endings: Record<Ending, number> = { guardian: 0, survivor: 0, fallen: 0 };
  let score = 0, candles = 0, acc = 0, guests = 0;
  let progress: Progress = emptyProgress();
  for (let seed = 1; seed <= nights; seed++) {
    const rng = makeRng(seed * 7919);
    const n = new Night({ scenarios, length, seed, stats: adaptive ? progress.tellStats : {}, recentIds: adaptive ? progress.recentIds : [] });
    do {
      const st = n.current;
      const d = policy(n, rng);
      const o = n.decide(d);
      if (adaptive) progress = recordGuest(progress, st.scenario, o, st);
    } while (n.next());
    const s = n.summary();
    endings[s.ending]++; score += s.score; candles += s.candles; acc += s.guests ? s.correct / s.guests : 0; guests += s.guests;
    if (adaptive) progress = recordNight(progress, s.score, s.ending, s.correct, s.guests);
  }
  return { nights, endings, meanScore: score / nights, meanCandles: candles / nights, meanAccuracy: acc / nights, meanGuests: guests / nights };
}

/** For each scenario: the fewest questions needed to hold evidence for the correct decision (0 = visible in the missive). */
export function questionsToEvidence(sc: Scenario): { free: number; byQuestions: number[] } {
  const isEv = (id: string) => { const c = sc.clues.find((x) => x.id === id)!; return sc.truth === 'impostor' ? !!c.tell : !!c.reassuring; };
  const free = new Set([sc.message.from, sc.message.subject, ...sc.message.body].map((s) => s?.clue).filter((x): x is string => !!x && isEv(x)));
  const revealable = INTENT_IDS.map((i) => sc.responses[i].reveals).filter((x): x is string => !!x && isEv(x));
  const out: number[] = []; const have = new Set(free);
  for (const id of revealable) { have.add(id); out.push(have.size); }
  return { free: free.size, byQuestions: out };
}
