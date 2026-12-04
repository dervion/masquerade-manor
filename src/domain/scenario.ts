// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import { INTENT_IDS, type IntentId } from './intents';
import { isTellId, type TellId, type Theme } from './tells';

export type Channel = 'email' | 'sms' | 'dm' | 'call' | 'letter';
export type MaskStyle = 'colombina' | 'plague' | 'gilded' | 'porcelain' | 'mirror';
export type Mood = 'calm' | 'evasive' | 'pressing' | 'angry' | 'warm';
export type ClueKind = 'sender' | 'link' | 'body' | 'tone' | 'channel';

export interface Segment { t: string; clue?: string }
export interface Clue { id: string; kind: ClueKind; label: string; note: string; tell?: TellId; reassuring?: boolean; ambiguous?: boolean }
export interface Response { lines: string[]; mood: Mood; reveals?: string }

export interface Scenario {
  id: string;
  theme: Theme;
  truth: 'impostor' | 'genuine';
  channel: Channel;
  difficulty: 1 | 2 | 3;
  guest: { voice: VoiceId; name: string; title: string; maskStyle: MaskStyle; primary: string; accent: string; arrival: string };
  message: { from: Segment; subject?: Segment; body: Segment[] };
  clues: Clue[];
  tells: TellId[];
  responses: Record<IntentId, Response>;
  lesson: { title: string; text: string };
  closing: string;
}

import voices from '../content/voices.json';
export type VoiceId = keyof typeof voices;
export const VOICE_IDS = Object.keys(voices) as VoiceId[];

const CHANNELS: Channel[] = ['email', 'sms', 'dm', 'call', 'letter'];
const MASKS: MaskStyle[] = ['colombina', 'plague', 'gilded', 'porcelain', 'mirror'];
const MOODS: Mood[] = ['calm', 'evasive', 'pressing', 'angry', 'warm'];
const THEMES: Theme[] = ['urgency', 'authority', 'reward', 'familiarity', 'spoof', 'honest'];
const CLUE_KINDS: ClueKind[] = ['sender', 'link', 'body', 'tone', 'channel'];

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

/** Returns a list of problems; empty means valid. */
export function validateScenario(raw: unknown): string[] {
  const errs: string[] = [];
  if (!isObj(raw)) return ['scenario is not an object'];
  const id = isStr(raw.id) ? raw.id : '(missing id)';
  const e = (m: string) => errs.push(`${id}: ${m}`);

  if (!isStr(raw.id)) e('id missing');
  if (!THEMES.includes(raw.theme as Theme)) e('invalid theme');
  if (raw.truth !== 'impostor' && raw.truth !== 'genuine') e('truth must be impostor or genuine');
  if (!CHANNELS.includes(raw.channel as Channel)) e('invalid channel');
  if (raw.difficulty !== 1 && raw.difficulty !== 2 && raw.difficulty !== 3) e('difficulty must be 1, 2 or 3');
  if (raw.truth === 'genuine' && raw.theme !== 'honest') e('genuine scenarios must use theme honest');
  if (raw.truth === 'impostor' && raw.theme === 'honest') e('impostor scenarios cannot use theme honest');

  const g = raw.guest;
  if (!isObj(g)) e('guest missing');
  else {
    for (const k of ['name', 'title', 'primary', 'accent', 'arrival'] as const) if (!isStr(g[k])) e(`guest.${k} missing`);
    if (!MASKS.includes(g.maskStyle as MaskStyle)) e('invalid guest.maskStyle');
    if (!VOICE_IDS.includes(g.voice as VoiceId) || g.voice === 'narrator' || g.voice === 'menace') e('invalid guest.voice');
    for (const k of ['primary', 'accent'] as const) if (typeof g[k] === 'string' && !/^#[0-9a-fA-F]{6}$/.test(g[k] as string)) e(`guest.${k} must be a #rrggbb colour`);
  }

  const clueIds = new Set<string>();
  const clues = Array.isArray(raw.clues) ? raw.clues : [];
  if (!Array.isArray(raw.clues) || clues.length < 2) e('needs at least 2 clues');
  const clueTells = new Set<string>();
  for (const c of clues) {
    if (!isObj(c) || !isStr(c.id) || !isStr(c.label) || !isStr(c.note) || !CLUE_KINDS.includes(c.kind as ClueKind)) { e('malformed clue'); continue; }
    if (clueIds.has(c.id)) e(`duplicate clue id ${c.id}`);
    clueIds.add(c.id);
    if (c.tell !== undefined) { if (!isTellId(c.tell)) e(`clue ${c.id} has unknown tell ${String(c.tell)}`); else clueTells.add(c.tell); }
    if (raw.truth === 'genuine' && c.tell !== undefined) e(`genuine clue ${c.id} must not carry a tell`);
    if (raw.truth === 'impostor' && (c.reassuring || c.ambiguous)) e(`impostor clue ${c.id} cannot be reassuring or ambiguous`);
  }

  const tells = Array.isArray(raw.tells) ? raw.tells : [];
  if (raw.truth === 'impostor' && tells.length < 2) e('impostors need at least 2 tells');
  if (raw.truth === 'genuine' && tells.length !== 0) e('genuine scenarios must have no tells');
  for (const t of tells) {
    if (!isTellId(t)) e(`unknown tell ${String(t)}`);
    else if (!clueTells.has(t)) e(`tell ${t} has no clue backing it`);
  }

  const m = raw.message;
  const referenced = new Set<string>();
  if (!isObj(m)) e('message missing');
  else {
    const segs: unknown[] = [m.from, ...(m.subject ? [m.subject] : []), ...(Array.isArray(m.body) ? m.body : [])];
    if (!Array.isArray(m.body) || m.body.length === 0) e('message.body missing');
    for (const s of segs) {
      if (!isObj(s) || typeof s.t !== 'string') { e('malformed message segment'); continue; }
      if (s.clue !== undefined) { if (typeof s.clue !== 'string' || !clueIds.has(s.clue)) e(`segment references unknown clue ${String(s.clue)}`); else referenced.add(s.clue); }
    }
  }

  const r = raw.responses;
  if (!isObj(r)) e('responses missing');
  else {
    for (const intent of INTENT_IDS) {
      const resp = r[intent];
      if (!isObj(resp)) { e(`missing response for ${intent}`); continue; }
      if (!Array.isArray(resp.lines) || resp.lines.length < 1 || resp.lines.length > 3 || !resp.lines.every(isStr)) e(`${intent} needs 1-3 lines`);
      if (!MOODS.includes(resp.mood as Mood)) e(`${intent} invalid mood`);
      if (resp.reveals !== undefined) { if (typeof resp.reveals !== 'string' || !clueIds.has(resp.reveals)) e(`${intent} reveals unknown clue`); else referenced.add(resp.reveals); }
    }
  }
  for (const id2 of clueIds) if (!referenced.has(id2)) e(`clue ${id2} cannot be discovered (not in message or any response)`);

  const l = raw.lesson;
  if (!isObj(l) || !isStr(l.title) || !isStr(l.text)) e('lesson missing');
  if (!isStr(raw.closing)) e('closing missing');
  return errs;
}

export function loadScenarios(raw: unknown[]): Scenario[] {
  const errs = raw.flatMap(validateScenario);
  const ids = raw.map((r) => (isObj(r) ? r.id : undefined));
  if (new Set(ids).size !== ids.length) errs.push('duplicate scenario ids');
  if (errs.length) throw new Error('Invalid scenario content:\n' + errs.join('\n'));
  return raw as Scenario[];
}
