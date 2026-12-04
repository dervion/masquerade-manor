// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
/**
 * The Manor's memory: why a guest was sent, what the reveal says about it, the authored "haunting" lines,
 * and the status of each Grimoire page. Pure functions over recorded play; nothing here judges the player
 * outside the game.
 */
import type { Outcome } from './night';
import type { Progress, TellStat } from './progress';
import type { Channel, Scenario } from './scenario';
import { TELLS, type TellId } from './tells';

export interface Memory {
  /** 'tonight': answering a mistake made earlier this night. 'before': shaped by earlier nights. */
  source: 'tonight' | 'before';
  tell: TellId;
  /** The earlier guest tonight whose tell (or honest face) slipped past the player. */
  fromName?: string;
  fromChannel?: Channel;
  channel: Channel;
  /** True when the Manor swapped this guest in to answer the mistake; false when they were already due tonight. */
  sent?: boolean;
}

export const CHANNEL_NAMES: Record<Channel, string> = {
  email: 'Raven post (email)',
  sms: 'Whisper (text message)',
  dm: 'Spirit board (direct message)',
  call: 'Phantom voice (phone call)',
  letter: 'Sealed letter',
};
/** Short forms used inside sentences. */
const CHANNEL_SHORT: Record<Channel, string> = { email: 'raven post', sms: 'whisper', dm: 'spirit board', call: 'phantom voice', letter: 'sealed letter' };

/** One sentence for the reveal: why the Manor sent this guest and how the player did this time. Shown only after the decision. */
export function memoryReveal(m: Memory, sc: Scenario, o: Outcome, foundTells: readonly TellId[]): string {
  const name = sc.guest.name;
  if (m.tell === 'false_alarm') {
    const why = m.source === 'tonight'
      ? `Earlier tonight you turned away ${m.fromName}, an honest guest. The Manor sent ${name}, another honest guest, to see whether you would listen.`
      : `You have turned honest guests away on earlier nights. The Manor sent ${name}, an honest guest, to see whether you would listen.`;
    return `${why} ${o.correct ? 'This time you let the evidence speak.' : 'Suspicion won again.'}`;
  }
  const tell = `"${TELLS[m.tell].name.toLowerCase()}"`;
  const moved = m.fromChannel && m.fromChannel !== m.channel;
  const why = m.source === 'tonight'
    ? `Earlier tonight ${m.fromName} slipped ${tell} past you${m.fromChannel ? ` by ${CHANNEL_SHORT[m.fromChannel]}` : ''}. ${m.sent ? `The Manor sent ${name} in answer, wearing the same trick` : `${name} wore the same trick`}${moved ? `, by ${CHANNEL_SHORT[m.channel]} this time` : ''}.`
    : `${tell[0].toUpperCase() + tell.slice(1)} slipped past you on an earlier night, so the Manor sent ${name}, who wears it too.`;
  const result = o.decision === 'admit' && sc.truth === 'impostor'
    ? 'It slipped past you again.'
    : foundTells.includes(m.tell) ? 'This time you found it.' : 'You turned them away, but did not find that clue.';
  return `${why} ${result}`;
}

/** Mask families, in a fixed order for tie-breaks. `honest` covers false alarms. */
const FAMILIES = ['authority', 'urgency', 'reward', 'familiarity', 'spoof', 'general', 'honest'] as const;
export type Family = typeof FAMILIES[number];

/** Authored lines. In-world and about play in this game only. */
export const HAUNTINGS: Record<Family, string> = {
  authority: 'You trust too easily those who wear the robes of authority. The Manor has noticed.',
  urgency: 'You hurry whenever a clock is made to tick. The Manor has noticed, and it keeps many clocks.',
  reward: 'Gold glitters brightest at your door. The Manor has noticed, and it has more gold to offer.',
  familiarity: 'A familiar voice opens your door too quickly. The Manor has noticed, and it is learning the voices of your friends.',
  spoof: 'You read the name and not the address. The Manor has noticed, and its mirrors are many.',
  general: 'You let your guests refuse to be checked. The Manor has noticed who will not be tested.',
  honest: 'Your suspicion has sent honest guests back into the night. The Manor has noticed, and it will send you more of them.',
};
export const HAUNT_THRESHOLD = 2;

function familyOf(t: TellId): Family { return t === 'false_alarm' ? 'honest' : TELLS[t].theme; }

/**
 * The mask family that fooled the player in the most separate meetings (at least HAUNT_THRESHOLD), with its line.
 * Counted per wrong decision, so one guest who carries two tells of a family counts once.
 */
export function haunting(p: Pick<Progress, 'encounters'>, scenarios: readonly Scenario[]): { family: Family; misses: number; line: string } | null {
  const byId = new Map(scenarios.map((s) => [s.id, s]));
  const totals = new Map<Family, number>();
  for (const e of p.encounters) {
    if (e.correct) continue;
    const sc = byId.get(e.scenarioId);
    if (!sc) continue;
    const fams = new Set<Family>(sc.truth === 'genuine' ? ['honest'] : sc.tells.map(familyOf));
    for (const f of fams) totals.set(f, (totals.get(f) ?? 0) + 1);
  }
  let best: { family: Family; misses: number } | null = null;
  for (const f of FAMILIES) {
    const m = totals.get(f) ?? 0;
    if (m >= HAUNT_THRESHOLD && (!best || m > best.misses)) best = { family: f, misses: m };
  }
  return best ? { ...best, line: HAUNTINGS[best.family] } : null;
}

export type TellStatus = 'unmet' | 'recognised' | 'practice' | 'unproven';

/** Grimoire page status from recorded play. "Recognised" needs repeated evidence, not a single lucky call. */
export function tellStatus(s: TellStat | undefined): TellStatus {
  if (!s || s.seen === 0) return 'unmet';
  if (s.last === 'missed') return 'practice';
  if ((s.found ?? 0) >= 2 && s.last === 'found') return 'recognised';
  return 'unproven';
}

export const STATUS_LABEL: Record<Exclude<TellStatus, 'unmet'>, string> = {
  recognised: 'Recognised',
  practice: 'Needs practice',
  unproven: 'Not proven yet',
};
