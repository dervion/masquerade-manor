// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
// Scenario quality auditor (spec: .kiro/specs/competition-excellence R7). Deterministic; complements the schema
// validator in src/domain/scenario.ts, which already checks structure, tell backing and discoverability.
// Usage: npm run audit:scenarios   Writes verification/scenario-audit.json. Exits 1 on errors only.
import { writeFileSync } from 'node:fs';
import { allScenarios } from '../src/content';
import { whereToFind } from '../src/domain/hints';
import type { Scenario } from '../src/domain/scenario';
import { TELLS, type TellId } from '../src/domain/tells';

type Level = 'error' | 'warning';
interface Finding { level: Level; check: string; scenario?: string; message: string }
const all = allScenarios();
const out: Finding[] = [];
const add = (level: Level, check: string, message: string, scenario?: string) => out.push({ level, check, message, ...(scenario ? { scenario } : {}) });
const honest = (s: Scenario) => s.truth === 'genuine';
const inMissive = (s: Scenario) => new Set([s.message.from, ...(s.message.subject ? [s.message.subject] : []), ...s.message.body].map((g) => g.clue).filter(Boolean));
const CHECKS = ['verify_identity', 'callback_official'] as const;

for (const s of all) {
  const clue = (id?: string) => s.clues.find((c) => c.id === id);
  // Outcome ambiguity: the evidence must be able to settle the verdict.
  if (honest(s)) {
    const reassuring = s.clues.filter((c) => c.reassuring);
    if (reassuring.length === 0) add('error', 'outcome-ambiguity', 'honest guest has no reassuring clue, so the evidence cannot show they are genuine', s.id);
    else if (reassuring.length < 2) add('warning', 'outcome-ambiguity', 'honest guest has only one reassuring clue', s.id);
    if (!s.clues.some((c) => c.ambiguous)) add('warning', 'appearance-bias', 'honest guest has nothing that looks suspicious, so it does not test over-suspicion', s.id);
    if (!CHECKS.some((i) => clue(s.responses[i].reveals)?.reassuring)) add('warning', 'evidence-consistency', 'honest guest does not reward being checked (verify or call back reveals no reassuring clue)', s.id);
  } else {
    if (!Object.values(s.responses).some((r) => clue(r.reveals)?.tell)) add('warning', 'evidence-consistency', 'no question uncovers a tell; questioning teaches nothing here', s.id);
    const missive = inMissive(s);
    if (s.difficulty === 3 && s.tells.every((t) => s.clues.some((c) => c.tell === t && missive.has(c.id)))) add('warning', 'difficulty', 'difficulty 3 but every tell is visible in the missive without a question', s.id);
  }
  // Feedback completeness.
  if (s.lesson.text.length < 60) add('warning', 'feedback', `lesson text is short (${s.lesson.text.length} characters)`, s.id);
  for (const c of s.clues) {
    if (c.note.length < 20) add('warning', 'feedback', `clue ${c.id} note is short`, s.id);
    if ((c.tell || c.reassuring) && !whereToFind(s, c.id)) add('error', 'feedback', `clue ${c.id} has no "where to find it" hint for the reveal`, s.id);
  }
}

// Appearance bias across the pool: no costume, channel or voice should predict the verdict.
const split = <K extends string>(key: (s: Scenario) => K, label: string, min: number) => {
  const groups = new Map<K, Scenario[]>();
  for (const s of all) groups.set(key(s), [...(groups.get(key(s)) ?? []), s]);
  for (const [k, ss] of groups) {
    const h = ss.filter(honest).length;
    if (ss.length >= min && (h === 0 || h === ss.length)) add('warning', 'appearance-bias', `${label} "${k}" is always ${h === 0 ? 'an impostor' : 'honest'} (${ss.length} guests), so it predicts the verdict`);
  }
  return Object.fromEntries([...groups].map(([k, ss]) => [k, { guests: ss.length, honest: ss.filter(honest).length }]));
};
const masks = split((s) => s.guest.maskStyle, 'mask style', 2);
const channels = split((s) => s.channel, 'channel', 2);
const voices = split((s) => s.guest.voice, 'voice', 2);

// Difficulty balance: every tier should contain honest guests in a sensible share.
const tiers = Object.fromEntries(([1, 2, 3] as const).map((d) => {
  const ss = all.filter((s) => s.difficulty === d); const h = ss.filter(honest).length;
  if (ss.length && (h / ss.length < 0.2 || h / ss.length > 0.5)) add('warning', 'difficulty', `difficulty ${d}: ${h} of ${ss.length} honest, outside 20 to 50%`);
  return [d, { guests: ss.length, honest: h }];
}));

// Transfer coverage: can the Manor re-test a tell through a different guest and channel?
const transfer: Record<string, { carriers: number; channels: string[] }> = {};
for (const t of Object.keys(TELLS) as TellId[]) {
  if (t === 'false_alarm') continue;
  const carriers = all.filter((s) => s.tells.includes(t));
  const chans = [...new Set(carriers.map((s) => s.channel))];
  transfer[t] = { carriers: carriers.length, channels: chans };
  if (carriers.length === 0) add('warning', 'transfer', `tell "${TELLS[t].name}" is never carried by any guest`);
  else if (carriers.length === 1) add('warning', 'transfer', `tell "${TELLS[t].name}" has one carrier (${carriers[0].id}); it cannot return in a new costume`);
  else if (chans.length === 1) add('warning', 'transfer', `tell "${TELLS[t].name}" only arrives by ${chans[0]}`);
}

// Lesson titles name the mask family on purpose; the lesson text itself should be specific to the guest.
const lessonTexts = new Map<string, string[]>();
for (const s of all) lessonTexts.set(s.lesson.text, [...(lessonTexts.get(s.lesson.text) ?? []), s.id]);
for (const [, ids] of lessonTexts) if (ids.length > 1) add('warning', 'feedback', `lesson text is identical for ${ids.join(', ')}`);

const errors = out.filter((f) => f.level === 'error');
const report = { date: new Date().toISOString(), scenarios: all.length, errors: errors.length, warnings: out.length - errors.length, masks, channels, voices, tiers, transfer, findings: out };
writeFileSync(new URL('../verification/scenario-audit.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
for (const f of out) console.log(`${f.level.toUpperCase().padEnd(7)} [${f.check}] ${f.scenario ? f.scenario + ': ' : ''}${f.message}`);
console.log(`\nScenario audit: ${all.length} scenarios, ${errors.length} error(s), ${out.length - errors.length} warning(s). Report: verification/scenario-audit.json`);
process.exit(errors.length ? 1 : 0);
