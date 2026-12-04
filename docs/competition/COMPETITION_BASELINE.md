# Competition baseline (audit before the excellence sprint)

Baseline commit `84f5e24`, 2026-11-30 (EET). Repository private, local one commit ahead of `origin/main`. Application and assets as integrated by Codex and verified in `docs/project/VERIFICATION.md`.

## Competition facts and their source
I could not read the official Devpost pages directly: `kiroween.devpost.com` and its rules page returned HTTP 403 to my fetcher. The facts below come from the [AWS Japan blog summary](https://aws.amazon.com/jp/blogs/news/kiroween-2026/), which says it is a translation of the official Overview and Official Rules as of 2026-10-31. They match what we recorded from the rules page on 2026-11-29 (the concept selection (internal)). Before submitting, the maintainer should check them against the live page.

- **Two-stage judging.**
  - Stage 1 is pass or fail on theme fit and Kiro use. The rules say entries with insufficient Kiro use may be disqualified.
  - Stage 2 scores five criteria, each out of 10 and weighted 20%. The criteria are in `JUDGING_CRITERIA_MATRIX.md`.
- **What "Technological Implementation" means.** It is about how deeply and deliberately Kiro was used, and with what experimentation. It is not about code quality.
- **Required.**
  - A public GitHub repository with all source, assets and instructions needed to run, an open-source licence shown in About, and `/.kiro` at the root, not git-ignored.
  - A working app URL.
  - A description.
  - A YouTube video under 3 minutes showing the app running on the device it was built on, with no unlicensed third-party trademarks or music.
  - A Kiro usage write-up.
  - Everything in English.
- **Dates.**
  - Deadline 2026-12-04 14:00 PT, with no extensions.
  - The free Kiro credit request closes 2026-12-01 12:00 PT.
  - Judging runs 2026-12-16 to 2027-01-29.
  - Results are expected around 2027-02-03.
- **Prizes.** An entry can win one overall or category prize. Bonus prizes are unlimited. The bonus prizes are in `BONUS_PRIZE_PLAN.md`.

## What the audit found (with references)
| Area | Finding | Evidence |
|---|---|---|
| Signature innovation | **Defect.** When the Manor's memory chose a guest, the door told the player the answer before they decided. For honest guests it said "You have turned honest guests away before. The Manor sends one to test that". For impostors it named a tell the guest carried. | `src/ui/app.ts` door rendered `st.memory` (baseline); `src/domain/adaptive.ts` `explainGuest`; screenshot `verification/screens/competition/before/door-desktop-returning.png` |
| Signature innovation | Memory only shaped the *next* night's draw, so a judge who plays one night never sees "the Manor remembers" do anything. | `Night` constructor called `selectGuests` once; no in-night adaptation |
| Grimoire | Pages showed only "Met N times, missed M". They could not tell recognition apart from too little evidence, and did not say why guests return. | `grimoire()` in `src/ui/app.ts` (baseline) |
| First minute | At 1360×860 the Admit, Bar and Unmask seals were below the fold, under the log, input and moves. The left column under the portrait was empty. | `before/door-desktop-first.png` |
| First minute | No contextual guidance beyond the title tagline and "Tap any underlined words…" | `before/door-desktop-first.png` |
| Kiro evidence | Specs, three steering files and two hooks exist. Hooks have never been confirmed to fire. No property-based tests, no custom agent, no MCP, Crew or powers. The write-up says so honestly. | `.kiro/`, `docs/submission/KIRO_WRITEUP.md` |
| Content | Not audited for appearance bias or transfer coverage before this sprint. | (see the auditor below) |
| Strengths to protect | Painted art for 25 guests. Recorded voices and effects. The parchment missive with the lantern. Ten-guest nights with acts and three endings. Deterministic evidence. A balance simulation showing that suspicion alone cannot win. Accessibility checks against rendered pixels. A graceful fallback when the service is unavailable. | `docs/project/VERIFICATION.md`, `docs/project/BALANCE.md` |

## Honest starting scores (my judgment, out of 10)
These are an estimate by the implementing agent, not a judge's score. Test counts are not product quality.
- **Potential Impact 6.** The problem is real and the fiction is clear. No human has played it, there is no evidence of learning, and the "who for" is not stated sharply.
- **Technological Implementation 6.** Kiro use is genuine and documented, but narrow: IDE only, unconfirmed hooks, no property-based tests, no custom agents.
- **Design 8.** It is cohesive and premium. Points lost: the verdict below the fold, and memory that gave the answer away.
- **Innovation 6.** An interrogation game with adaptive memory is unusual, but the adaptation was invisible within one night.
- **Presentation: not scoreable yet.** No video, no public repository, no live URL.

What separated "competent" from "outstanding": making the signature idea visible and correct in the first night, and showing Kiro use with depth and experimentation rather than describing it.
