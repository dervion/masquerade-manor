// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
// Mutation check for the Manor's in-night answers: injects known faults into src/domain/night.ts one at a time,
// runs the property tests, and expects each real fault to be caught. The original file is always restored.
// Usage: npm run verify:mutants   Writes verification/mutation-report.json.
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const FILE = new URL('../src/domain/night.ts', import.meta.url);
const original = readFileSync(FILE, 'utf8');
const MUTANTS = [
  { id: 'M1', fault: 'the answer may replace the current guest', from: 'for (let i = this.index + 1; i < this.guests.length; i++) if (!linked.has(i)) open.push(i);', to: 'for (let i = this.index; i < this.guests.length; i++) if (!linked.has(i)) open.push(i);', expectCaught: true },
  { id: 'M2', fault: 'the swap cap is raised from 2 to 5', from: 'if (this.swaps >= MAX_SWAPS || impostorSlots.length === 0) return false;', to: 'if (this.swaps >= MAX_SWAPS + 3 || impostorSlots.length === 0) return false;', expectCaught: true },
  { id: 'M3', fault: 'the answer may swap in an honest guest', from: "const cands = this.pool.filter((g) => g.truth === 'impostor' && ", to: 'const cands = this.pool.filter((g) => ', expectCaught: false, note: 'Equivalent mutant: honest guests carry no tells, so the tell filter already excludes them.' },
  { id: 'M4', fault: 'a false alarm links an impostor instead of an honest guest', from: "const slot = order(open).find((i) => this.guests[i].truth === 'genuine');", to: "const slot = order(open).find((i) => this.guests[i].truth === 'impostor');", expectCaught: true },
];
const results = [];
try {
  for (const m of MUTANTS) {
    if (!original.includes(m.from)) throw new Error(`${m.id}: source text not found; update the mutant`);
    writeFileSync(FILE, original.replace(m.from, m.to));
    const r = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', 'tests/properties.test.ts', 'tests/memory.test.ts'], { encoding: 'utf8' });
    const caught = r.status !== 0;
    results.push({ ...m, caught, ok: caught === m.expectCaught });
    console.log(`${caught === m.expectCaught ? 'OK  ' : 'BAD '} ${m.id} ${m.fault}: ${caught ? 'caught by the tests' : 'not caught'}${m.note ? ` (${m.note})` : ''}`);
  }
} finally {
  writeFileSync(FILE, original);
}
const bad = results.filter((r) => !r.ok).length;
writeFileSync(new URL('../verification/mutation-report.json', import.meta.url), JSON.stringify({ date: new Date().toISOString(), results: results.map(({ from, to, ...r }) => r) }, null, 2) + '\n');
console.log(`\nMutation check: ${results.filter((r) => r.caught).length} of ${results.length} mutants caught, ${bad} unexpected result(s). night.ts restored.`);
process.exit(bad ? 1 : 0);
