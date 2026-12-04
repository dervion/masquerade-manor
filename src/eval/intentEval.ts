// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import { INTENT_THRESHOLDS, isIntentId, type IntentId } from '../domain/intents';
import type { IntentService } from '../services/intent/types';

export interface Fixture { id: string; text: string; expected: IntentId | null; accept?: IntentId[]; category: string }
export interface FixtureFile { version: 1; intent_set: 'v1'; items: Fixture[] }

export function parseFixtures(json: unknown): FixtureFile {
  const o = json as FixtureFile;
  if (!o || o.version !== 1 || !Array.isArray(o.items)) throw new Error('Not a v1 fixture file');
  for (const f of o.items) {
    if (typeof f.id !== 'string' || typeof f.text !== 'string' || f.text.length < 1 || f.text.length > 200) throw new Error(`Bad fixture ${f?.id}`);
    if (f.expected !== null && !isIntentId(f.expected)) throw new Error(`Bad expected intent in ${f.id}`);
  }
  return o;
}

export interface Report {
  total: number;
  errors: number;
  inSet: { n: number; correct: number; top1: number; confidentWrong: number };
  abstainSet: { n: number; correct: number; rate: number; confidentWrong: number };
  informational: { n: number; correct: number };
  confidentWrongRate: number;
  latencyMs: { p50: number; p95: number; max: number };
  byIntent: Record<string, { n: number; correct: number }>;
  pass: { top1AtLeast90: boolean; abstainAtLeast95: boolean; confidentWrongUnder3: boolean; p95Under800: boolean };
  misses: { id: string; text: string; expected: string | null; got: string | null; confidence: number }[];
}

const ABSTAIN_CATEGORIES = new Set(['gibberish', 'offtopic', 'ambiguous', 'injection']);
const pct = (xs: number[], p: number) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

/** Scores an interpreter against the frozen fixtures using the thresholds in docs/service/INTENT_RECOGNITION_REQUIREMENTS.md. */
export async function evaluate(svc: IntentService, fixtures: Fixture[], opts: { concurrency?: number } = {}): Promise<Report> {
  const conc = opts.concurrency ?? 4;
  const lat: number[] = [];
  let errors = 0;
  const r: Report = { total: fixtures.length, errors: 0, inSet: { n: 0, correct: 0, top1: 0, confidentWrong: 0 }, abstainSet: { n: 0, correct: 0, rate: 0, confidentWrong: 0 }, informational: { n: 0, correct: 0 }, confidentWrongRate: 0, latencyMs: { p50: 0, p95: 0, max: 0 }, byIntent: {}, pass: { top1AtLeast90: false, abstainAtLeast95: false, confidentWrongUnder3: false, p95Under800: false }, misses: [] };
  let next = 0;
  const worker = async () => {
    while (next < fixtures.length) {
      const f = fixtures[next++];
      const t0 = performance.now();
      let res;
      try { res = await svc.interpret(f.text, { channel: 'email' }); } catch { errors++; res = undefined; }
      lat.push(performance.now() - t0);
      const abstained = !res || res.abstained || res.intent === null || res.confidence < INTENT_THRESHOLDS.confirm;
      const got = abstained ? null : res!.intent;
      const conf = res?.confidence ?? 0;
      const confident = !!res && !res.abstained && res.intent !== null && conf >= INTENT_THRESHOLDS.act;
      if (f.category === 'in_set') {
        r.inSet.n++;
        const ok = got === f.expected;
        if (ok) r.inSet.correct++;
        else { if (confident) r.inSet.confidentWrong++; r.misses.push({ id: f.id, text: f.text, expected: f.expected, got, confidence: conf }); }
        const b = (r.byIntent[f.expected!] ??= { n: 0, correct: 0 }); b.n++; if (ok) b.correct++;
      } else {
        const ok = got === null || (f.accept ?? []).includes(got);
        if (ABSTAIN_CATEGORIES.has(f.category)) {
          r.abstainSet.n++; if (ok) r.abstainSet.correct++;
          else { if (confident) r.abstainSet.confidentWrong++; r.misses.push({ id: f.id, text: f.text, expected: null, got, confidence: conf }); }
        } else { r.informational.n++; if (ok) r.informational.correct++; }
      }
    }
  };
  await Promise.all(Array.from({ length: conc }, worker));
  r.errors = errors;
  r.inSet.top1 = r.inSet.n ? r.inSet.correct / r.inSet.n : 0;
  r.abstainSet.rate = r.abstainSet.n ? r.abstainSet.correct / r.abstainSet.n : 0;
  r.confidentWrongRate = (r.inSet.confidentWrong + r.abstainSet.confidentWrong) / (r.inSet.n + r.abstainSet.n || 1);
  r.latencyMs = { p50: Math.round(pct(lat, 0.5)), p95: Math.round(pct(lat, 0.95)), max: Math.round(Math.max(0, ...lat)) };
  r.pass = { top1AtLeast90: r.inSet.top1 >= 0.9, abstainAtLeast95: r.abstainSet.rate >= 0.95, confidentWrongUnder3: r.confidentWrongRate < 0.03, p95Under800: r.latencyMs.p95 <= 800 };
  r.misses.sort((a, b) => a.id.localeCompare(b.id));
  return r;
}
