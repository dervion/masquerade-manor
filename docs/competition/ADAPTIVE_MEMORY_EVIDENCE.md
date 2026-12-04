# "The Manor Remembers": evidence

Everything here comes from the real game code (`src/domain/night.ts`, `adaptive.ts`, `memory.ts`, `progress.ts`). Nothing is simulated for the video. The rules are deterministic and authored. No model judges guests or players.

## How it works
1. **Across nights** (existing, unchanged). Each guest's draw weight is `1 + 4 × Σ(missed ÷ (seen + 1))` over its tells. Guests met in the last 12 visits are weighted ×0.3. About 35% of guests are always honest.
2. **Tonight** (new). After the player admits an impostor, the Manor makes sure the same trick comes back later that night, preferring a new costume. In order of preference:
   1. a guest already due tonight who carries it and arrives by **another channel** (nobody is swapped);
   2. otherwise, swap a later impostor for an unused one who carries it by another channel;
   3. the same choice on the same channel.

   Rules that always hold:
   - honest guests are never replaced, so the honest count stays the same;
   - the current and earlier guests never change;
   - at most 2 swaps per night;
   - the same seed and the same decisions give the same night.

   After a false alarm (an honest guest barred), the next honest guest is linked. Nobody is swapped.
3. **The reveal explains** the link only *after* the decision, so the memory never gives away the verdict. For example: "Earlier tonight Sexton Graves slipped 'manufactured deadline' past you by whisper. Madame Coupon wore the same trick, by raven post this time. This time you found it." When a swap happened it says "The Manor sent … in answer"; otherwise it says "… wore the same trick". It never claims a swap that didn't happen.
4. **The Grimoire records the result.**
   - **Page status:**
     - *Recognised*: the clue was found at least twice, including the last meeting.
     - *Needs practice*: the tell slipped past at the last meeting.
     - *Not proven yet*: anything else.
   - **Each page also shows** the channels its guests arrived by and how much more likely they are to return.
   - **Encounter history** keeps "The Manor remembered: …".
   - **Haunting:** after two separate wrong decisions against one mask family, an authored line appears ("You trust too easily those who wear the robes of authority. The Manor has noticed."). There is no profiling and no percentages, and the game keeps saying it measures play in this game only.

## Reproducible demonstration (`npm run demo:memory`, seed 1, re-run 2026-11-30 after Madame Coupon moved to the sealed letter)
```
1. MISS      Guest 1, Sexton Graves (Whisper (text message)), is an impostor. The player admits them.
2. RECORD    Tells missed: Generic greeting, Manufactured deadline, Look-alike address.
             {"urgent_deadline":{"seen":1,"missed":1,"found":0,"last":"missed"}, ...}
3. RESPOND   The Manor links guest 3 to "Manufactured deadline", a guest already due tonight (no swap). Honest guests: 4 (unchanged).
4. TRANSFER  Guest 3, Madame Coupon, arrives by Sealed letter. The door shows nothing about why.
             The player finds "Two hours" and unmasks them.
5. EXPLAIN   Reveal: "Earlier tonight Sexton Graves slipped "manufactured deadline" past you by whisper.
             Madame Coupon wore the same trick, by sealed letter this time. This time you found it."
             Grimoire: "Manufactured deadline": Not proven yet (seen 3, found 1, last found).
6. NEXT NIGHT  Draw weights of the 8 guests carrying it: all 1.0 with no history; 2.0, 2.0, 5.3, 0.6, 2.0, 5.3, 1.6, 1.0 now
             (Madame Coupon at 0.6 because she was just met).
```
Use `-- --seed <n>` for other nights. The same night plays in the browser with a demo build and `?seed=1` (the demo capture plan (internal)).

## Measured behaviour (2000 seeded ten-guest nights, real code)
- **First impostor admitted** (all earlier guests judged correctly):
  - The Manor answered tonight in **2000 of 2000** nights.
  - The answer arrived by a **different channel in 2000 of 2000**.
  - A swap was needed in 116 of them.
  - The answer came on average **3.89 guests later**.
- **Trust-everyone nights:** 2.99 links and 0.66 swaps per night on average (cap 2).
- **Balance** (`npm run balance`, 500 nights per strategy):
  - Careful, quick, suspicious-of-everyone and trust-everyone play are unchanged (100% Guardian, 100% Guardian, 100% Survivor and 100% Fallen).
  - Only "reader" moved (Fallen 26% → 23%), because the answering guests are evidence-rich.

## Automated verification
| Test | What it proves |
|---|---|
| `tests/memory.test.ts` R1 | For a player with misses on every tell, no door after the first shows any guest-specific memory, and nothing mentions honesty or tells. |
| R2 (5 tests) | The link carries the admitted tell. A swap happens only when needed and keeps the length, the honest count and all other guests. A false alarm links an honest guest without swaps. Correct play changes nothing. The real UI reveal names the earlier guest. |
| R3, R4, R5 | Haunting thresholds and wording. Statuses, including old saves. Channels and return likelihood in the Grimoire. The guide and the verdict panel. |
| `tests/properties.test.ts` (400 generated cases each) | Fixed honest share and no repeats. Determinism. Different histories give different nights (more than 100 of 200 seeds differ). The past is never rewritten. Swaps stay ≤ 2. Every link is sound. The same night diverges after an admitted impostor (more than 90%). |
| Mutation checks (manual, recorded in `KIRO_WORKFLOW_EVIDENCE.md`) | The property tests fail when the code may touch the current guest, and when the swap cap is broken. |

## Limits (not claimed)
- No evidence that players learn, transfer skills, or are protected in real life.
- Five tells have one carrier each and cannot return in a new costume (`npm run audit:scenarios`). For those, the Manor answers with another of the admitted guest's tells, if any.
- The haunting and statuses describe play in this browser only.
