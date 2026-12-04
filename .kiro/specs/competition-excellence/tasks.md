# Tasks: competition excellence sprint

- [x] 1. Write a failing test for R1: the door must not reveal the memory (honest and impostor guests show the same door text). _R1_
- [x] 2. Add a structured `Memory`, `answer()` in `Night`, and `memoryReveal`, `haunting` and `tellStatus` in `src/domain/memory.ts`. _R1–R4_
- [x] 3. Record `found` and `last` per tell, and `memory` on encounters, keeping old saves loadable. _R4_
- [x] 4. UI: move the memory to the reveal; show the haunting on the ending and title and in the Grimoire; add page statuses, channels and return likelihood; add memory notes to encounter history. _R1, R3, R4_
- [x] 5. Door layout: the verdict panel under the portrait on desktop, after the conversation on narrow screens; the first-guest guide. _R5_
- [x] 6. Property tests for the R2 invariants and for different histories giving different selections. _R6_
- [x] 7. `npm run demo:memory`, and record its output in `docs/competition/ADAPTIVE_MEMORY_EVIDENCE.md`. _R6_
- [x] 8. `npm run audit:scenarios` and the Kiro hook; fix or record its findings. _R7_
- [x] 9. Re-run the full verification: typecheck, tests, builds, balance, Chrome, audio, Firefox and the fixture hash. Capture before and after screenshots. _all_
- [x] 10. Write the competition docs and update the submission drafts. Append to the Kiro log, then commit locally.

## Closure round
- [x] 11. Move Madame Coupon to the sealed letter (missive only; recorded lines unchanged); re-run the auditor, balance and memory demo. _R8_
- [x] 12. Write the recast request (Orla as charmer, Quill as elder) with exact lines and cost; no credits spent. _R8_
- [x] 13. Detuned warm ambience per state, with jsdom and real-Chrome checks. _R9_
- [x] 14. `proxyReady()` and the honest buttons-only start, with unit and Chrome checks. _R10_
- [x] 15. `demoSeed()` for demo builds only; confirmed the production build ignores it and the demo build reproduces seed 1. _R11_
- [x] 16. Verification hardening: `npm run verify:mutants`; overlap measured from element state (and shown to catch a real overlap); underline excluded from the contrast background (confirmed on a Wren-first night).
