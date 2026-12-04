// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import { allScenarios } from '../src/content';
import { POLICIES, simulate, questionsToEvidence } from '../src/tools/balance';

const all = allScenarios();
const pct = (x: number, n: number) => (100 * x / n).toFixed(0).padStart(3) + '%';
console.log(`${all.length} guests, 500 seeded ten-guest nights per strategy\n`);
console.log('strategy'.padEnd(88), 'Guardian Survivor Fallen  score  candles  accuracy');
for (const [name, policy] of Object.entries(POLICIES)) {
  const s = simulate(all, policy, 500, 10, false);
  console.log(name.padEnd(88), pct(s.endings.guardian, s.nights).padStart(8), pct(s.endings.survivor, s.nights).padStart(8), pct(s.endings.fallen, s.nights).padStart(6), s.meanScore.toFixed(0).padStart(7), s.meanCandles.toFixed(1).padStart(7), (100 * s.meanAccuracy).toFixed(0).padStart(7) + '%');
}
console.log('\nEvidence reachability (impostors need tell clues, honest guests need reassuring clues):');
const rows = all.map((sc) => ({ id: sc.id, truth: sc.truth, d: sc.difficulty, ...questionsToEvidence(sc), limit: { 1: 10, 2: 8, 3: 7 }[sc.difficulty] }));
console.log(`  evidence visible in the missive with no question: ${rows.filter((r) => r.free > 0).length}/${rows.length}`);
console.log(`  guests with at least 2 evidence clues within 3 questions: ${rows.filter((r) => r.free + r.byQuestions.filter((_, i) => i < 3).length >= 2 || r.byQuestions[2] >= 2).length}/${rows.length}`);
for (const d of [1, 2, 3]) { const g = rows.filter((r) => r.d === d); console.log(`  difficulty ${d}: ${g.length} guests (${g.filter((r) => r.truth === 'genuine').length} honest), patience ${g[0]?.limit}`); }
