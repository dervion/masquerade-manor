// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import type { Ending } from './endings';
import type { IntentId } from './intents';
import { INTENT_INFO, isIntentId } from './intents';
import type { Decision, GuestState, Outcome } from './night';
import type { Scenario } from './scenario';
import { THEME_NAMES, TELLS, isTellId, type TellId, type Theme } from './tells';
import { GENUINE_SHARE, scenarioWeight } from './adaptive';

export interface TellStat {
  seen: number;
  missed: number;
  /** Meetings where the player found the evidence (for false_alarm: a reassuring clue, then a correct verdict). Optional for old saves. */
  found?: number;
  /** Result of the latest meeting. */
  last?: 'found' | 'missed' | 'unproven';
}
export type TellStats = Partial<Record<TellId, TellStat>>;

export interface Encounter {
  night: number;
  scenarioId: string;
  name: string;
  truth: 'impostor' | 'genuine';
  decision: Decision;
  correct: boolean;
  foundClues: string[];
  missedClues: string[];
  /** Why the Manor's memory sent this guest, when it did (shown in the Grimoire). */
  memory?: string;
}
export interface NightRecord { night: number; score: number; ending: Ending; correct: number; guests: number }

/** Everything the Grimoire shows is derived from these in-game records and stored only in this browser. */
export interface Progress {
  version: 1;
  nights: number;
  bestScore: number;
  tellStats: TellStats;
  learned: TellId[];
  recentIds: string[];
  encounters: Encounter[];
  techniques: Partial<Record<IntentId, { asked: number; revealed: number }>>;
  nightLog: NightRecord[];
  endings: Record<Ending, number>;
}

export const emptyProgress = (): Progress => ({
  version: 1, nights: 0, bestScore: 0, tellStats: {}, learned: [], recentIds: [],
  encounters: [], techniques: {}, nightLog: [], endings: { guardian: 0, survivor: 0, fallen: 0 },
});

const MAX_ENCOUNTERS = 80;
const MAX_NIGHTS = 40;

export function recordGuest(p: Progress, scenario: Scenario, outcome: Outcome, state?: GuestState, memory?: string): Progress {
  const stats: TellStats = { ...p.tellStats };
  const touch = (tell: TellId, missed: boolean, found: boolean) => {
    const s = stats[tell] ?? { seen: 0, missed: 0 };
    stats[tell] = { seen: s.seen + 1, missed: s.missed + (missed ? 1 : 0), found: (s.found ?? 0) + (found && !missed ? 1 : 0), last: missed ? 'missed' : found ? 'found' : 'unproven' };
  };
  for (const t of scenario.tells) touch(t, outcome.missedTells.includes(t), outcome.foundTells.includes(t));
  if (scenario.truth === 'genuine') {
    const reassured = (state?.found ?? []).some((id) => scenario.clues.find((c) => c.id === id)?.reassuring);
    touch('false_alarm', outcome.missedTells.includes('false_alarm'), outcome.correct && reassured);
  }
  const learned = new Set(p.learned);
  for (const t of outcome.revealedTells) learned.add(t);
  const recent = [...p.recentIds.filter((x) => x !== scenario.id), scenario.id].slice(-12);

  const found = state?.found ?? [];
  const relevant = scenario.clues.filter((c) => (scenario.truth === 'impostor' ? !!c.tell : !!c.reassuring));
  const techniques = { ...p.techniques };
  if (state) {
    for (const [intent, n] of Object.entries(state.asked) as [IntentId, number][]) {
      if (!isIntentId(intent)) continue;
      const t = techniques[intent] ?? { asked: 0, revealed: 0 };
      techniques[intent] = { asked: t.asked + n, revealed: t.revealed + state.revealedBy.filter((x) => x === intent).length };
    }
  }
  const encounter: Encounter = {
    night: p.nights + 1, scenarioId: scenario.id, name: scenario.guest.name, truth: scenario.truth,
    decision: outcome.decision, correct: outcome.correct,
    foundClues: relevant.filter((c) => found.includes(c.id)).map((c) => c.label),
    missedClues: relevant.filter((c) => !found.includes(c.id)).map((c) => c.label),
    ...(memory ? { memory } : {}),
  };
  return { ...p, tellStats: stats, learned: [...learned], recentIds: recent, techniques, encounters: [...p.encounters, encounter].slice(-MAX_ENCOUNTERS) };
}

export function recordNight(p: Progress, score: number, ending: Ending = 'survivor', correct = 0, guests = 0): Progress {
  const endings = { ...p.endings, [ending]: (p.endings[ending] ?? 0) + 1 };
  return { ...p, nights: p.nights + 1, bestScore: Math.max(p.bestScore, score), endings, nightLog: [...p.nightLog, { night: p.nights + 1, score, ending, correct, guests }].slice(-MAX_NIGHTS) };
}

export interface Insight { tell: TellId; missRate: number; theme: Theme | 'general'; message: string }

/** The tell the player misses most (at least one miss), or null. Based only on in-game choices. */
export function weakness(p: Progress): Insight | null {
  let best: { tell: TellId; rate: number } | null = null;
  for (const [tell, s] of Object.entries(p.tellStats) as [TellId, TellStat][]) {
    if (!isTellId(tell) || s.missed < 1) continue;
    const rate = s.missed / (s.seen + 1);
    if (!best || rate > best.rate) best = { tell: tell, rate };
  }
  if (!best) return null;
  const info = TELLS[best.tell];
  const theme = info.theme;
  const who = theme === 'general' ? 'the Manor' : THEME_NAMES[theme];
  return { tell: best.tell, missRate: best.rate, theme, message: `You keep letting ${best.tell === 'false_alarm' ? 'honest guests suffer for your suspicion' : `"${info.name.toLowerCase()}" slip past you`}. Expect more guests wearing ${who}.` };
}

/** Plain-language explanation of exactly how the next night is shaped. */
export function explainAdaptation(p: Progress, scenarios: readonly Scenario[] = []): string[] {
  const lines = [
    `Each night is about ${Math.round(GENUINE_SHARE * 100)}% honest guests, always. You cannot win by turning everyone away.`,
    'Guests grow harder as the night goes on, and the last knock is always the hardest.',
    'Guests you met in your last twelve visits are less likely to return soon.',
  ];
  const ranked = (Object.entries(p.tellStats) as [TellId, TellStat][])
    .filter(([t, s]) => isTellId(t) && s.missed >= 1)
    .map(([t, s]) => ({ t, s, rate: s.missed / (s.seen + 1) }))
    .sort((a, b) => b.rate - a.rate)
    .slice(0, 3);
  if (ranked.length === 0) lines.push('You have not missed any tells yet, so the Manor is choosing guests evenly.');
  for (const r of ranked) {
    const guests = scenarios.filter((s) => s.tells.includes(r.t) || (r.t === 'false_alarm' && s.truth === 'genuine'));
    const boost = (1 + 4 * r.rate).toFixed(1);
    lines.push(`"${TELLS[r.t].name}": missed ${r.s.missed} of ${r.s.seen} meetings. Guests who carry it are about ${boost}x as likely to knock${guests.length ? ` (${guests.length} such guests in the Manor)` : ''}.`);
  }
  lines.push('The Manor only counts what you did in this game. It says nothing about you outside it.');
  return lines;
}

/** For tests and the Grimoire: relative weight of a guest given the current record. */
export function weightOf(p: Progress, s: Scenario): number { return scenarioWeight(s, p.tellStats, p.recentIds); }

/** Best techniques: the questions that most often uncovered a clue. */
export function techniqueRanking(p: Progress): { intent: IntentId; label: string; asked: number; revealed: number }[] {
  return (Object.entries(p.techniques) as [IntentId, { asked: number; revealed: number }][])
    .filter(([i, t]) => isIntentId(i) && t.asked > 0)
    .map(([intent, t]) => ({ intent, label: INTENT_INFO[intent].label, asked: t.asked, revealed: t.revealed }))
    .sort((a, b) => b.revealed / b.asked - a.revealed / a.asked || b.asked - a.asked);
}

export interface Storage { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }
const KEY = 'masquerade-manor:v1';

export function loadProgress(store: Storage | undefined): Progress {
  try {
    const raw = store?.getItem(KEY);
    if (!raw) return emptyProgress();
    const p = JSON.parse(raw) as Partial<Progress>;
    if (p?.version !== 1 || typeof p.nights !== 'number') return emptyProgress();
    const base = emptyProgress();
    return { ...base, ...p, learned: (p.learned ?? []).filter(isTellId), endings: { ...base.endings, ...(p.endings ?? {}) },
      encounters: Array.isArray(p.encounters) ? p.encounters : [], nightLog: Array.isArray(p.nightLog) ? p.nightLog : [], techniques: p.techniques ?? {} } as Progress;
  } catch {
    return emptyProgress();
  }
}

export function saveProgress(store: Storage | undefined, p: Progress): void {
  try { store?.setItem(KEY, JSON.stringify(p)); } catch { /* storage unavailable: progress stays in memory */ }
}

export function resetProgress(store: Storage | undefined): Progress {
  try { store?.removeItem(KEY); } catch { /* ignore */ }
  return emptyProgress();
}
