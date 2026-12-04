// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import { memoryFromHistory, selectGuests } from './adaptive';
import type { Memory } from './memory';
import { makeRng } from './rng';
import type { Ending } from './endings';
import type { IntentId } from './intents';
import { INTENT_INFO } from './intents';
import type { TellStats } from './progress';
import type { Clue, Mood, Scenario } from './scenario';
import { isTellId } from './tells';
import type { TellId } from './tells';

export type Decision = 'admit' | 'bar' | 'unmask';
export const START_CANDLES = 5;
/** Patience: how many questions a guest tolerates. Harder guests give less room. Never time-based. */
export const QUESTION_LIMIT: Record<1 | 2 | 3, number> = { 1: 10, 2: 8, 3: 7 };
export const MAX_QUESTIONS = QUESTION_LIMIT[2];

export type ActId = 'dusk' | 'midnight' | 'witching' | 'lastknock';
export const ACTS: Record<ActId, { name: string; intro: string }> = {
  dusk: { name: 'Dusk', intro: 'Dusk. The candles are lit and the first guests arrive, still polite.' },
  midnight: { name: 'Midnight', intro: 'Midnight. The clock strikes twelve and the knocking grows bolder.' },
  witching: { name: 'The Witching Hour', intro: 'The witching hour. The masks fit tighter now, and the lies are better made.' },
  lastknock: { name: 'The Last Knock', intro: 'The last knock. Something has waited all night for this door.' },
};

export function actFor(index: number, total: number): ActId {
  if (total > 1 && index === total - 1) return 'lastknock';
  const p = total > 1 ? index / (total - 1) : 0;
  return p < 0.3 ? 'dusk' : p < 0.7 ? 'midnight' : 'witching';
}

export interface Line { speaker: 'guest' | 'player' | 'narrator'; text: string; mood?: Mood }

export interface Outcome {
  decision: Decision;
  correct: boolean;
  scoreDelta: number;
  candleDelta: number;
  /** Tells (or false_alarm) the player failed to catch. */
  missedTells: TellId[];
  /** Tells for which the player found a clue before deciding. */
  foundTells: TellId[];
  /** Everything the reveal teaches (all tells of an impostor). */
  revealedTells: TellId[];
  headline: string;
  consequence: string;
  note?: string;
}

export interface AskResult { lines: Line[]; revealed?: Clue; wearied: boolean }

export interface GuestState {
  scenario: Scenario;
  found: string[];
  asked: Partial<Record<IntentId, number>>;
  /** Intents whose answers revealed a clue, in order (for the Grimoire's technique record). */
  revealedBy: IntentId[];
  questions: number;
  limit: number;
  /** Why the Manor sent this guest, when shaped by the player's history. Shown only after the decision. */
  memory: Memory | null;
  transcript: Line[];
  outcome?: Outcome;
}

export interface NightOptions {
  scenarios: readonly Scenario[];
  length: number;
  seed: number;
  stats?: TellStats;
  recentIds?: readonly string[];
}

/** Most guests the Manor may swap in during one night to answer the player's mistakes. */
export const MAX_SWAPS = 2;

/** A later guest tonight linked to an earlier mistake. */
export interface Echo { slot: number; tell: TellId; fromIndex: number; swapped: boolean }

export class Night {
  readonly guests: Scenario[];
  /** Links from later guests to earlier mistakes tonight, in the order they were made. */
  readonly echoes: Echo[] = [];
  private readonly pool: readonly Scenario[];
  private readonly seed: number;
  private readonly recent: readonly string[];
  index = 0;
  score = 0;
  candles = START_CANDLES;
  readonly history: GuestState[] = [];
  private state: GuestState;
  private stats: TellStats;

  constructor(opts: NightOptions) {
    this.stats = opts.stats ?? {};
    this.pool = opts.scenarios;
    this.seed = opts.seed >>> 0;
    this.recent = opts.recentIds ?? [];
    this.guests = selectGuests(opts.scenarios, opts.length, opts.seed, this.stats, opts.recentIds);
    if (this.guests.length === 0) throw new Error('A night needs at least one scenario');
    this.state = this.freshState(this.guests[0]);
  }

  get total(): number { return this.guests.length; }
  get act(): { id: ActId; name: string } { const id = actFor(this.index, this.total); return { id, name: ACTS[id].name }; }
  /** 0 at the first knock, 1 at the last. Drives visual tension. */
  get tension(): number { return this.total > 1 ? this.index / (this.total - 1) : 0; }
  get questionsLeft(): number { return Math.max(0, this.state.limit - this.state.questions); }
  get current(): GuestState { return this.state; }
  get over(): boolean { return this.candles <= 0 || (this.index >= this.total - 1 && this.state.outcome !== undefined); }
  get decided(): boolean { return this.state.outcome !== undefined; }

  private freshState(s: Scenario): GuestState {
    const idx = this.guests.indexOf(s);
    const act = actFor(idx, this.guests.length);
    const newAct = idx === 0 || actFor(idx - 1, this.guests.length) !== act;
    const transcript: Line[] = [];
    if (newAct) transcript.push({ speaker: 'narrator', text: ACTS[act].intro });
    transcript.push({ speaker: 'guest', text: s.guest.arrival, mood: 'calm' });
    return { scenario: s, found: [], asked: {}, revealedBy: [], questions: 0, limit: QUESTION_LIMIT[s.difficulty], memory: this.memoryFor(idx, s), transcript };
  }

  /** Inspect a clue in the message. Idempotent. Returns the clue the first time only. */
  inspect(clueId: string): Clue | undefined {
    if (this.decided) return undefined;
    const clue = this.state.scenario.clues.find((c) => c.id === clueId);
    if (!clue || this.state.found.includes(clueId)) return undefined;
    this.state.found.push(clueId);
    return clue;
  }

  /** Ask the guest. Deterministic: depends only on the intent and how often it was asked. */
  ask(intent: IntentId, playerText?: string): AskResult {
    const st = this.state;
    const lines: Line[] = [];
    if (this.decided) return { lines, wearied: false };
    lines.push({ speaker: 'player', text: playerText?.trim() || INTENT_INFO[intent].label });
    if (st.questions >= st.limit) {
      lines.push({ speaker: 'narrator', text: 'The guest grows weary and falls silent. The night will not wait: decide.' });
      st.transcript.push(...lines);
      return { lines, wearied: true };
    }
    st.questions += 1;
    const resp = st.scenario.responses[intent];
    const n = st.asked[intent] ?? 0;
    st.asked[intent] = n + 1;
    lines.push({ speaker: 'guest', text: resp.lines[Math.min(n, resp.lines.length - 1)], mood: resp.mood });
    let revealed: Clue | undefined;
    if (resp.reveals && !st.found.includes(resp.reveals)) {
      revealed = st.scenario.clues.find((c) => c.id === resp.reveals);
      if (revealed) { st.found.push(revealed.id); st.revealedBy.push(intent); }
    }
    st.transcript.push(...lines);
    return { lines, revealed, wearied: false };
  }

  evidenceTells(): TellId[] {
    const sc = this.state.scenario;
    const out: TellId[] = [];
    for (const id of this.state.found) {
      const c = sc.clues.find((x) => x.id === id);
      if (c?.tell && !out.includes(c.tell)) out.push(c.tell);
    }
    return out;
  }

  decide(decision: Decision): Outcome {
    if (this.state.outcome) return this.state.outcome;
    const sc = this.state.scenario;
    const found = this.evidenceTells();
    const evidenceCount = this.state.found.filter((id) => sc.clues.find((c) => c.id === id)?.tell).length;
    const verified = (this.state.asked.verify_identity ?? 0) + (this.state.asked.callback_official ?? 0) > 0;
    let o: Outcome;

    if (sc.truth === 'impostor') {
      if (decision === 'admit') {
        o = { decision, correct: false, scoreDelta: 0, candleDelta: -2, missedTells: [...sc.tells], foundTells: found, revealedTells: [...sc.tells],
          headline: 'A ghost slips inside', consequence: `${sc.guest.name} was never what they claimed. Two candles gutter as something cold walks the halls.` };
      } else if (decision === 'unmask' && evidenceCount > 0) {
        o = { decision, correct: true, scoreDelta: 120 + 10 * evidenceCount, candleDelta: 0, missedTells: [], foundTells: found, revealedTells: [...sc.tells],
          headline: 'Unmasked!', consequence: 'You named the lie and pointed at the proof. The mask cracks and the Manor cheers.' };
      } else {
        o = { decision, correct: true, scoreDelta: 60 + 10 * evidenceCount, candleDelta: 0, missedTells: [], foundTells: found, revealedTells: [...sc.tells],
          headline: 'Barred at the door', consequence: 'The ghoul is turned away. You were right to refuse.',
          note: decision === 'unmask' ? 'You accused without evidence, so this counts as a bluff. Find a clue before you unmask.' : evidenceCount === 0 ? 'You barred on instinct. Next time, find the proof.' : undefined };
      }
    } else if (decision === 'admit') {
      o = { decision, correct: true, scoreDelta: 100 + (verified ? 20 : 0), candleDelta: 0, missedTells: [], foundTells: [], revealedTells: [],
        headline: 'A welcome guest', consequence: 'They were exactly who they said. The candles burn brighter.',
        note: verified ? 'Bonus: you checked first, and honest guests welcome that.' : undefined };
    } else {
      o = { decision, correct: false, scoreDelta: 0, candleDelta: -1, missedTells: ['false_alarm'], foundTells: [], revealedTells: ['false_alarm'],
        headline: decision === 'bar' ? 'You turned away a friend' : 'You insulted an honest guest',
        consequence: `${sc.guest.name} was genuine. Their disappointment dims a candle.` };
    }

    this.state.outcome = o;
    this.score += o.scoreDelta;
    this.candles = Math.max(0, this.candles + o.candleDelta);
    this.history.push(this.state);
    this.answer(o);
    return o;
  }

  get swaps(): number { return this.echoes.filter((e) => e.swapped).length; }

  private memoryFor(idx: number, s: Scenario): Memory | null {
    const e = this.echoes.find((x) => x.slot === idx);
    if (e) {
      const from = this.guests[e.fromIndex];
      return { source: 'tonight', tell: e.tell, fromName: from.guest.name, fromChannel: from.channel, channel: s.channel, sent: e.swapped };
    }
    return memoryFromHistory(s, this.stats);
  }

  /**
   * The Manor answers a mistake tonight: a later guest who carries the same tell, preferably by another channel.
   * Never touches the current or earlier guests, never replaces an honest guest, keeps the night's length and
   * honest count, and swaps at most MAX_SWAPS guests per night. Deterministic for a seed and decision sequence.
   */
  private answer(o: Outcome): void {
    if (o.missedTells.length === 0) return;
    const cur = this.state.scenario;
    const linked = new Set(this.echoes.map((e) => e.slot));
    const open: number[] = [];
    for (let i = this.index + 1; i < this.guests.length; i++) if (!linked.has(i)) open.push(i);
    if (open.length === 0) return;
    // Prefer a little distance, so the answer does not knock immediately after the mistake.
    const order = (slots: number[]) => [...slots.filter((i) => i >= this.index + 2), ...slots.filter((i) => i < this.index + 2)];

    if (cur.truth === 'genuine') {
      const slot = order(open).find((i) => this.guests[i].truth === 'genuine');
      if (slot !== undefined) this.echoes.push({ slot, tell: 'false_alarm', fromIndex: this.index, swapped: false });
      return;
    }

    const answered = new Set(this.echoes.map((e) => e.tell));
    const used = new Set(this.guests.map((g) => g.id));
    const rng = makeRng((this.seed ^ Math.imul(this.index + 1, 0x9e3779b1)) >>> 0);
    const tells = cur.tells.filter((t) => isTellId(t) && !answered.has(t));
    const impostorSlots = order(open).filter((i) => this.guests[i].truth === 'impostor');
    const carriers = (tell: TellId) => impostorSlots.filter((i) => this.guests[i].tells.includes(tell));
    const link = (slot: number, tell: TellId) => { this.echoes.push({ slot, tell, fromIndex: this.index, swapped: false }); };
    const swap = (tell: TellId, otherChannel: boolean): boolean => {
      if (this.swaps >= MAX_SWAPS || impostorSlots.length === 0) return false;
      const cands = this.pool.filter((g) => g.truth === 'impostor' && !used.has(g.id) && g.tells.includes(tell) && (!otherChannel || g.channel !== cur.channel));
      if (!cands.length) return false;
      const pick = cands.map((g) => ({ g, k: (g.channel !== cur.channel ? 0 : 100) + (this.recent.includes(g.id) ? 10 : 0) + rng() })).sort((a, b) => a.k - b.k)[0].g;
      const slot = impostorSlots.reduce((best, i) => (Math.abs(this.guests[i].difficulty - pick.difficulty) < Math.abs(this.guests[best].difficulty - pick.difficulty) ? i : best), impostorSlots[0]);
      this.guests[slot] = pick;
      this.echoes.push({ slot, tell, fromIndex: this.index, swapped: true });
      return true;
    };
    // Preference, so the trick returns in a new costume whenever the pool allows (learning transfer):
    // 1. a guest already due tonight, by another channel (nobody is swapped);
    for (const t of tells) { const s = carriers(t).find((i) => this.guests[i].channel !== cur.channel); if (s !== undefined) return link(s, t); }
    // 2. swap in an unused guest who carries it by another channel (within the cap);
    for (const t of tells) if (swap(t, true)) return;
    // 3. a guest already due tonight by the same channel;
    for (const t of tells) { const s = carriers(t)[0]; if (s !== undefined) return link(s, t); }
    // 4. swap in an unused guest by the same channel.
    for (const t of tells) if (swap(t, false)) return;
  }

  /** Advance to the next guest. Returns false when the night is over. */
  next(): boolean {
    if (!this.decided || this.over) return false;
    this.index += 1;
    this.state = this.freshState(this.guests[this.index]);
    return true;
  }

  /** Narrative ending only. Not an assessment of real-world skill. */
  ending(): Ending {
    if (this.candles <= 0) return 'fallen';
    const guests = this.history.length;
    const correct = this.history.filter((h) => h.outcome?.correct).length;
    return this.candles >= 4 && guests > 0 && correct / guests >= 0.8 ? 'guardian' : 'survivor';
  }

  summary(): { score: number; candles: number; guests: number; correct: number; rank: string; fell: boolean; ending: Ending } {
    const correct = this.history.filter((h) => h.outcome?.correct).length;
    const guests = this.history.length;
    const ratio = guests ? correct / guests : 0;
    const rank = this.candles <= 0 ? 'Doorkeeper of the Dark' : ratio === 1 ? 'Master of the Threshold' : ratio >= 0.7 ? 'Keeper of the Gate' : ratio >= 0.4 ? 'Wary Apprentice' : 'Easily Fooled Footman';
    return { score: this.score, candles: this.candles, guests, correct, rank, fell: this.candles <= 0, ending: this.ending() };
  }
}
