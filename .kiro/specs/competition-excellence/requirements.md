# Requirements: competition excellence sprint (bounded)

Baseline: `84f5e24`. Each requirement starts from a weakness found in the baseline audit (`docs/competition/COMPETITION_BASELINE.md`). Gameplay rules, scoring, the honest-guest share, the frozen fixtures and the evaluation thresholds stay unchanged.

## R1 The Manor's memory must not reveal the answer (defect)
Weakness: when the Manor chose a guest from the player's history, the door showed "You have turned honest guests away before. The Manor sends one to test that." for honest guests, and named one of the guest's tells for impostors. The signature feature gave away the verdict before the player decided.
1. WHEN a guest arrives THEN the door SHALL NOT show any text that depends on that guest's truth or tells.
2. WHEN a guest chosen by the Manor's memory is decided THEN the reveal SHALL explain why the Manor sent them.
3. The general, truth-neutral reminder on the first door of a night MAY stay.

## R2 The Manor answers tonight (signature innovation, observable in the first night)
Weakness: memory only shaped the next night's draw. A judge playing one night never saw it.
1. WHEN the player admits an impostor THEN the Manor SHALL arrange for a later guest tonight who carries one of the same tells, preferring a different channel (learning transfer).
2. IF a later guest already carries that tell THEN that guest SHALL be used and no guest SHALL be swapped.
3. IF none does THEN the Manor MAY replace one later impostor with an unused impostor who carries the tell. Honest guests SHALL never be replaced and the honest count SHALL not change.
4. The Manor SHALL make at most 2 replacements per night. It SHALL never change the current or earlier guests, and the night length SHALL not change.
5. WHEN the player bars an honest guest THEN a later honest guest, if any, SHALL be linked to that mistake. No guest is swapped.
6. Choices SHALL be deterministic for a given seed and decision sequence.
7. WHEN a linked guest is decided THEN the reveal SHALL name the earlier guest, the tell and both channels, and say whether the player caught it this time.

## R3 Personal haunting (authored, not profiling)
1. WHEN tells of one mask family have slipped past the player at least twice in total THEN the ending, the title and the Grimoire SHALL show that family's authored line, for example "You trust too easily those who wear the robes of authority. The Manor has noticed."
2. The lines SHALL be deterministic and authored, and the game SHALL keep saying it measures only play inside the game.
3. The haunting SHALL appear at most once per screen, and not on every door.

## R4 Explainable learning progression in the Grimoire
Weakness: tell pages showed only "Met N times, missed M", and could not tell recognition apart from too little evidence.
1. Each written page SHALL show one status derived from recorded play:
   - "Recognised": found its clue at least twice, including the last meeting.
   - "Needs practice": it slipped past the player at the last meeting.
   - "Not proven yet": anything else.
2. Each page SHALL show the channels the tell was met through. IF the tell has slipped past THEN the page SHALL show how much more likely its guests are to return.
3. Encounter history SHALL record when a guest was sent by the Manor's memory, and why.
4. There SHALL be no percentages of mastery and no claims about real-world skill.

## R5 The first minute: the verdict is always in reach
Weakness: at 1360×860 the Admit, Bar and Unmask seals were below the fold.
1. On desktop (wider than 820 px) the decision seals SHALL sit under the guest's portrait, visible without scrolling at 1360×860.
2. On narrow screens the decision seals SHALL come after the conversation, so the player reads before deciding.
3. On the player's first-ever guest, a three-step contextual guide (inspect, question, decide) SHALL mark each step done as it happens, and SHALL not appear again.

## R6 Verifiable adaptation (Kiro evidence)
1. Property-based tests SHALL check the invariants of R2 over many generated seeds, histories and decision sequences.
2. A test SHALL show that different player histories produce different guest selections.
3. A reproducible command SHALL print a real demonstration sequence: miss, record, response, transfer, explanation.

## R7 Scenario quality auditor
1. A deterministic `npm run audit:scenarios` SHALL check:
   - evidence consistency;
   - outcome ambiguity;
   - appearance bias (mask or channel predicting truth);
   - feedback completeness;
   - difficulty balance;
   - transfer coverage.
2. It SHALL exit non-zero on errors only.
3. A Kiro hook SHALL run it when a scenario file is saved.

# Closure round (2026-11-30)

## R8 Presentation must not predict the verdict
Weakness (from the R7 auditor): both sealed-letter guests were honest, the "charmer" voice always lied and the "elder" voice was always honest.
1. Each channel used by two or more guests SHALL carry both honest guests and impostors.
2. Fixes SHALL prefer existing content and recordings. A scenario SHALL stay coherent with its recorded lines.
3. Fixes needing new recordings SHALL be proposed with exact lines, characters and cost, and SHALL wait for approval. A scenario's voice field SHALL NOT change without matching recordings.

## R9 The room keeps its sound as the night darkens
1. WHEN the manor state has no recorded ambience THEN the warm hall recording SHALL continue, slowed and lowered per state, without restarting.
2. The synthesized drone SHALL play only when no ambience recording exists.

## R10 Never claim an interpreter that cannot answer
1. In proxy mode the game SHALL ask its own server (`/readyz`) whether an interpreter is configured before offering typed questions.
2. IF none is configured, or there is no server THEN typed questions SHALL be off and the moves offered, with no "ready" label.

## R11 A reproducible night for the demo video
1. A first-night seed SHALL be accepted only in development or a separate demo build (`VITE_DEMO_SEED=1`).
2. It SHALL reproduce the `npm run demo:memory` night, and SHALL change nothing else.
