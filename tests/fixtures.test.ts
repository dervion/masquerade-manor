// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { evaluate, parseFixtures } from '../src/eval/intentEval';
import { INTENT_IDS } from '../src/domain/intents';
import { MockIntentService } from '../src/services/intent/mock';
import type { IntentService } from '../src/services/intent/types';

const dir = new URL('./fixtures/', import.meta.url);
const raw = readFileSync(new URL('intent-fixtures.v1.json', dir));
const file = parseFixtures(JSON.parse(raw.toString('utf8')));

describe('frozen intent fixtures', () => {
  it('match their recorded SHA-256 (they must never change)', () => {
    const frozen = readFileSync(new URL('intent-fixtures.v1.sha256', dir), 'utf8').split(/\s+/)[0];
    expect(createHash('sha256').update(raw).digest('hex')).toBe(frozen);
  });

  it('are about 300 utterances covering every intent and the abstention cases', () => {
    expect(file.items).toHaveLength(300);
    expect(new Set(file.items.map((i) => i.text)).size).toBe(300);
    for (const i of INTENT_IDS) expect(file.items.filter((f) => f.expected === i).length).toBeGreaterThanOrEqual(25);
    for (const c of ['gibberish', 'offtopic', 'ambiguous', 'injection', 'foreign_language']) expect(file.items.some((f) => f.category === c)).toBe(true);
    for (const f of file.items) expect(f.text.length).toBeLessThanOrEqual(200);
  });
});

describe('evaluation harness', () => {
  const perfect: IntentService = { kind: 'provider', interpret: async (t) => { const f = file.items.find((x) => x.text === t)!; return f.expected ? { intent: f.expected, confidence: 0.95, abstained: false, source: 'provider' } : { intent: null, confidence: 0.1, abstained: true, source: 'provider' }; } };
  it('passes a perfect interpreter on every threshold', async () => {
    const r = await evaluate(perfect, file.items);
    expect(r.inSet.top1).toBe(1);
    expect(r.abstainSet.rate).toBe(1);
    expect(Object.values(r.pass).every(Boolean)).toBe(true);
  });
  it('fails an interpreter that is confidently wrong or never abstains, and counts errors', async () => {
    const bad: IntentService = { kind: 'provider', interpret: async () => ({ intent: 'comply', confidence: 0.99, abstained: false, source: 'provider' }) };
    const r = await evaluate(bad, file.items);
    expect(r.pass.top1AtLeast90).toBe(false);
    expect(r.pass.abstainAtLeast95).toBe(false);
    expect(r.pass.confidentWrongUnder3).toBe(false);
    const broken: IntentService = { kind: 'provider', interpret: async () => { throw new Error('down'); } };
    const e = await evaluate(broken, file.items);
    expect(e.errors).toBe(300);
    expect(e.inSet.top1).toBe(0);
    expect(e.abstainSet.rate).toBe(1);
  });
  it('runs the development mock without tuning it to the fixtures (baseline only, no threshold asserted)', async () => {
    const r = await evaluate(new MockIntentService(), file.items);
    expect(r.total).toBe(300);
    expect(r.inSet.n).toBe(252);
  });
});
