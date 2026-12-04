# Design: competition excellence sprint

## Memory model (R1, R2, R3)
- `GuestState.memory` changes from a display string to a structured `Memory`:
  - `source`: `'tonight'` or `'before'`
  - `tell`: the tell involved
  - `fromName` and `fromChannel`: set when the source is tonight
  - `channel`: the linked guest's own channel
- The door no longer renders it. The reveal renders `memoryReveal(memory, scenario, outcome, found)`, a pure function in `src/domain/memory.ts`, so it can be tested.
- `Night.decide()` calls `answer(outcome)` after the outcome is fixed:
  1. Collect the remaining slots (after `index`) that are not already linked.
  2. For an admitted impostor, take its tells in authored order and skip tells already answered tonight. For the first tell that some guest can carry:
     - If a remaining impostor slot already carries it, link that slot (prefer a different channel, then the earliest slot at or after `index + 2`).
     - Otherwise, if fewer than 2 swaps have been made, pick a replacement from the unused impostors who carry the tell. Rank by: different channel; not in `recentIds`; smallest difficulty gap to the slot; then a seeded random tie-break. Replace the remaining impostor slot with the smallest difficulty gap, preferring slots at or after `index + 2`. Link it.
  3. For a barred honest guest, link the next remaining honest slot, without swapping.
- The random tie-break uses `makeRng(seed ^ hash(index))`, so the same seed and decisions give the same night.
- Haunting (`haunting(progress)` in `memory.ts`): sum `missed` per mask family (`TELLS[t].theme`, with `false_alarm` as its own family). The family with the most misses, if at least 2, yields one authored line. Ties go to the fixed family order.

## Progress (R4)
- `TellStat` gains two optional fields:
  - `found`: the number of meetings where the player found the tell's clue (for `false_alarm`: a reassuring clue, followed by a correct verdict).
  - `last`: `'found'`, `'missed'` or `'unproven'`.
- Old saves without these fields load as "Not proven yet".
- `Encounter` gains an optional `memory` field: the reason the guest was sent.
- `tellStatus(stat)` returns `'unmet' | 'recognised' | 'practice' | 'unproven'`.
- Channels per tell are derived from encounters and scenarios at render time. Nothing new is stored.

## Layout (R5)
- Door markup: `.stage-col` (the stage plus a `.verdict` panel holding `.decisions`), `.right-col` and `.talk`.
- Desktop: `.stage-col` is sticky in the left column.
- Narrow screens: `.stage-col { display: contents }` and grid areas `stage / right / talk / verdict`, so the verdict comes after the conversation.
- The guide renders only when `progress.encounters.length === 0 && night.index === 0`. Its steps update from `found.length`, `questions` and the decision.

## Verification (R6, R7)
- `tests/properties.test.ts`: a seeded generator with no new dependency, over 400 cases. It does not shrink failing cases; on failure it reports the seed.
- `tests/memory.test.ts`: the R1 to R4 behaviour, including the jsdom check that the door text is identical for honest and impostor guests.
- `scripts/memory-demo.ts` (`npm run demo:memory`): plays a real night with a fixed seed and prints each step.
- `scripts/audit-scenarios.ts` (`npm run audit:scenarios`) and `.kiro/hooks/scenario-quality.kiro.hook`.

## Risks
- Swaps could reduce variety or upset the difficulty curve. The cap of 2 per night and the closest-difficulty rule bound this, and the balance simulation is re-run to check.
- Showing the memory only at the reveal makes it less visible. The reveal is where the player's attention is, and it avoids giving away the answer.
