// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import { describe, expect, it } from 'vitest';
import { allScenarios } from '../src/content';
import { validateScenario } from '../src/domain/scenario';
import { INTENT_IDS } from '../src/domain/intents';
import { TELLS } from '../src/domain/tells';
import { whereToFind } from '../src/domain/hints';
import voices from '../src/content/voices.json';

describe('authored scenarios', () => {
  const all = allScenarios();
  const impostors = all.filter((s) => s.truth === 'impostor');
  const genuine = all.filter((s) => s.truth === 'genuine');

  it('loads and validates every scenario', () => {
    for (const s of all) expect(validateScenario(s)).toEqual([]);
  });

  it('has a full library: at least 25 guests, enough honest ones, unique ids and names', () => {
    expect(all.length).toBeGreaterThanOrEqual(25);
    expect(genuine.length).toBeGreaterThanOrEqual(8);
    expect(impostors.length).toBeGreaterThanOrEqual(15);
    expect(new Set(all.map((s) => s.id)).size).toBe(all.length);
    expect(new Set(all.map((s) => s.guest.name)).size).toBe(all.length);
  });

  it('covers every theme, channel and difficulty', () => {
    for (const t of ['urgency', 'authority', 'reward', 'familiarity', 'spoof', 'honest']) expect(all.some((s) => s.theme === t)).toBe(true);
    for (const c of ['email', 'sms', 'dm', 'call', 'letter']) expect(all.some((s) => s.channel === c)).toBe(true);
    for (const d of [1, 2, 3]) expect(all.filter((s) => s.difficulty === d).length).toBeGreaterThanOrEqual(4);
  });

  it('covers the required manipulation patterns', () => {
    const used = new Set(impostors.flatMap((s) => s.tells));
    for (const t of ['authority_claim', 'urgent_deadline', 'threat_of_loss', 'emotional_pressure', 'familiar_but_off', 'lookalike_domain', 'payment_giftcards', 'payment_unusual', 'request_for_credentials', 'refuses_verification', 'too_good_to_be_true', 'secrecy_request', 'remote_access', 'new_contact_details', 'unexpected_attachment', 'generic_greeting'] as const)
      expect(used.has(t)).toBe(true);
    for (const t of used) expect(Object.keys(TELLS)).toContain(t);
  });

  it('answers every one of the nine intents in every scenario', () => {
    for (const s of all) for (const i of INTENT_IDS) expect(s.responses[i].lines.length).toBeGreaterThan(0);
  });

  it('uses only known voices and keeps lines short enough to voice', () => {
    for (const s of all) {
      expect(Object.keys(voices)).toContain(s.guest.voice);
      for (const i of INTENT_IDS) for (const l of s.responses[i].lines) expect(l.length).toBeLessThanOrEqual(260);
    }
  });

  it('lets evidence decide: every impostor has several findable clues, and fails the check honest guests welcome', () => {
    for (const s of impostors) {
      const viaDialogue = new Set(INTENT_IDS.map((i) => s.responses[i].reveals).filter(Boolean));
      const viaMessage = new Set([s.message.from, s.message.subject, ...s.message.body].map((x) => x?.clue).filter(Boolean));
      expect(new Set([...viaDialogue, ...viaMessage]).size).toBeGreaterThanOrEqual(3);
      expect(s.tells.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('honest guests cannot be spotted by looks: each has reassuring clues, and most also look suspicious', () => {
    for (const s of genuine) {
      expect(s.clues.filter((c) => c.reassuring).length).toBeGreaterThanOrEqual(2);
      const check = [s.responses.verify_identity.reveals, s.responses.callback_official.reveals];
      expect(check.some((id) => s.clues.find((c) => c.id === id)?.reassuring)).toBe(true);
    }
    expect(genuine.filter((s) => s.clues.some((c) => c.ambiguous)).length).toBeGreaterThanOrEqual(7);
    expect(genuine.filter((s) => s.difficulty >= 2).length).toBeGreaterThanOrEqual(5);
  });

  it('impostors resist verification in a large share of encounters', () => {
    expect(impostors.filter((s) => s.tells.includes('refuses_verification')).length).toBeGreaterThanOrEqual(6);
  });

  it('every scenario has a lesson and a closing line', () => {
    for (const s of all) { expect(s.lesson.title.length).toBeGreaterThan(3); expect(s.lesson.text.length).toBeGreaterThan(40); expect(s.closing.length).toBeGreaterThan(20); }
  });

  it('rejects broken content', () => {
    const bad = JSON.parse(JSON.stringify(all[0]));
    delete bad.responses.comply;
    bad.tells.push('too_good_to_be_true');
    bad.guest.primary = 'red';
    bad.difficulty = 4;
    const errs = validateScenario(bad);
    expect(errs.some((e) => e.includes('missing response for comply'))).toBe(true);
    expect(errs.some((e) => e.includes('has no clue backing it'))).toBe(true);
    expect(errs.some((e) => e.includes('#rrggbb'))).toBe(true);
    expect(errs.some((e) => e.includes('difficulty'))).toBe(true);
  });

  it('can always say where a missed tell could have been found', () => {
    for (const s of all) for (const c of s.clues) {
      const w = whereToFind(s, c.id);
      expect(w.length, `${s.id}/${c.id}`).toBeGreaterThan(10);
      expect(/missive|choosing/.test(w)).toBe(true);
    }
  });
});
