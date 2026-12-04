// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
// Reproducible demonstration of "The Manor Remembers" using the real game code (no UI, no fabricated data).
// Usage: npm run demo:memory [-- --seed <n>]
// Prints: a miss, what the Manor records, how it answers tonight, the transfer to a new context, the reveal text,
// the Grimoire's explanation, and how the next night's draw shifts.
import { allScenarios } from '../src/content';
import { scenarioWeight } from '../src/domain/adaptive';
import { CHANNEL_NAMES, haunting, memoryReveal, STATUS_LABEL, tellStatus } from '../src/domain/memory';
import { Night } from '../src/domain/night';
import { emptyProgress, explainAdaptation, recordGuest, recordNight } from '../src/domain/progress';
import { TELLS } from '../src/domain/tells';

const all = allScenarios();
const arg = process.argv.indexOf('--seed');
const wanted = arg > 0 ? Number(process.argv[arg + 1]) : undefined;

// Find (or use) a seed whose first guest is an impostor, so the miss happens in the first minute.
let seed = wanted ?? 1;
for (; wanted === undefined && seed < 10000; seed++) {
  const n = new Night({ scenarios: all, length: 10, seed });
  if (n.current.scenario.truth !== 'impostor') continue;
  n.decide('admit');
  const e = n.echoes[0];
  if (e && n.guests[e.slot].channel !== n.guests[0].channel) break;
}

const log = (s = '') => console.log(s);
const n = new Night({ scenarios: all, length: 10, seed });
let p = emptyProgress();
log(`Seed ${seed}. Night of ${n.total}: ${n.guests.map((g) => g.guest.name).join(', ')}`);

const first = n.current.scenario;
log(`\n1. MISS  Guest 1, ${first.guest.name} (${CHANNEL_NAMES[first.channel]}), is an impostor. The player admits them without inspecting anything.`);
const o1 = n.decide('admit');
p = recordGuest(p, first, o1, n.current);
log(`2. RECORD  Tells missed: ${o1.missedTells.map((t) => TELLS[t].name).join(', ')}. Stored: ${JSON.stringify(Object.fromEntries(o1.missedTells.map((t) => [t, p.tellStats[t]])))}`);

const e = n.echoes[0];
if (!e) { log('The Manor could not answer this miss tonight (no other guest carries these tells).'); process.exit(0); }
log(`3. RESPOND  The Manor links guest ${e.slot + 1} to "${TELLS[e.tell].name}"${e.swapped ? ', swapping in an unused guest who carries it' : ', a guest already due tonight who carries it (no swap)'}. Honest guests tonight: ${n.guests.filter((g) => g.truth === 'genuine').length} (unchanged).`);

while (n.index < e.slot) {
  n.next();
  if (n.index === e.slot) break;
  const sc = n.current.scenario;
  const clue = sc.clues.find((c) => c.tell);
  if (clue) n.inspect(clue.id);
  const o = n.decide(sc.truth === 'genuine' ? 'admit' : clue ? 'unmask' : 'bar');
  p = recordGuest(p, sc, o, n.current);
}
const echo = n.current.scenario;
log(`4. TRANSFER  Guest ${e.slot + 1}, ${echo.guest.name}, arrives by ${CHANNEL_NAMES[echo.channel]} (the first came by ${CHANNEL_NAMES[first.channel]}). The door shows nothing about why.`);
const clue = echo.clues.find((c) => c.tell === e.tell);
if (clue) n.inspect(clue.id);
const o2 = n.decide(clue ? 'unmask' : 'bar');
const text = memoryReveal(n.current.memory!, echo, o2, n.evidenceTells());
p = recordGuest(p, echo, o2, n.current, text);
log(`   The player finds "${clue?.label}" and unmasks them.`);
log(`5. EXPLAIN  Reveal: "${text}"`);
log(`   Grimoire page "${TELLS[e.tell].name}": ${STATUS_LABEL[tellStatus(p.tellStats[e.tell]) as 'unproven']} (${JSON.stringify(p.tellStats[e.tell])}).`);
log(`   Encounter history: "${p.encounters.at(-1)!.name}: the Manor remembered: ${p.encounters.at(-1)!.memory}"`);

p = recordNight(p, n.score, 'survivor');
const carriers = all.filter((s) => s.truth === 'impostor' && s.tells.includes(e.tell));
const before = carriers.map((s) => scenarioWeight(s, {}, []));
const after = carriers.map((s) => scenarioWeight(s, p.tellStats, p.recentIds));
log(`\n6. NEXT NIGHT  Draw weight of guests carrying "${TELLS[e.tell].name}": ${before.map((w) => w.toFixed(1)).join(', ')} with no history; ${after.map((w) => w.toFixed(1)).join(', ')} now.`);
for (const l of explainAdaptation(p, all)) log(`   Grimoire: ${l}`);
log(`   Haunting: ${haunting(p, all)?.line ?? 'none yet (needs two wrong decisions against one mask family)'}`);
