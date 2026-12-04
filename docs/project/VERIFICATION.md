# Verification record: 2026-11-29 (corrected from 2026-11-30)

What was actually run, and what was not. Nothing here is claimed beyond that.

## Automated, run in this session
| Check | Result |
|---|---|
| `npm test` | 117 tests, 8 files, all passed (domain, content, services, proxy, assets, fixtures, contrast, UI flow) |
| `npm run typecheck` | clean |
| `npm run build` | succeeded; bundle 138.6 kB (44.4 kB gzip) |
| Content validation | 25 scenarios validated (16 impostors, 9 honest; difficulty 1-3; all five channels and six themes) |
| Complete ten-guest night | passed in jsdom and in real Chrome, perfect play ends in The Guardian |
| All three endings | The Guardian, The Survivor, The Fallen Manor each reached in jsdom and in Chrome |
| Adaptive selection | seeded determinism, 35% honest guests in every ten-guest night over 60 seeds, escalation, missed-tell weighting (>1.3x), recent-guest damping, explanation text |
| Browser verification (`npm run verify:browser`) | 39 of 39 checks passed in Google Chrome headless |
| Mobile (390x844, touch emulation) | no horizontal overflow on door or reveal; move, decision and chip targets at least 44 px after fixing 40/30 px targets found by this check |
| Keyboard only (Chrome automation) | title to reveal to next guest using Tab, Enter, Space and typing only; focus moves to each screen heading; focus outline 3 px |
| Reduced motion | OS preference defaults Calm motion on; fog and flame animations `none`; arrival and unmask instant |
| API failure modes | HTTP 500, 429, 503 (real proxy without a key), network abort, invalid JSON, malformed body, 3.5 s timeout, abstention, low confidence, medium confidence confirmation, live success: all handled, no patience lost, game stayed playable, late timeout reply ignored |
| Interpreter labelling | MOCK, LIVE and unavailable states shown distinctly (UI tests and Chrome) |
| Contrast | 15 colour pairs computed from the stylesheet meet WCAG AA (4.5:1; 3:1 for one hint colour) |
| Production proxy (preview build, local fake upstream) | credential not in bundle or responses; unknown upstream fields dropped; input validation (400), oversize (413), method (405), rate limit (429) behave as designed |
| Secret and publication scans | no secret-like strings, no `.env`, no unexpected private references in the candidate |
| Clean copy | `npm ci`, 117 tests and `npm run build` pass in `publication-candidate/` |
| Intent fixtures | 300 items frozen, SHA-256 `f373fe18...`; harness verified against synthetic perfect, wrong and broken interpreters |

## Defects found by verification and fixed
1. Unmask animation never ran (timers cleared by screen mount): fixed, test added.
2. Mock regex missed "gift cards"; the genuine-guest rule turned every one-guest night honest: fixed.
3. Thistle's verification answer revealed no reassuring evidence: caught by a content test, fixed.
4. Touch targets 40 px (moves) and 30 px (chips) on mobile: fixed to 44 px.
5. Consequence text began with a title fragment ("of the Arcane Network Helpdesk was never..."): fixed, test added.
6. Vignette overlay dimmed parchment edges on tall screens: lightened.
7. Arrival fade took about 3.8 s: shortened to about 2.8 s.

## Not done, so not claimed
- Screen-reader testing (VoiceOver, NVDA, TalkBack). Only structure was checked (native buttons, headings, live regions, focus moves).
- Manual keyboard play by a person. The keyboard run above is scripted.
- Any listening test of the synthesized sound, narration or music. Audio code runs without errors but nobody has listened to it.
- Real devices and browsers other than Chrome (Safari, Firefox, iOS, Android).
- A real intent-recognition provider. The adapter and proxy were exercised only against fakes. The mock scores 51.2% on the frozen fixtures, which is expected and not a provider result.
- Colour-blindness simulation, zoom to 400%, high-contrast mode, Lighthouse or performance profiling.
- Any generated art or voice: none exists yet. The game uses built-in SVG art and synthesized sound.
- Deployment, a durable rate limiter (the shipped one is in memory per instance), and load testing.


# Release candidate verification: 2026-11-29 (later, local 10:15 onward EET)

| Check | Result |
|---|---|
| `npm test` (run twice) | 187 tests in 12 files passed both times |
| Typecheck, production build, server bundle | clean; game bundle 140.2 kB (44.9 kB gzip) |
| All 25 guests individually | each: careful play correct; trusting an impostor costs 2 candles; barring an honest guest is a false alarm; consequence names the guest |
| Balance (BALANCE.md) | careful and quick play reach The Guardian in 500/500 nights; reading only 6%; suspicious-of-all 0% (always Survivor); trust-all always Fallen; by-looks 0%; coin flip 1% |
| Ten-guest nights, four acts, 4 honest guests per night, three endings, patience 10/8/7, adaptive selection, persistent Grimoire, two-click reset | automated (domain, jsdom UI, Chrome, Firefox) |
| Chrome 158 (`verify:browser`), against the dev server and the **production server build** | 53/53. Adds 320 px (400% zoom) and 640 px (200% zoom) reflow, 200% text-only zoom, axe-core WCAG 2.2 A/AA on five screens (0 violations), contrast measured on rendered pixels on six screens (lowest 5.05:1) |
| Firefox 161 (WebDriver BiDi, real installed browser) | 7/7: typed question, ten-guest night to The Guardian, Grimoire survives reload, rendering, Calm motion, no console errors |
| Audio controls and narration (jsdom with fake audio) | off by default, independent toggles, remembered, tension rises, narration never speaks when off, plays supplied files in order, falls back to the browser voice |
| Production server (tests + built bundle) | static files with CSP/HSTS/nosniff, SPA fallback, traversal refused, health/readiness without secrets, 405/415/403/413/400, per-client and global limits with Retry-After, circuit breaker, logs free of text/IP/key, 408 on a stalled request after 5.2 s |
| Durable rate limiting | SQLite counts survived a real process restart (31st request in the minute refused after restart); shared by two instances on one file |
| Asset intake (`assets:check`) | 14 tests with synthetic PNG/WebP/MP3; current repository: 0 assets, 0 errors |
| Frozen fixtures | hash unchanged (`f373fe18…`); fixtures, thresholds and contract not modified |
| Publication candidate | 130 files; no secrets, env files, large files or unexpected private references; clean `npm ci`, 187 tests, build and server build pass |

## Defects found in this round and fixed
1. Reading the missive alone was enough to win (balance): difficulty-3 evidence moved behind questions.
2. Door scrolled sideways by 37 px at 320 px (400% zoom): grid tracks could not shrink below a long email address.
3. Conversation log was a scrollable region keyboard users could not focus (axe `scrollable-region-focusable`).
4. A `<span>` carried `aria-label` without a role (axe `aria-prohibited-attr`).
5. Parchment hint text 2.67:1, "Carried by" 4.26:1, Grimoire small text 3.42:1 on the rendered background; my static test had wrongly allowed 3:1 for hints. Darkened to pass 4.5:1 and the static test made strict.
6. All text faded in from black for 1.6 s on first load (a colour transition on `<body>`).
7. Stalled requests were not closed for up to 30 s (Node's timeout sweep interval).
8. A WebP parser bounds check was off by one (caught by its own test).

## Still not done (needs a person, device or setting)
See the maintainer's manual acceptance session (internal). In short: no screen reader used; no manual keyboard play; nobody has listened to the audio; Safari not tested (remote automation is disabled on this Mac and enabling it is a system setting); no phones or Windows; no real zoom (emulated); no generated art to check contrast against; no real provider; no deployment; Docker image not built (no container runtime).


# Integrated release candidate verification: 2026-11-30 (local 00:00 onward EET; 2026-11-29 UTC)

Baseline `4a827b2` (Codex's integration of the maintainer-supplied ChatGPT Images art and ElevenLabs audio). Kiro reviewed the baseline and committed the fixes below locally. The earlier sections' statements that no generated assets exist were true when written and are superseded here.

| Check | Result |
|---|---|
| `npm run typecheck`, `npx vitest run` | clean; 193 tests in 12 files passed (191 at `4a827b2`, plus 2 regression tests added this round) |
| `npm run build`, `npm run build:server` | game JS 143.37 kB (45.97 kB gzip), CSS 25.61 kB (7.00 kB gzip); server bundle 15,203 B; `dist/` 37 MB including 31 MB of assets |
| Asset inventory | 359 files in `public/assets/`: 48 WebP (10.6 MB), 299 voice MP3 (20.2 MB), 12 SFX MP3 (1.3 MB). Every guest has an arrival, a closing and one clip per authored reply (no count mismatches); 7 narrator clips (4 acts, 3 endings) |
| Provenance hashes | all 359 SHA-256 values in `PROVENANCE.csv` match the files |
| `assets:check -- --deep` | 0 errors; 359 provenance warnings (not approved for public release) and 2 size warnings (`ending.guardian.mp3` 225 KB, `ending.fallen.mp3` 244 KB, over the 200 KB target); 5 P1 graphics missing by design (`portrait_style_*`) |
| `assets:check -- --public` | **fails as intended**: 718 errors = 359 files × (redistribution not confirmed, not approved for public release) |
| `publication:candidate` | refuses to build (exit 1) because of the public gate; no candidate containing the assets was built. The on-disk `publication-candidate/` is the older pre-asset build |
| Visuals, all 25 guests (Chrome, door / crack / reveal captures in `verification/screens/guests/`) | every guest shows its own 900×1200 portrait; impostors reveal one of 3 ghoul faces, honest guests one of 2 human faces matching the portrait and pronouns (Thistle, Barbara, Wren, Orla: Wayfarer; Marrow, Hollis, Gable, Finch, Pell: Traveller) |
| Screens viewed by Kiro in screenshots | title (title art, wordmark), Guardian ending, Grimoire (one cover, parchment tell pages), mobile door (portrait, missive parchment), 25 guests on the door background: no defects beyond item 1 below. **Also viewed afterwards:** Fallen ending art and a second Grimoire cover (the plain cover shown at 0 pages). **Not viewed one by one:** Survivor ending art, the remaining two Grimoire covers, the three wax seals (all load without errors and pass the contrast and axe checks) |
| Chrome 158 `verify:browser` (dev server and production server build) | 53/53; axe 0 violations; lowest rendered-pixel contrast 5.14:1 with the real art |
| Firefox 161 | 7/7 (figure check updated to accept the image figure) |
| Chrome 158 `verify:audio` (new, dev and production server) | 13/13: supplied effects reach `playing` (knock, creak, crack, mask fall, ghoul sting, judgment, bell, warm ambience loop); recorded narration and guest lines play; no two voice clips overlap; Sound, Music and Narration each work alone without the others; turning Narration off and making a decision pause the speaking clip; 404 effects and voice fall back with the game still playable. Playback events only, **no human listening** |
| Balance, fixtures, mock evaluation | unchanged: careful/quick 100% Guardian; fixture hash `f373fe18…` unchanged; mock 51.2% in-set, 92.9% abstention (fails thresholds as expected for a mock) |

## Defects found in this round and fixed
1. Supplied cloak portraits are painted to the canvas edge and ended in a hard vertical line on the door, crack and reveal. Fix: a horizontal edge-fade mask on `.img-figure` (`src/styles/manor.css`). Before and after captures are in `verification/screens/guests-before/` and `verification/screens/guests/`. These folders are not committed.
2. Stale browser-voice fallback: pausing a voice clip whose `play()` was still pending rejected it, and the catch spoke the cancelled line through speech synthesis; `error` plus rejection could also speak it twice. Fix: the fallback runs at most once and only for the current line (`src/ui/app.ts`), with a regression test.
3. The tension heartbeat (part of the Music bed) went silent with Music on and Sound off after the effect gate was added. Fix: a recorded heartbeat plays when Sound is on, otherwise the synthesized one (`src/ui/audio.ts`), with a regression test.
4. The Firefox runner assumed the SVG figure and crashed with the supplied portraits (verification script only).

Note: the full-page capture of the Fallen ending shows a horizontal band at the viewport height (860 px), where the `position: fixed` backdrop and vignette end. A scrolled viewport-sized capture of a long page in the same dark state shows no band, so it is most likely a full-page screenshot artifact. It was not confirmed on the Fallen ending in a scrolled viewport.

## Not done
Human listening and casting review; screen readers; Safari (remote automation still disabled); phones; real zoom; real provider; Docker build (no runtime); deployment. `/favicon.ico` returns 404 (cosmetic, pre-existing, not changed).


# Competition excellence sprint: 2026-11-30 (local EET)

Spec: `.kiro/specs/competition-excellence/`. Evidence: `docs/competition/`. Baseline `84f5e24`.

| Check | Result |
|---|---|
| `npm run typecheck`, `npx vitest run` | clean; **212 tests** in 14 files passed (193 before; +15 in `tests/memory.test.ts`, +4 in `tests/properties.test.ts`) |
| Build | JS 150.28 kB (48.40 kB gzip), CSS 27.79 kB, server 15,203 B |
| Chrome 158 `verify:browser` (dev and production build) | 53/53; axe 0 violations; lowest rendered contrast 5.05:1 (hint); Grimoire lowest 7.09:1 after darkening page titles (it measured 4.57:1 before that fix) |
| `verify:audio` (production build) | 13/13 (playback events only; no human listening) |
| `verify:stress` (new, production build) | 8/8: rapid decision and "Next guest" presses, interrupted animations, audio toggles, resizing 390 to 1360 px, keyboard-only decision, reload mid-night |
| Firefox 161 | 7/7 |
| `audit:scenarios` (new) | 0 errors, 10 warnings: letter channel always honest (2), "charmer" voice always impostor (4), "elder" voice always honest (2), Mistress Wren has no ambiguous clue, 5 tells with a single carrier, "Borrowed authority" only by call |
| Balance | careful, quick, suspicious-of-everyone and trust-everyone unchanged; reader Fallen 26% → 23% |
| Memory measurement (2000 seeded nights) | first admitted impostor answered tonight 2000/2000, by another channel 2000/2000, swap needed 116, mean 3.89 guests later |
| Fixtures | hash `f373fe18…` unchanged; mock 51.2% / 92.9% |
| Viewports (seals above the fold) | 1024×700, 1280×720, 1360×860, 1440×900, 1920×1080 yes; 900×700 3 px below; phones: after the conversation by design |

## Defects found and fixed this sprint
1. The Manor's memory text on the door gave away the verdict (honest or tell). It now appears only on the reveal.
2. The first in-night answer would have claimed swaps that hadn't happened. Existing carriers are now checked first, and the wording is accurate.
3. Answers changed channel only 71% of the time; the new preference order gives 100%.
4. The haunting counted tells instead of separate wrong decisions.
5. The desktop door layout collapsed after the column change (grid-area inside a nested grid).
6. Grimoire page-title contrast dropped to 4.57:1. The titles were darkened.
7. The property generator was too weak to break the swap cap. Trusting players were added.
8. **Pre-existing:** a double-click on "Next guest" ended the night after one guest. Fixed with a jsdom regression test and covered by `verify:stress`.

## Not done
No human playtest, listening or screen reader. Safari not run. No real provider. No deployment.


# Final product closure: 2026-11-30 (local EET)

Baseline `906a87d`. Spec additions R8 to R11 in `.kiro/specs/competition-excellence/`.

| Check | Result |
|---|---|
| Typecheck, `npx vitest run` | clean; **215 tests** in 14 files (+3: demo seed, readiness probe, detuned ambience) |
| Build | JS 151.30 kB (48.78 kB gzip), CSS 27.79 kB, server 15,203 B |
| Chrome 158 `verify:browser`, two full runs (dev and production build) | **54/54 both times** (new: "no provider configured: typed questions are off"); lowest contrast 5.05 and 5.14 (hint) |
| `verify:audio`, two runs on the production build | **14/14 both times** (new: the hall ambience continues detuned, rate 0.92 at uneasy) |
| `verify:stress` | 8/8 |
| Firefox 161 | 7/7 |
| `verify:mutants` (new) | M1, M2 and M4 caught; M3 equivalent (honest guests carry no tells); `night.ts` restored byte for byte |
| `audit:scenarios` | 0 errors, **9 warnings** (the letter-channel bias is gone; the two voice biases wait for approved recordings) |
| Balance | unchanged from the sprint |
| `demo:memory` (seed 1) | Graves (text message) to Coupon (**sealed letter**); the reveal names both |
| Demo build (`VITE_DEMO_SEED=1`) | `?seed=1` gives Sexton Graves first in 3 of 3 visits, and the full sequence plays with no page errors. The production build ignores `?seed` (first guests varied; `get("seed")` is not in its bundle) |
| Fixtures, mock | hash `f373fe18…` unchanged; 51.2% / 92.9% |
| Assets | `--deep` 0 errors; `--public` 718 errors (gate closed, as intended); `publication:candidate` refuses (exit 1) |
| Secret scan (tracked files) | 0 key-pattern matches; no env, database, demo-build or `local-data` files in git |

## Found and fixed in this round
1. **Letters were always honest.** Madame Coupon now arrives by sealed letter. Only her missive changed; her recorded lines already fit.
2. **The interpreter was shown as ready when none was configured.** This happened on the production server without a provider and on static hosting, and the demo build exposed it. `proxyReady()` now asks `/readyz` first.
3. **The ambience cut from the recorded hall to a synthesized drone at 3 candles.** The hall now continues, detuned, through every state.
4. **Verification false positive: voice overlap.** The check judged overlap from `pause` event timestamps, which can arrive late. It now reads element state when a clip starts. An injected real overlap (no `pause()`) failed it.
5. **Verification false positive: contrast.** The dotted underline of Mistress Wren's two-line From clue was counted as background (3.86:1). Decorations are now hidden with the glyphs. On the same night (seed 3) the result was 5.18:1.

## Not done
- **Live interpreter:** the OpenAI/Gemini integration addendum was not received, so there was no integration and no paid evaluation.
- **Voice recasts and ambience loops:** awaiting approval.
- **No human checks:** no listening, playtest or screen reader.
- **Not run:** Safari, deployment and the public repository.

## Audiovisual decision round (2026-12-02, Kiro)
| Check | Observed |
|---|---|
| `npm run typecheck`, `npx vitest run` | clean; 219 tests (new `tests/release.test.ts`, 4) |
| `npm run build`, `build:server` | clean; JS 151.51 kB (48.87 kB gzip) |
| Chrome 158 `verify:browser` | 54/54 on dev and on a mock-mode production build (`/tmp/dist-mock`, port 5178). The proxy-mode production server cannot run the main suite without a provider (typed questions are off by design) |
| `verify:audio` | dev 15/15 (new: the public set plays `sfx-public/` knock, creak, crack, fall and bell; 0 requests to the restricted folder); production 14/14 (public check skipped: production ignores `?audio=public`) |
| `verify:stress`, Firefox 161 `firefox-verify` | 8/8; 7/7 |
| `verify:mutants`, `audit:scenarios`, `balance`, `demo:memory`, `test:content`, `fixtures:verify` | 3 of 4 caught (M3 equivalent); 0 errors, 9 warnings; unchanged; unchanged; 12/12; 5/5, fixture SHA-256 `f373fe18…a64c3` unchanged |
| `assets:check --deep` | 0 errors |
| `check-static` | private `dist` exit 1 (12 restricted); restricted file renamed `.bin` exit 1; `sfx-public` exit 0 |
| `publication:stage` / `publication:candidate` | 701 errors, all `[provenance]` approval or redistribution; 0 restricted; builder refuses (exit 1), existing candidate untouched |
| Ending PoC the ending-film proof-of-concept checker (kept private) | Chrome 158 22/22, Firefox 161 22/22; all six MP4s decode in Chrome |
| Secret scan (changed and new files) | 0 matches |

Not done: human listening, Safari, phones, screen reader, improved procedural synthesis, wiring the cinematics into the game.

## Composite soundtrack PoC (2026-12-02, Kiro)
| Check | Observed |
|---|---|
| `node scripts/render-soundtrack.mjs` | 102 s; 4 states × composite and fully original; −24.0 to −25.5 LUFS; highest true peak −6.7 dBTP; hall layer 7.6 to 8.5 LU below the mix; PCM seams below the 99.9th percentile of the loop's own curvature |
| the soundtrack proof-of-concept checker (kept private) Chrome 158 / Firefox 161 | 31/31 each. The first Chrome run failed 8 of 16 whole-file seam checks (resampling and codec edge effects); fixed with 1 s wrap-around padding and Web Audio loop points; loop jump within −31 to −120 dB of continuous playback |
| the ending-film proof-of-concept checker (kept private) after the driver refactor | Chrome 22/22, Firefox 22/22 |
| typecheck, vitest, `publication:candidate` | clean; 219 tests; refuses (exit 1), gate unchanged |

Not done: listening, Safari, phones, integration into the game, the act cue over narration.

## Soundtrack integration (2026-12-02, Kiro)
| Check | Observed |
|---|---|
| `node scripts/render-soundtrack.mjs --release` | 84 s; run with `public/assets/sfx/ambient_warm.mp3` moved away (no ElevenLabs input needed); two runs byte-identical; −24.0 to −25.5 LUFS, highest true peak −6.4 dBTP; 8 files 5.6 MB |
| typecheck, `npx vitest run` | clean; 234 tests (new `tests/soundtrack.test.ts`, 12; `tests/release.test.ts` +3) |
| `npm run build`, `build:server` | clean; JS 154.81 kB (50.02 kB gzip) |
| Chrome 158 `verify:audio` | dev 29/29, production 28/28 (public-set check needs dev). New: soundtrack loop points, no hall clip, no doubled heartbeat, network (current loop plus next state, 1.42 MB Opus), crossfade to the state's loop with at most 2 live loops, all 8 Music/Sound/Narration combinations, Music off within 0.6 s and rapid toggling leaving 1 loop, undecodable Opus falls back to MP3, missing soundtrack falls back with the heartbeat under Music alone (6 heartbeat writes, Sound off) |
| Release-file seams in browsers | Chrome 158: −37.3 to −120 dB; Firefox 161: −36.5 to −120 dB (Firefox MP3 decodes 50.039 s; padding outside the loop) |
| Firefox 161 `firefox-verify` | 8/8 (new: soundtrack loop points and Music off) |
| `verify:browser` | 54/54 dev, 54/54 mock-mode production build |
| `verify:stress` (production) | 8/8 |
| `verify:mutants`, `audit:scenarios`, `balance`, `demo:memory`, `test:content`, `fixtures:verify`, fixture SHA | 3 of 4 caught (M3 equivalent); 0 errors, 9 warnings; unchanged; unchanged; pass; pass; `f373fe18…` unchanged. `src/domain` untouched |
| `assets:check --deep` | 0 errors |
| `publication:stage` / `publication:candidate` | 709 errors, all `[provenance]` (8 are the soundtrack, "not yet approved"); 0 restricted or derived files staged; builder refuses (exit 1) |
| Public-style static build (public assets without `sfx/`, CC0 set as `sfx/`) | `check-static` exit 0 (368 files, 37 hashes); soundtrack plays with loop points 1 to 49; only `/assets/music/` and CC0 effects requested; no errors |
| `check-static` private `dist` / composite folder | exit 1 / exit 1, as designed |

Not done: human listening (soundtrack quality is unverified), Safari, phones.

## Gemini adapter (2026-12-03, Kiro; no Google calls made)
| Check | Observed |
|---|---|
| typecheck, `npx vitest run` | clean; 251 tests (new `tests/gemini.test.ts`, 16: request shape, header key, LOW thinking, no tools, schema, response parsing, blocked → abstain, truncation, 429/404/403/5xx mapping, validation, timeout, token budget, env selection incl. MINIMAL rejected, readyz without key, logs without player text, retired model → not ready, quota → circuit) |
| Dry run: production server → local fake Gemini (`GEMINI_API_BASE`) | `gemini:check` exit 0; `/readyz` shows provider and model, no key; `eval:intent` refuses without `--authorized-paid-run` (exit 3); with it, 300 requests, token and cost lines printed; 303 log lines with 0 matches for player text or the key. The accuracy figures of this run are meaningless (the fake always answers one intent) |
| `eval:intent --mock` | unchanged: 51.2% / 92.9% / 1.7% (mock, not a provider) |
| Fixtures | SHA-256 `f373fe18…` unchanged; fixtures, `src/domain` and `src/content` untouched |
| Browser bundle | no Gemini endpoint, header or prompt in `dist/assets/index-*.js` |
| `verify:browser` (dev, production with no provider), `verify:stress` | 58/58; 8/8 |
| `publication:candidate` | refuses (exit 1), gate unchanged |

Not done: availability on the maintainer's Gemini account, the paid fixture evaluation (accuracy, abstention, high-confidence errors, real latency, real token use), Firefox re-run.

## ElevenLabs effects archived (2026-12-03, Kiro)
| Check | Observed |
|---|---|
| Archive | 12 files moved; SHA-256 identical before and after; git-ignored |
| typecheck, vitest | clean; 251 tests (release tests rewritten for the archive layout) |
| `check-static dist` (normal build) | exit 0, 379 files, 37 hashes (before: exit 1, 12 restricted) |
| `verify:audio` dev / production | 28/28 each; new: the 5 served effects hash-checked, the 7 archived-only names not served |
| `verify:browser`, `verify:stress`, Firefox | 58/58, 8/8, 8/8 |
| `assets:check`, `publication:stage`, `publication:candidate` | 0 errors; 0 restricted staged; refuses (approvals) |

## Vercel (2026-12-03, Kiro; local simulation of the built output, no Vercel or Google calls)
| Check | Observed |
|---|---|
| `node scripts/vercel-build.mjs` refusals | private repository exit 1; `VITE_INTENT_MODE=mock` exit 1; local-verify override with `VERCEL=1` exit 1 |
| Local-verify build | `.vercel/output`: static 46 MB, function 33 KB, 6 routes; `check-static` 379 files, 0 restricted; no Gemini code in the browser bundle |
| Modes (`scripts/vercel-local.mjs`) | no key: `/api/intent` 503, `/readyz` not ready; key without store: not ready with the reason; key, store and salt: 200 live answer, `limiter` and `budget` `redis` |
| Headers and routes | CSP and security headers on static files; immutable cache on hashed bundles; `/api/index` direct 404; archived effects 404 |
| Durability (two instances, one store) | per-client limit 3: 200 200 200 429 429 across instances; still 429 after a cold start; global token budget refuses on both instances once exceeded; store down: refused (fail closed), resumes when back |
| `scripts/vercel-verify.mjs` (Chrome 158) | 11/11: no key: typed off, 9 moves, authored reply; configured: LIVE interpreter; timeout: moves at 2,551 ms (the 2.5 s budget); retired model: moves at once, new games moves-only; quota: moves in 37 ms, 1 Google call only, circuit open; no page errors; logs carry no player text or key |
| `verify:browser` against the unconfigured Vercel output | 58/58 |
| Unit tests | 258 (new `tests/vercel.test.ts`, 7) |
| Fly.io path | `build:server`, SQLite limiter, `verify:stress` 8/8; Dockerfile and `fly.toml` unchanged |
| `publication:stage` | 0 restricted staged; secret scan now also matches Google API keys |

A first test order masked two cases: the quota case opened the circuit, so the timeout and retired-model steps never reached the fake provider. The check now runs the quota case on a fresh instance. Not done: a real Vercel deployment, Upstash itself, Safari.

## Review fixes and OpenAI option (2026-12-03, Kiro; no OpenAI, Google or Vercel calls)
| Check | Observed |
|---|---|
| Independent review (sub-agent, `59384da..fef7643`) | No credential leak, fail-open path or Fly regression. Medium: billed failures not counted; denied clients consuming the global limit on Vercel. Low: `/readyz` store reads, bad-key classification, untestable tests, weak build guard, undeclared esbuild, deadline, doc drift. All fixed except the Vercel-only assumptions, which still need the first preview |
| typecheck, vitest | clean; 270 tests (new `tests/openai.test.ts`, 8; new cases in the Gemini, Vercel and release tests) |
| Vercel output via `vercel-local.mjs` and the fakes | Gemini 11/11; OpenAI 11/11 (`/readyz`: openai, gpt-6-luna, effort none); no player text or key in the logs |
| Atomic limiter, two instances, one store (client 2 per minute, global 4 per minute) | client A: 200 200 then 6 × 429; then B 200 and C 200 (on the other instance) and D 429: A's denials did not consume the global allowance |
| `verify:browser` against the unconfigured Vercel output | 58/58 |
| `verify:audio` dev / production, Firefox, `verify:stress` | 28/28 / 28/28 (after the Settings-menu fix), 8/8, 8/8 |

## Clean release candidate, approved assets only (2026-12-03, Kiro)
| Check | Observed |
|---|---|
| Vercel build of the private repository (maintainer's attempt, commit `ebfdef6`) | Refused by `vercel-build.mjs`: "not the public release candidate". The safeguard worked; nothing deployed |
| `npm run publication:candidate:approved-only` (new `--omit-unapproved`) | exit 0; 370 unapproved generated assets left out (none approved yet); gate 0 errors; 0 restricted; no unexpected private references; `OMITTED_FROM_RELEASE.md` written |
| In a copy of the candidate | typecheck clean; 270 tests (one Vercel-build test made candidate-aware); `vercel-build.mjs` in true candidate mode: gate 0 errors, `check-static` 0 restricted, `.vercel/output` written |
| Candidate output in `vercel-local.mjs`, no key | `/readyz` not configured; 9 moves, typed questions off; a full 10-guest night to "The Survivor" with code-drawn art; no page errors; no failed requests |

## Full release candidate with the maintainer's approvals (2026-12-03, Kiro)
| Check | Observed |
|---|---|
| Approvals recorded (`PROVENANCE.csv`) | 365 rows approved by the maintainer: 48 artwork, 299 voice, 8 videos, 4 soundtrack rows (8 files), 6 sound-effect rows; the 12 archived ElevenLabs effects stay "no" |
| `npm run publication:candidate` | exit 0; 48 images, 299 voice lines, 5 effects, 8 soundtrack files, 8 videos; gate 0 errors; 0 restricted; no private references; no secrets. Two scan false positives fixed first: a forbidden private name matched random bytes inside two MP4s (videos now skip the text scan, like images and audio), and the 1.5 MB per-file guard now allows video up to 4 MB |
| In a copy of the candidate | typecheck clean; 270 tests; `vercel-build.mjs` (candidate mode): gate 0 errors, `check-static` 377 files and 0 restricted, output written |
| Candidate served by `vercel-local.mjs`, no key | `verify:browser` 58/58; `verify:audio` 28/28; video and voice served; archived effects 404 |

## Live Vercel deployment (2026-12-04, observed from outside by Kiro)
| Check | Observed |
|---|---|
| `GET /` | 200 |
| `/readyz` (09:23 UTC) | `upstreamConfigured: true`; provider gemini, `gemini-3.5-flash-lite`, thinking `minimal`, max 512; `limiter` and `budget` `redis`; token budget 1,000,000 per day; `modelAvailable: "unknown"` |
| First live questions (maintainer, in the game) | `gemini-3.8-flash` (low): 1 request, `timeout`, moves shown. `gemini-3.5-flash-lite` (minimal): 1 request, ok, 474 tokens (443 / 31 / 0) |
| Without configuration (first deploy) | `/api/intent` 503 `not_configured`; nine moves; `/readyz` named the missing Upstash, then the missing salt |
| Headers and files | CSP, HSTS and nosniff present; `/assets/music/manor_warm.ogg` 200 `audio/ogg`; archived effect 404 |
| Origin check | POST from another origin: 403 |

Not measured: response times, fixture accuracy on the live model, a phone session.

## Final public repository cleanup and squash (2026-12-04, Kiro)
| Check | Observed |
|---|---|
| Excluded from the public pipeline (13 files) | internal checklists (`MANUAL_ACCEPTANCE`, `RELEASE_CHECKLIST`); superseded drafts (`DEMO_SCRIPT`, concept selection); internal plans (demo capture, playtest protocol); asset handoff; date-corrections record; proof-of-concept scripts and their browser driver; the private publication pipeline. Private-only package scripts removed. Earlier: the licensing review, the Devpost draft, the disclosure draft and Python caches |
| Outdated statements fixed at source | `DEPLOYMENT.md` (live status, Gemini in production, Vercel assumptions confirmed, custom-provider section); `INTENT_RECOGNITION_REQUIREMENTS.md` status; `PROVENANCE.md` final counts and approvals; public steering links; README production model |
| Links | all relative Markdown links resolve; builder: no references to missing files |
| Placeholders | none (one dated steering line records its own resolution) |
| Provider disclosure | README, disclosure, `DEPLOYMENT.md` and the requirements all state Gemini `gemini-3.5-flash-lite` (minimal) in production; the live `/readyz` agrees |
| Scans | asset gate 0 errors; 0 restricted (37 hashes); no private references, secrets or env files; licence AGPL-3.0 verified |
| In a copy of the final candidate | typecheck clean; 271 tests; `npm run build` (no credentials) and `vercel-build.mjs` (candidate mode) pass |
| Built output, `vercel-local.mjs` and fakes | without a key: `verify:browser` 58/58, `verify:audio` 28/28; with credentials, both the production settings (Flash-Lite, minimal) and the code defaults: `vercel-verify` 11/11 each. A first run failed 4 checks because the fake provider only accepted `low` thinking (fixed in the fake) |
| Squash and force-push | lease on `5480845`; one commit `d2aa664`; tree = the verified candidate; no forks, no other branches or tags |
| Vercel | GitHub status "Vercel: Deployment has completed" for `d2aa664`. Live: page 200, bundle 200, `/healthz` fresh instance, `/readyz` configured (flash-lite, minimal, redis), video 200, archived effect 404, cross-origin 403 |
