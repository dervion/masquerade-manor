# kiro contributions

> Public copy: names of private upstream folders are redacted. Nothing from them is included in this repository.

Role: Primary implementation. No Kiroween repository contributions recorded yet. Append actual dated entries using TEMPLATE.md; do not claim upstream work as new work here.

## 2026-11-29 — Scope steering and concept assessment
- Agent and model/version (only if known): Kiro (IDE); model selected dynamically, version unknown.
- Role, authorization and scope: Discovery and planning only, under the maintainer's narrower scope for dervion/kiroween2026. No implementation authorized.
- Branch, starting commit, resulting commit/PR or subject: main, e5d5207; local commit only, not pushed.
- Actual work and changed paths: Initialized local clone of origin/main. Read README, AGENTS.md, .kiro/steering, SHORTLIST, STATUS, RISK_REGISTER, JUDGE_GUIDANCE, RELEASE_GATES. Added .kiro/steering/scope.md. Appended this entry. Presented a concept assessment recommending "Masquerade Manor" (not yet approved by maintainer).
- Sources, reuse and attribution: Existing repository docs only. No upstream or provider material was opened (the private upstream folders were not read).
- Decisions and rationale: Existing steering references a shared pinned foundation, validator and model training; the maintainer's narrower scope applies prospectively and those files were left unedited. Intelligence features were left out of the proposed MVP.
- Commands/tests executed and observed outcomes: git ls-remote, git init/fetch/checkout (succeeded); git status showed a clean tree before these edits. No tests exist or were run.
- Failed, blocked or unrun checks: 2026 competition rules, category and single-app eligibility not verified.
- Evidence locations: .kiro/steering/scope.md; this file.
- Remaining risks/limitations: Concept not approved; eligibility (K-01) open.
- Handoff and next action: Maintainer to approve or reject the concept and confirm single-app eligibility; then draft the first spec under .kiro/specs/.

## 2026-11-29 — Final concept selection round and steering update
- Agent and model/version (only if known): Kiro (IDE); model selected dynamically, version unknown.
- Role, authorization and scope: Final bounded discovery, specification planning and steering updates for the single hackathon application, per maintainer instruction. No implementation.
- Branch, starting commit, resulting commit/PR or subject: main, 844b280; local commit only, not pushed.
- Actual work and changed paths: Fetched official rules (kiroween.devpost.com/rules) for categories and criteria. Added the concept selection (internal) and docs/service/INTENT_RECOGNITION_REQUIREMENTS.md. Rewrote .kiro/steering/project.md and evidence.md for single-application scope. Appended supersession notes to AGENTS.md, README.md, docs/submission/RELEASE_GATES.md, docs/project/STATUS.md, docs/project/RISK_REGISTER.md. Earlier text in those files was preserved.
- Sources, reuse and attribution: Repository docs and the official rules page. No provider material accessed.
- Decisions and rationale: Recommended Masquerade Manor (revised) for Costume Contest. External intelligence limited to intent recognition (required) and speech synthesis (optional); mistake patterns kept deterministic. Scores in the concept selection (internal) are my estimates.
- Commands/tests executed and observed outcomes: Fetched the rules page (the Frankenstein query returned HTTP 403, the other returned the full text). No code or tests exist yet.
- Failed, blocked or unrun checks: Submission period dates and deadline not found in the fetched text. External service not arranged. Two-app removal not cross-checked against any Devpost submission form.
- Evidence locations: the concept selection (internal); docs/service/INTENT_RECOGNITION_REQUIREMENTS.md; .kiro/steering/.
- Remaining risks/limitations: See K-10 to K-13 in the risk register.
- Handoff and next action: Maintainer approval of the concept, service arrangement and deployment policy; then spec and slice.

## 2026-11-29 — First vertical slice: Masquerade Manor
- Agent and model/version (only if known): Kiro (IDE); model selected dynamically, version unknown.
- Role, authorization and scope: Primary implementation under maintainer approval of Masquerade Manor (Costume Contest). Local work only: no push, deployment, publication or paid service use.
- Branch, starting commit, resulting commit/PR or subject: main, 01b21d0; local commit only.
- Actual work and changed paths: Wrote .kiro/specs/masquerade-manor/{requirements,design,tasks}.md and .kiro/hooks/validate-content.kiro.hook. Implemented src/domain, src/content (3 scenarios), src/services/intent (interface, labeled mock, HTTP adapter, parser), server/ (rate-limited proxy, Node adapter, Vite plugin), src/ui (screens, SVG masks, synthesized sound), src/styles, tests/ (5 files). Added README, .env.example, docs/submission/DEVELOPMENT_DISCLOSURE.md.
- Sources, reuse and attribution: Written in this session. Dependencies: Vite, TypeScript, Vitest, jsdom (dev). No pre-existing application code reused. The private upstream folders were not opened.
- Decisions and rationale: Correctness stays deterministic; the external service only maps typed text to one of nine moves, with button fallback. Mistake patterns use authored tell tags, not a classifier. Mock is labeled in the UI.
- Commands/tests executed and observed outcomes: `npm test` 55 tests passed in 5 files; `npm run typecheck` clean; `npm run build` succeeded. Headless Chrome (playwright-core installed outside the repo in /tmp) screenshots at 1360 px and 390 px. This found a real bug (reveal timers cleared by mount()), fixed and covered by a test. Earlier in the session two defects were caught by tests (mock regex missing "gift cards", genuine-guest rule on 1-guest nights).
- Failed, blocked or unrun checks: No real intent service exists, so the HTTP adapter and proxy were tested only against fake fetch. No screen reader, keyboard-only manual pass, audio listening test or real-device test. The Kiro hook file format was not confirmed to fire in the IDE. Credit usage is not visible to Kiro and was not measured.
- Evidence locations: tests/, .kiro/specs/masquerade-manor/, docs/submission/DEVELOPMENT_DISCLOSURE.md.
- Remaining risks/limitations: 3 of ~25 scenarios authored; visual polish pass, sound design and accessibility audit pending; deployment and a durable rate limiter need maintainer approval; license not chosen.
- Handoff and next action: Maintainer review of the slice and the disclosure draft; then author remaining scenarios (T10) and polish.

## 2026-11-30 — Full game, asset pipeline, verification and publication candidate
- Agent and model/version (only if known): Kiro (IDE); model selected dynamically, version unknown.
- Role, authorization and scope: Primary implementation under the maintainer's direction (full game, art and audio pipeline, verification, publication preparation). Local commits only. No push, publication, deployment, paid service or provider-side work.
- Branch, starting commit, resulting commit/PR or subject: main, from a18b90e; local commits 9ff1ab4, ace7f0c, 033ee57 and the final commit of this entry.
- Actual work and changed paths: 22 new scenarios (src/content/scenarios, 25 total) with difficulty and voice cast (src/content/voices.json); ten-guest night, acts, patience, endings (src/domain/night.ts, endings.ts); balanced, explainable adaptive selection (adaptive.ts); Grimoire records and explanation (progress.ts); UI rewrite (src/ui/app.ts, art/ending.ts, audio.ts v2, manor.css); asset loader and manifests (src/assets, scripts/gen-manifests.mjs, scripts/build-asset-manifest.mjs, docs/assets/*); interpreter status labelling; frozen fixtures and evaluation harness (tests/fixtures, src/eval, scripts/eval-intent.ts, docs/service/FIXTURES.md); proxy rate-limit env settings; browser verification (scripts/browser-verify.mjs); publication candidate builder and manifest (scripts/build-publication-candidate.mjs, docs/submission/*); spec and task updates; two hooks.
- Sources, reuse and attribution: Written in this session. Dev dependencies added: playwright-core. The private upstream folders were not opened.
- Decisions and rationale: Evidence, not appearance, decides every encounter: honest guests carry ambiguous and reassuring clues, and a test enforces it. Adaptation uses only in-game counts and is explained in the Grimoire. The mock was not tuned to the frozen fixtures. Generated assets are optional with silent fallback so the game never depends on them. Publication uses an allowlist candidate rather than rewriting history.
- Commands/tests executed and observed outcomes: npm test 117 passed in 8 files; typecheck clean; build succeeded (138.6 kB, 44.4 kB gzip); scripts/browser-verify.mjs 39 of 39 passed in Chrome; clean-copy `npm ci` + test + build passed in publication-candidate/; production preview with a local fake upstream confirmed credential isolation, validation, 413, 405 and rate limiting; eval:intent --mock scored 51.2% in-set, 92.9% abstention, 1.7% confident-wrong. Defects found and fixed are listed in docs/project/VERIFICATION.md.
- Failed, blocked or unrun checks: Not run: screen-reader tests, manual keyboard play by a person, listening to audio, real devices or other browsers, real provider evaluation, deployment, load testing. Credit usage is not visible to Kiro and was not measured.
- Evidence locations: docs/project/VERIFICATION.md; verification/browser-report.json; verification/publication-scan.json; docs/service/FIXTURES.md; docs/submission/PUBLICATION_MANIFEST.md.
- Remaining risks/limitations: See K-14 to K-18. Licence holder placeholder in the candidate LICENSE.
- Handoff and next action: Maintainer to arrange the provider, generate assets from docs/assets/, choose the publication strategy and copyright holder, and approve deployment; then run the frozen fixtures against the real endpoint and integrate assets.

## 2026-11-29 — Correction of dates in earlier entries
- Agent and model/version (only if known): Kiro (IDE); model selected dynamically, version unknown.
- Role, authorization and scope: Record keeping, at the maintainer's request.
- Actual work and changed paths: The entry above titled "2026-11-30 — Full game, asset pipeline, verification and publication candidate" describes work done on **2026-11-29** (system clock and git commit timestamps agree). It is left unchanged. Read its date as 2026-11-29. The same label error appears in other documents for every location, the old and new value and the method. A progress report also stated 21 P1 graphics assets; the manifest has 18.
- Evidence locations: the date-corrections record (internal).
- Handoff and next action: none.

## 2026-11-29 — Release candidate preparation and production polish
- Agent and model/version (only if known): Kiro (IDE); model selected dynamically, version unknown.
- Role, authorization and scope: Production quality, asset intake, accessibility, reliability, deployment preparation and submission materials, with gameplay scope frozen. No feature additions, no provider-side work, no publishing, deployment or spending.
- Branch, starting commit, resulting commit/PR or subject: main, from 132e78d; local commits 76fb9bb and the commit of this entry.
- Actual work and changed paths: date corrections (the date-corrections record (internal) and markers); asset intake (src/tools/intake.ts, scripts/asset-intake.ts, docs/assets/asset-spec.json); balance simulation and content change for the 8 difficulty-3 guests (src/tools/balance.ts, scripts/balance-sim.ts, src/content/scenarios); where-to-find feedback (src/domain/hints.ts); accessibility fixes (src/styles/manor.css, src/ui/app.ts); Firefox and extended Chrome verification (scripts/firefox-verify.mjs, scripts/browser-verify.mjs); production server and durable limiter (server/prod.ts, server/limiter.ts, Dockerfile, deploy/fly.toml, docs/deploy/DEPLOYMENT.md); tests (balance, audio, intake, prod); submission documents (docs/submission/*); publication builder update.
- Sources, reuse and attribution: Written in this session. Dev dependency added: axe-core (MPL-2.0). Pricing for the deployment comparison fetched from docs.fly.io and developers.cloudflare.com on 2026-11-29; render.com pricing did not load and is not used.
- Decisions and rationale: fixed balance by moving evidence, not by changing verdicts or adding systems; recommended a single always-on Fly.io machine because it runs the exact server that was verified; left Safari untested rather than changing a system setting; kept the steering file unedited in the public candidate as evidence.
- Commands/tests executed and observed outcomes: see docs/project/VERIFICATION.md (release candidate section): 187 tests twice, 53/53 Chrome against dev and production builds, 7/7 Firefox, balance over 500 nights per strategy, SQLite limiter across a real restart, candidate clean install, tests and builds.
- Failed, blocked or unrun checks: Safari (remote automation disabled); screen readers; manual keyboard and audio listening; phones and Windows; real zoom; Docker build; any deployment; real provider. Credit usage not visible to Kiro.
- Evidence locations: docs/project/VERIFICATION.md, docs/project/BALANCE.md, verification/*.json, docs/deploy/DEPLOYMENT.md, docs/submission/.
- Remaining risks/limitations: single-machine limiter (do not scale out); provider identity and relationship still to be disclosed; hooks not confirmed to fire.
- Handoff and next action: maintainer runs the maintainer's manual acceptance session (internal), supplies assets and the provider endpoint, sets the licence holder, approves repository creation and deployment.

## 2026-11-29 — Release candidate freeze: sync, public steering, asset handoff
- Agent and model/version (only if known): Kiro (IDE); model selected dynamically, version unknown.
- Role, authorization and scope: Synchronisation check, publication-candidate preparation and the P1 asset handoff, under the release-candidate freeze. No feature work.
- Branch, starting commit, resulting commit/PR or subject: main, a1ba0f8 (already pushed); this entry's commit is local.
- Actual work and changed paths: confirmed clean tree, local and remote both a1ba0f8, repository visibility PRIVATE (gh), dervion/masquerade-manor not present. Added public steering copies (docs/submission/public-steering/) that the candidate builder places in .kiro/steering of the candidate; the original steering files are unchanged. Set the draft licence holder to Mark Arevada (to be confirmed). Added a link check and fixed a false licence-placeholder warning in scripts/build-publication-candidate.mjs. Wrote the asset production handoff (internal) from the existing manifests. Added provider-authentication and readiness sections to docs/deploy/DEPLOYMENT.md and the Safari plan to the maintainer's manual acceptance session (internal).
- Decisions and rationale: did not fix the sound-effect playback gap (found while checking the handoff) because of the stop condition; it is flagged in the handoff and below.
- Commands/tests executed and observed outcomes: candidate rebuilt: 130 files, no unexpected private references, no secrets, no missing file references; clean install of the candidate: 187 tests passed.
- Failed, blocked or unrun checks: Docker build, Safari, deployment, real provider, assets (none supplied).
- Remaining risks/limitations: supplied sound effects would not play until the gap is fixed. git author name is "Mark Benronnery Arevada" while the licence draft says "Mark Arevada"; the maintainer should confirm the exact name.
- Handoff and next action: maintainer actions listed in the final report.

## 2026-11-29 — Licensing direction recorded
- Agent and model/version (only if known): Kiro (IDE); model selected dynamically, version unknown.
- Role, authorization and scope: Record keeping only, at the maintainer's request. No licence activated, nothing published, no implementation.
- Actual work and changed paths: added docs/submission/LICENSING_DIRECTION.md (hybrid model, proposed AGPL-3.0 for the Hackathon Edition, copyright holder Mark Benronnery Arevada, exclusions). The MIT draft and candidate are unchanged until activation.
- Handoff and next action: maintainer to authorise activation and the steps listed in that file.

## 2026-11-29 — AGPL-3.0-only publication candidate prepared
- Agent and model/version (only if known): Kiro (IDE); model selected dynamically, version unknown.
- Role, authorization and scope: Administrative licensing preparation, as authorised. Gameplay and architecture unchanged. The one UI addition is the required source-code link. Nothing published or distributed.
- Branch, starting commit, resulting commit/PR or subject: main, from 2482345; one local commit, pushed with 2482345.
- Actual work and changed paths: legal/AGPL-3.0.txt (official text), legal/NOTICE, legal/CONTRIBUTING.md; src/config.ts, src/main.ts, src/ui/app.ts, src/styles/manor.css (source link); tests/ui.test.ts; scripts/build-publication-candidate.mjs (AGPL LICENSE with hash check, NOTICE, CONTRIBUTING, SPDX headers, package.json metadata, stale-MIT check); scripts/browser-verify.mjs (link included in contrast check); README, Devpost draft, demo script, release checklist, provenance notes, publication manifest, licensing direction.
- Commands/tests executed and observed outcomes: 188 tests passed; candidate rebuilt (139 files, unmodified AGPL text, 55 SPDX headers, no stale MIT statements, no secrets, no missing references); clean install of the candidate: 188 tests, build and server build pass; Chrome suite 53/53 including contrast and axe on the new link; bundle provenance checked with a source map and an esbuild metafile.
- Failed, blocked or unrun checks: GitHub licence detection (repository not created). No legal review.
- Remaining risks/limitations: see "Unresolved rights issues" in docs/submission/LICENSING_DIRECTION.md.
- Handoff and next action: stop. Maintainer approval needed for activation and publication.

## 2026-11-30 — Final integrated release candidate verification (local EET; 2026-11-29 UTC)
- Agent and model/version (only if known): Kiro (IDE); model selected dynamically, version unknown.
- Role, authorization and scope: Verification of Codex's integration of the maintainer-supplied art and audio. Only necessary integration and presentation fixes, then a local commit. Gameplay, architecture, fixtures and thresholds were frozen and are unchanged. Nothing was pushed, published or deployed, and no paid usage occurred.
- Branch, starting commit, resulting commit/PR or subject: main, from `4a827b2` (local equal to remote, clean tree, repository PRIVATE); one local commit, not pushed.
- Actual work and changed paths: `src/styles/manor.css` (edge fade on image figures); `src/ui/app.ts` (voice fallback at most once and never for a cancelled line); `src/ui/audio.ts` (heartbeat kept with Music on and Sound off); `tests/audio.test.ts` (2 regression tests, each confirmed to fail without its fix); `scripts/firefox-verify.mjs` (accepts the image figure); new `scripts/audio-verify.mjs` with `npm run verify:audio` and `verification/audio-report.json`; publication allowlist adds the audio report. Docs: VERIFICATION.md, STATUS.md, RISK_REGISTER.md, the asset production handoff (internal), DEVELOPMENT_DISCLOSURE.md, the Devpost submission text, the release checklist (internal), the maintainer's manual acceptance session (internal), PUBLIC_README.md, PUBLICATION_MANIFEST.md. Reports `verification/browser-report.json` and `firefox-report.json` were regenerated.
- Sources, reuse and attribution: art from ChatGPT Images, supplied by the maintainer; audio from ElevenLabs, generated by Codex through the maintainer's account. Both are as recorded by Codex in PROVENANCE.csv and codex.md. Kiro generated no assets and did not edit Codex's log.
- Decisions and rationale: kept the honest reveal-face mapping. It matches the portraits and pronouns, including Codex's renames to Barbara, Mister Hollis and Mr Gable. Did not add a favicon (out of scope; noted). Did not set any approval or redistribution field. The builder's all-or-nothing gate was kept.
- Commands/tests executed and observed outcomes:
  - Typecheck clean; 193 tests passed. Build: JS 143.37 kB (45.97 kB gzip), server bundle 15,203 B.
  - Chrome 158: `verify:browser` 53/53 against dev and production, lowest contrast 5.14:1; `verify:audio` 13/13 against dev and production. Firefox 161: 7/7.
  - `assets:check --deep`: 0 errors, 361 warnings. `--public`: 718 errors, as intended. `publication:candidate` refused (exit 1).
  - Provenance: all 359 hashes match. Balance unchanged. Fixture hash `f373fe18…` unchanged. Mock eval 51.2% / 92.9%.
  - All 25 guests captured before and after the CSS fix.
- Failed, blocked or unrun checks: Safari (remote automation disabled), human listening, screen readers, phones, real zoom, real provider, Docker build, deployment. No public candidate with assets was built.
- Evidence locations: docs/project/VERIFICATION.md (2026-11-30 section), verification/*.json; screenshots in verification/screens/ (git-ignored, local only).
- Remaining risks/limitations: K-14 (listening; three ambience states and the heartbeat are synthesized), K-17 (redistribution of all 359 files, including isolated SFX distribution under ElevenLabs Exhibit 4), the favicon 404, and a possible full-page capture band on the Fallen ending.
- Handoff and next action: stop. The maintainer decides asset redistribution and public approval, runs the maintainer's manual acceptance session (internal), enables Safari automation if wanted, and authorises the push, repository creation and deployment.

## 2026-11-30 — Competition excellence sprint (local EET)
- **Agent and model/version (only if known):** Kiro (IDE); model selected dynamically, version unknown.
- **Role, authorization and scope:**
  - Competition audit plus bounded, reversible P0 improvements within the existing scope, as the maintainer authorised.
  - Gameplay rules, scoring, the honest share, the fixtures and the thresholds are unchanged.
  - No new dependencies, assets, paid generation, pushes, publishing or deployment.
- **Branch, starting commit, resulting commit/PR or subject:** main, from `84f5e24`; one local commit, not pushed.
- **Actual work and changed paths:**
  - New spec `.kiro/specs/competition-excellence/`.
  - Code: `src/domain/memory.ts` (new); `src/domain/night.ts` (in-night answers, structured memory); `src/domain/adaptive.ts` (`memoryFromHistory`); `src/domain/progress.ts` (found and last per tell, memory on encounters); `src/ui/app.ts` (memory on the reveal only, haunting, Grimoire statuses, verdict panel, first-guest guide, `continueNight` guard); `src/styles/manor.css`.
  - Tests: `tests/memory.test.ts`, `tests/properties.test.ts`, `tests/night.test.ts` (updated).
  - Scripts: `scripts/memory-demo.ts`, `scripts/audit-scenarios.ts`, `scripts/stress-verify.mjs`; `package.json` scripts `demo:memory`, `audit:scenarios`, `verify:stress`; publication allowlist.
  - Kiro: `.kiro/hooks/scenario-quality.kiro.hook`, `.kiro/steering/scenario-quality.md`.
  - Docs: `docs/competition/` (11 documents); updated `KIRO_WRITEUP.md`, the Devpost submission text, `PUBLIC_README.md`, the demo script (internal) (marked superseded), `VERIFICATION.md`, `STATUS.md`, `RISK_REGISTER.md`.
- **Sources, reuse and attribution:** competition facts from the AWS Japan blog summary of the official pages (the official pages returned 403). No code reuse.
- **Decisions and rationale:**
  - The memory is shown after the decision, so it never gives away the answer.
  - Existing carriers are used before swaps, and the wording never claims a swap that didn't happen.
  - Another channel is preferred, for learning transfer.
  - There is no judge-only or dev-only control; the demo uses real play.
  - The appearance-bias fixes were proposed, not made, because they need paid voices.
- **Commands/tests executed and observed outcomes:**
  - 212 tests; Chrome 53/53; audio 13/13; stress 8/8; Firefox 7/7; auditor 0 errors and 10 warnings; balance re-run; 2000-night memory measurement.
  - Mutation checks: 2 mutants killed after the generator fix; 1 equivalent mutant.
  - Viewport measurements; before and after screenshots.
- **Failed, blocked or unrun checks:** Safari; human playtest, listening and screen reader; real provider; deployment; hook firing in the IDE (instructions provided).
- **Evidence locations:** `docs/competition/`, `docs/project/VERIFICATION.md`, `verification/*.json`, `verification/screens/competition/` (local only).
- **Remaining risks/limitations:** see `docs/competition/FINAL_COMPETITION_READINESS.md`.
- **Handoff and next action:** maintainer decisions listed in the readiness document. Stop.

## 2026-11-30 — Final product closure (local EET)
- **Agent and model/version (only if known):** Kiro (IDE); model selected dynamically, version unknown.
- **Role, authorization and scope:**
  - Closure fixes within the frozen scope.
  - No new features, dependencies, media, paid calls, pushes, publishing or deployment.
- **Branch, starting commit, resulting commit/PR or subject:** main, from `906a87d`; one local commit, not pushed.
- **Actual work and changed paths:**
  - Content and app: `src/content/scenarios/reward-madame-coupon.json` (letter channel; missive only); `src/ui/audio.ts` (detuned hall ambience); `src/services/intent/index.ts` (`proxyReady`); `src/main.ts`; `src/config.ts` (`demoSeed`); `src/ui/app.ts` (demo seed).
  - Tests: `tests/audio.test.ts`, `tests/intent.test.ts`, `tests/memory.test.ts`.
  - Verification scripts: `scripts/audio-verify.mjs` (ambience check, state-based overlap); `scripts/browser-verify.mjs` (provider-configured fixture, the new no-provider check, decorations hidden in contrast measurement); new `scripts/mutation-check.mjs` (`npm run verify:mutants`).
  - Config: `.gitignore` (`dist-demo/`).
  - Docs: the redistribution inventory (kept private) (new); updated `docs/competition/*` (action sheet, demo plan, audiovisual review, Kiro evidence, plan, memory evidence), the maintainer's manual acceptance session (internal) (consolidated), `VERIFICATION.md`, `STATUS.md`, `RISK_REGISTER.md`; spec R8 to R11.
- **Sources, reuse and attribution:** existing project records only.
- **Decisions and rationale:**
  - The voice bias is not hidden by editing `guest.voice`; it needs real recordings, so a request was written.
  - No ambience was generated; the existing recording was reused.
  - The demo seed is limited to dev and demo builds, so the deployed game can't be steered.
  - The two verification false positives were fixed in the measurement, and each fix was shown to still catch a real fault.
- **Commands/tests executed and observed outcomes:** see `VERIFICATION.md`, "Final product closure".
- **Failed, blocked or unrun checks:**
  - Live AI integration: the addendum was not received.
  - Also unrun: Safari, human listening, playtest, screen reader, deployment.
- **Evidence locations:** `verification/*.json`; `verification/screens/competition/demo/` (local only).
- **Remaining risks/limitations:** see the action sheet.
- **Handoff and next action:** maintainer items 1, 7, 10, 11 and 16 in `docs/competition/FINAL_COMPETITION_READINESS.md`. Stop.

## 2026-11-30 — Sound-effects integration feasibility (ElevenLabs Exhibit 4)
- **Agent and model/version (only if known):** Kiro (IDE); model selected dynamically, version unknown.
- **Role, authorization and scope:** Feasibility review and one local proof of concept. No change to the production build, the gate, the approvals, the deployment, publishing or credits.
- **Branch, starting commit, resulting commit/PR or subject:** main, from `ca523cc`; one local commit.
- **Actual work and changed paths:**
  - the sound-effects licensing review (kept private) (new); a link from the redistribution inventory (kept private).
  - The PoC was rendered with local FFmpeg 9.1 into git-ignored `local-data/av-poc/`: Guardian ending WebM and MP4 (with and without narration), WebVTT captions, and a player page.
- **Sources, reuse and attribution:** ElevenCreative Terms, last updated 2026-10-09, fetched 2026-11-30. Existing project art, effects and narration. The music layer is an original FFmpeg sine chord.
- **Commands/tests executed and observed outcomes:**
  - ffprobe and afinfo inventory of the 12 files; render sizes and EBU R128 loudness.
  - Headless Chrome 158 test of the PoC page: playback, captions, keyboard skip and the Calm still, with no errors.
- **Failed, blocked or unrun checks:** PoC not tested in Firefox, Safari or on phones. No listening.
- **Decisions and rationale:**
  - Packaging (Approach A) was rejected because the files stay isolated.
  - Recommended: synthesized effects in the public build, plus optional narrated ending pieces.
  - Open questions for ElevenLabs are listed in the document.
- **Handoff and next action:** maintainer decision. Stop.

## 2026-12-02 — Audiovisual decision: public sound set and ending cinematics PoC
- **Agent and model/version (only if known):** Kiro (IDE); model selected dynamically, version unknown.
- **Role, authorization and scope:** Implement the maintainer's decision: no packaging; a public candidate without the 12 ElevenLabs effects; timeboxed CC0 or synthesized replacements; local PoC cinematics for the three endings. No publishing, deployment, approvals, pushes or credits.
- **Branch, starting commit, resulting commit/PR or subject:** main, from `dc77502`; one local commit.
- **Actual work and changed paths:**
  - `public/assets/sfx-public/` (5 Kenney CC0 effects composed with FFmpeg, 2 licence texts); `PROVENANCE.csv` rows `public-*` (`approved_for_public=no`).
  - `deploy/restricted-assets.json` (12 SHA-256), `scripts/check-static.mjs`, Dockerfile guard, `.gitignore`.
  - `scripts/build-publication-candidate.mjs` (staged build, restricted files excluded, CC0 set copied in, gate and hash scan on the staged tree; `publication:stage`), `scripts/build-asset-manifest.mjs`, `src/tools/intake.ts`, `src/assets/assets.ts`, `src/config.ts`, `src/main.ts` (`?audio=public` in dev or demo builds only).
  - `tests/release.test.ts`, `scripts/audio-verify.mjs` (public-set check), the ending-film renderer (kept private), the ending-film proof-of-concept checker (kept private).
  - Docs: the sound-effects licensing review (kept private) (decision and outcome), the redistribution inventory (kept private), `FINAL_COMPETITION_READINESS.md` item 1, `STATUS.md`, `VERIFICATION.md`.
  - Six ending renders, posters, captions and the player page in git-ignored `local-data/av-poc/`.
- **Sources, reuse and attribution:** Kenney Impact Sounds 1.0 and RPG Audio (CC0 1.0), retrieved 2026-12-02, zip hashes in the feasibility doc. No ElevenLabs material was used to make the replacements. The cinematics reuse existing project art, ElevenLabs effects and narration, and an original FFmpeg chord.
- **Commands/tests executed and observed outcomes:** see `VERIFICATION.md`, "Audiovisual decision round".
- **Failed, blocked or unrun checks:** no human listening; Safari, phones and screen reader untested; improved procedural synthesis not done (timebox); cinematics not wired into the game.
- **Decisions and rationale:**
  - Restricted files are matched by hash, so renaming cannot bypass the guard.
  - The private build keeps the originals, and the Dockerfile guard stops it from being deployed as is.
  - Cinematics play only with Sound on, and the narrated cut only with Narration on; otherwise the still is shown. No preference is overridden.
- **Handoff and next action:** maintainer: listening checklist, approval of the CC0 rows, the ElevenLabs reply. Stop.

## 2026-12-02 — Composite soundtrack evaluation (local PoC)
- **Agent and model/version (only if known):** Kiro (IDE); model selected dynamically, version unknown.
- **Role, authorization and scope:** Evaluate an original adaptive soundtrack that uses the existing hall ambience as one layer. One local PoC. No integration, credits, publishing or approvals.
- **Branch, starting commit, resulting commit/PR or subject:** main, from `c7d1c12`; one local commit.
- **Actual work and changed paths:** `scripts/render-soundtrack.mjs` (offline composer and renderer: original harmony, melody, synthesized instruments, reverb, mix, loudness, loop padding, speech-level analysis); the soundtrack proof-of-concept checker (kept private); the proof-of-concept browser driver (kept private) (browser driver shared with the ending-film proof-of-concept checker (kept private), now also kills its Firefox on exit); the sound-effects licensing review (kept private) (new section, question 7); `STATUS.md`; `VERIFICATION.md`. Loops, stems, comparison page and report in git-ignored `local-data/soundtrack-poc/`.
- **Sources, reuse and attribution:** `ambient_warm.mp3` and `bell_act.mp3` (ElevenLabs, private) in the composite versions only; everything else is original code in this repository. CC0 bell from `sfx-public` on the comparison page.
- **Commands/tests executed and observed outcomes:** see `VERIFICATION.md`, "Composite soundtrack PoC".
- **Failed, blocked or unrun checks:** whole-file looping failed in Chrome (8 of 16), fixed with padding and loop points; no listening; Safari and phones untested.
- **Decisions and rationale:** fully original loops are recommended for the public build; the composite loops stay private pending ElevenLabs, because several layers in one file are not approval in themselves. Short feedback effects stay CC0 or synthesized. Found but did not fix: the tension heartbeat never sounds with Sound off (`thump()` uses `tone()`, which needs Sound on).
- **Handoff and next action:** maintainer listening comparison (checklist in the feasibility doc), then decide on integration. Stop.

## 2026-12-02 — Original soundtrack integration and audio freeze
- **Agent and model/version (only if known):** Kiro (IDE); model selected dynamically, version unknown.
- **Role, authorization and scope:** Integrate the fully original soundtrack (Option D) per the maintainer's release decision, fix the heartbeat behaviour, keep restricted and composite audio private, update competition evidence, verify, freeze audio scope. No credits, publishing, deployment or approvals.
- **Branch, starting commit, resulting commit/PR or subject:** main, from `a211e8b`; one local commit.
- **Actual work and changed paths:** `scripts/render-soundtrack.mjs` (`--release` mode, bit-exact encoding, hashes); `public/assets/music/` (8 files); `src/ui/audio.ts` (Web Audio soundtrack player: loop points, crossfade, Opus then MP3, bounded decode cache, next-state prefetch, stale-load cancellation, fallback; heartbeat on the Music channel and suppressed under the soundtrack); `src/assets/assets.ts`, `src/ui/app.ts`, `src/tools/intake.ts`, `scripts/build-asset-manifest.mjs`, `scripts/gen-manifests.mjs` (spec `music`), `public/assets/manifest.json`, `docs/assets/{asset-spec.json,README.md,PROVENANCE.csv}`; `deploy/restricted-assets.json` (`derived`), `scripts/check-static.mjs`, `scripts/build-publication-candidate.mjs`; `scripts/audio-verify.mjs`, `scripts/firefox-verify.mjs`; `tests/soundtrack.test.ts`, `tests/release.test.ts`; competition docs (`AUDIOVISUAL_QUALITY_REVIEW.md`, `KIRO_WORKFLOW_EVIDENCE.md`, `JUDGING_CRITERIA_MATRIX.md`, the demo capture plan (internal), `FINAL_COMPETITION_READINESS.md`), the sound-effects licensing review (kept private), the redistribution inventory (kept private), `STATUS.md`, `VERIFICATION.md`.
- **Sources, reuse and attribution:** the soundtrack is original code in this repository; no third-party audio. Kenney CC0 effects unchanged.
- **Commands/tests executed and observed outcomes:** see `VERIFICATION.md`, "Soundtrack integration".
- **Failed, blocked or unrun checks:** no human listening; Safari and phones untested. During the work: two unit tests failed first (a too-shallow microtask flush, then a test that set its 404s after the prefetch), and a Firefox seam measurement first connected to a leftover test Firefox, which was stopped.
- **Decisions and rationale:** integrated before the listening approval but kept `approved_for_public=no`, so the gate decides; the heartbeat belongs to Music; with the soundtrack it follows the Manor state, and the procedural tension heartbeat only accompanies the fallback; at most two decoded loops (about 19 MB each at 48 kHz). Ending films not integrated; an original-audio re-render is reported as an option only.
- **Handoff and next action:** maintainer listening test, then approval of the `music-manor_*` rows. Audio scope frozen. Stop.

## 2026-12-02 — Guest arrival voice timed to the figure
- **Agent and model/version (only if known):** Kiro (IDE); model selected dynamically, version unknown.
- **Role, authorization and scope:** Maintainer report: guest audio ran ahead of the guest's appearance. Timing fix only; no gameplay change.
- **Branch, starting commit, resulting commit/PR or subject:** main, from `406f1f2`; one local commit.
- **Actual work and changed paths:** `src/ui/app.ts`: the guest's arrival line is held until 2.2 s after the door opens (the figure fades in from 1.4 s for 1.4 s); act narration is not held; no hold in Calm motion. `tests/audio.test.ts`: three narration tests advance time; a new test asserts the hold and the Calm exception.
- **Commands/tests executed and observed outcomes:** 235 tests; Chrome on dev: audio 29/29, stress 8/8, browser 54/54. Measured in Chrome: the arrival clip of the second guest starts playing at 2.216 s, at figure opacity 0.89 (fully visible at 2.68 s); before the change it started at 0 s.
- **Failed, blocked or unrun checks:** first attempt used `performance.now()`, which Vitest's fake timers do not control, so two tests never released the hold; switched to `Date.now()`. No human check of the feel; Firefox not re-run.
- **Handoff and next action:** maintainer checks the feel in the browser; the delay is one constant (`ARRIVAL_VOICE_AFTER_SETTLE_MS`, 800 ms). Stop.

## 2026-12-03 — Live Gemini 3.8 Flash interpreter adapter
- **Agent and model/version (only if known):** Kiro (IDE); model selected dynamically, version unknown.
- **Role, authorization and scope:** Implement the Gemini Developer API as the primary intent provider behind the server-side proxy; report the exact configuration; request authorization before paid evaluation. No OpenAI, private upstream projects, training, gameplay, art, soundtrack or cinematic changes.
- **Branch, starting commit, resulting commit/PR or subject:** main, from `59384da`; one local commit.
- **Actual work and changed paths:** `server/gemini.ts` (new), `server/upstream.ts` (new), `server/intentProxy.ts` (pluggable upstream, token budget, failure kinds; custom endpoint unchanged), `server/prod.ts` (model availability, quota, auth and retirement cool-offs, `/readyz` provider and tokens), `server/vitePlugin.ts`, `src/services/intent/index.ts` (`proxyReady` also requires the model to be available), `scripts/gemini-check.ts`, `scripts/eval-intent.ts` (paid-run guard, tokens, cost), `package.json`, `.env.example`, `tests/gemini.test.ts`, `tests/proxy.test.ts`, `docs/deploy/DEPLOYMENT.md`, `docs/competition/FINAL_COMPETITION_READINESS.md`, `STATUS.md`, `VERIFICATION.md`.
- **Sources, reuse and attribution:** Google's Gemini API documentation (models, deprecations, pricing, thinking, structured output, troubleshooting), fetched 2026-12-02 from aistudio.google.com (ai.google.dev redirects there). The prompt is written from the app's intent definitions and service requirements, not from the frozen fixtures.
- **Commands/tests executed and observed outcomes:** see `VERIFICATION.md`, "Gemini adapter".
- **Failed, blocked or unrun checks:** no Gemini key in this environment, so model availability on the account and the paid evaluation were not run. During the work, one new test had wrong arithmetic (budget 1,000 vs 996 used) and was corrected; an existing proxy test compared the whole internal response and now compares the browser-facing fields plus the failure kind.
- **Decisions and rationale:** REST `generateContent` with `responseFormat.text` (documented), key in a header; no retries (requirements allow at most one; 2.5 s budget); blocked prompts become abstentions; MINIMAL rejected at start-up; paid-run guard in the evaluation script. Flagged, not changed: commit `080d968` added public videos mixed with ElevenLabs SFX; they are unapproved in `PROVENANCE.csv` (the gate excludes them) but are not on the restricted hash list, so the deployment check would not block them.
- **Handoff and next action:** maintainer: paid-tier key, `npm run gemini:check`, then approve the paid evaluation. Stop.

## 2026-12-03 — ElevenLabs effects archived out of the repository
- **Agent and model/version (only if known):** Kiro (IDE); model selected dynamically, version unknown.
- **Role, authorization and scope:** Maintainer: archive the standalone ElevenLabs effects; never include them in any repository upload or deployment; local play must match the remote.
- **Branch, starting commit, resulting commit/PR or subject:** main, from `7b9c7a0`; one local commit.
- **Actual work and changed paths:** 12 files moved to git-ignored `local-data/elevenlabs/sfx-archive/`; the CC0 set moved from `public/assets/sfx-public/` to `public/assets/sfx/`; `PROVENANCE.csv` and `deploy/restricted-assets.json` paths; `.dockerignore` (`local-data`); `src/assets/assets.ts`, `src/config.ts`, `src/main.ts` (preview removed); `scripts/render-soundtrack.mjs`, the ending-film renderer (kept private) (read the archive); `scripts/audio-verify.mjs`, `scripts/build-publication-candidate.mjs`, `tests/release.test.ts`; docs.
- **Commands/tests executed and observed outcomes:** see `VERIFICATION.md`, "ElevenLabs effects archived".
- **Failed, blocked or unrun checks:** a new audio check first failed because five archived names are reused by the CC0 set; it now checks those by hash and the other seven by name. A mistaken line in one command copied the 12 archived MP3s to `~/Documents/` (identical content; creation times preserved, so pre-existence could not be established); not deleted, reported to the maintainer.
- **Decisions and rationale:** archive, not delete; hashes stay on the restricted list; history in this private repository is not rewritten. Not changed: the stage and ending videos with ElevenLabs mixes, and `npm run dev:audio` (an opt-in local mode serving a separate ElevenLabs copy).
- **Handoff and next action:** maintainer decides on the `~/Documents` copies. Stop.

## 2026-12-03 — Vercel deployment with optional live Gemini (prepared, not deployed)
- **Agent and model/version (only if known):** Kiro (IDE); model selected dynamically, version unknown.
- **Role, authorization and scope:** Prepare Vercel deployment with the existing Gemini adapter, durable serverless limits, moves-only without a key, safeguards kept. No deployment, publishing or spending.
- **Branch, starting commit, resulting commit/PR or subject:** main, from `ac9b273`; one local commit.
- **Actual work and changed paths:** `server/vercelApp.ts`, `server/vercelEntry.ts`, `server/redisStore.ts` (Upstash REST limiter and token budget, fail closed), `server/securityHeaders.ts` (shared), `server/prod.ts` (async limiter, shared budget, pre-parsed body, `rulesFromEnv` exported, readyz problem and budget), `server/limiter.ts` (async-capable interface), `scripts/vercel-build.mjs`, `scripts/vercel-local.mjs`, `scripts/vercel-verify.mjs`, `scripts/fakes/fake-providers.mjs`, `vercel.json`, `.gitignore`, `.dockerignore`, `.env.example`, `scripts/build-publication-candidate.mjs` (includes `vercel.json`; Google key pattern), `tests/vercel.test.ts`, `docs/deploy/DEPLOYMENT.md`, readiness item 4, `STATUS.md`, `VERIFICATION.md`.
- **Sources, reuse and attribution:** Vercel docs (Node.js runtime, request headers, Build Output API primitives and configuration) and Upstash Redis REST API docs, fetched 2026-12-03.
- **Commands/tests executed and observed outcomes:** see `VERIFICATION.md`, "Vercel".
- **Failed, blocked or unrun checks:** no Vercel or Upstash account use; two assumptions to confirm on the first preview (see DEPLOYMENT.md). A first check order masked two failure cases (fixed). A first draft of the build script used words the candidate's forbidden-reference scan rejects; reworded.
- **Decisions and rationale:** Build Output API with an esbuild bundle (no reliance on Vercel compiling extensionless TypeScript imports); the live interpreter stays off on Vercel without a durable store and a salt; fail closed on store errors; only the release candidate builds.
- **Handoff and next action:** maintainer: asset approvals, public repository, Upstash database, Vercel project and secrets, then authorise deployment. Stop.

## 2026-12-03 — Contribution summary to date (index of the entries above)
- **Agent and model/version (only if known):** Kiro (IDE); model selected dynamically, version unknown.
- **Role, authorization and scope:** Summary requested by the maintainer. It adds no new work; each item is detailed in its dated entry above and in `docs/project/VERIFICATION.md`.
- **Branch, starting commit, resulting commit/PR or subject:** main at `52deb36`; this documentation commit.
- **Kiro's commits** (23; 535 file changes, 27,368 insertions, 1,287 deletions; all authored under the maintainer's Git identity): `844b280`, `01b21d0`, `a18b90e`, `9ff1ab4`, `ace7f0c`, `033ee57`, `132e78d`, `76fb9bb`, `a1ba0f8`, `be82c02`, `2482345`, `1ed9c5c`, `84f5e24`, `906a87d`, `ca523cc`, `dc77502`, `c7d1c12`, `a211e8b`, `406f1f2`, `9e5d5af`, `7b9c7a0`, `ac9b273`, `52deb36`.
- **What Kiro built:**
  - **Concept and specification:** concept, final selection, service requirements, steering, and the Kiro specs (vertical slice, competition excellence).
  - **Game engine:** deterministic verdicts, the 25 authored scenarios, nights, acts and endings, the Grimoire, the adaptive same-night memory and haunting, and the confidence policy.
  - **User interface:** accessibility and reflow fixes.
  - **Verification:** 18 test files (258 tests at `52deb36`), including property tests, mutation checks, the scenario auditor and its hook, and Chrome, Firefox, audio and stress checks.
  - **Asset pipeline:** manifests, the intake gate, the provenance register, the redistribution inventory, the restricted-asset hash guard, the staged publication builder and the AGPL-3.0-only candidate.
  - **Audio:**
    - the ElevenLabs Exhibit 4 review;
    - the CC0 sound set;
    - the original four-state soundtrack, composed in code;
    - the Web Audio loop player and the heartbeat fix;
    - the arrival-voice timing;
    - archiving the ElevenLabs effects.
  - **Interpreter:** the Gemini 3.8 Flash adapter, with the availability check and the paid-run guard.
  - **Deployment:** the production Node server (Fly.io plan), and the Vercel build with durable Upstash REST limits.
- **Not Kiro's work** (per the other agents' logs):
  - **Discovery:** ChatGPT (commits before `844b280`).
  - **Generated art and voice:** integrated by Codex (`a2b1252`, `4a827b2`; ChatGPT Images and ElevenLabs output). Kiro wrote the specifications and manifests, not the media.
  - **Codex audits and fixes:** `c883f99`, `a38ea6f`, `cd06561`, `5e7c7e8`.
  - **Antigravity:** portraits, the mobile layout, candles, and the stage and ending videos (`4b61893`, `492f679`, `0a3d27a`, `080d968`, `59384da`).
- **Kiro features used** (as recorded in `KIRO_WORKFLOW_EVIDENCE.md`): spec-driven development, steering (including file-matched steering), agent hooks, sub-agents and property-based testing. **Not observed:** whether the hooks fire in the IDE (action sheet item 8).
- **Own mistakes recorded honestly in the entries above:** test orders and arithmetic that hid or misjudged results, a mocked test that could not fail, and a command that copied the archived MP3s to `~/Documents/` (not deleted; awaiting the maintainer).
- **Open handoffs:** asset approvals, a paid-tier Gemini key and the authorised fixture evaluation, the public repository, Upstash and the Vercel deployment, the human listening test and playtest.

## 2026-12-03 — Review fixes and OpenAI as an optional provider
- **Agent and model/version (only if known):** Kiro (IDE); model selected dynamically, version unknown. One `semantic_reviewer` sub-agent run.
- **Role, authorization and scope:** The maintainer asked for another check for issues and for OpenAI's cheapest model as an option. This reverses the earlier "do not integrate OpenAI" brief at the maintainer's request. No paid calls, deployment or publishing.
- **Branch, starting commit, resulting commit/PR or subject:** main at `ec0f30e` (Antigravity's commit landed during the work); one local commit.
- **Actual work and changed paths:** `server/openai.ts` (new), `server/upstream.ts` (OpenAI selection; provider-neutral `checker`), `server/gemini.ts` (usage on failures; error reasons), `server/intentProxy.ts` (billed failures; per-request deadline), `server/prod.ts` (deadline, cached `/readyz` budget), `server/redisStore.ts` (atomic Lua limiter, shorter store timeout), `server/vercelApp.ts`, `scripts/provider-check.ts` (renamed from `gemini-check.ts`; alias kept), `scripts/eval-intent.ts` (OpenAI guard and prices), `scripts/vercel-build.mjs` (candidate marker, demo seed, order), `scripts/build-publication-candidate.mjs` (writes the marker), `scripts/check-static.mjs` (`RESTRICTED_LIST`), `scripts/fakes/fake-providers.mjs`, `scripts/vercel-local.mjs`, `scripts/audio-verify.mjs` and `scripts/firefox-verify.mjs` (Settings menu; Firefox cleanup), `package.json` (esbuild, `provider:check`), tests, docs.
- **Sources, reuse and attribution:** OpenAI docs (pricing, deprecations, the gpt-5-nano and gpt-6-luna pages, structured outputs), fetched 2026-12-03 from developers.openai.com.
- **Commands/tests executed and observed outcomes:** see `VERIFICATION.md`, "Review fixes and OpenAI option".
- **Failed, blocked or unrun checks:**
  - My own test errors, fixed: a demo-seed refusal test ran a full build; the simulator gave every test client the same address.
  - Still unconfirmed: the OpenAI and Gemini request shapes against the real APIs; Vercel's routing.
- **Decisions and rationale:** `gpt-6-luna` rather than the cheaper `gpt-5-nano`, which shuts down before judging; Gemini stays the default when both keys are set; one atomic script instead of increment-then-decide.
- **Handoff and next action:** maintainer chooses the provider and key, then approves the paid evaluation (OpenAI about $0.02, Gemini about $0.20 to $0.50). Stop.

## 2026-12-03 — Clean release candidate with approved assets only
- **Agent and model/version (only if known):** Kiro (IDE); model selected dynamically, version unknown.
- **Role, authorization and scope:** The maintainer's Vercel build of the private repository was correctly refused, and the maintainer agreed to deploy only a clean repository. This session added a builder option that leaves out unapproved assets. No approvals were changed, no repository was created, nothing was deployed.
- **Branch, starting commit, resulting commit/PR or subject:** main at `ebfdef6`; one local commit.
- **Actual work and changed paths:**
  - `scripts/build-publication-candidate.mjs` (`--omit-unapproved`, `OMITTED_FROM_RELEASE.md`);
  - `package.json` (`publication:candidate:approved-only`);
  - `tests/release.test.ts` and `tests/vercel.test.ts` (candidate-aware);
  - `VERIFICATION.md`.
- **Commands/tests executed and observed outcomes:** see `VERIFICATION.md`, "Clean release candidate".
- **Failed, blocked or unrun checks:** one test assumed the private repository and failed in the candidate (fixed).
- **Decisions and rationale:** leaving unapproved assets out yields a playable public game now, and the game's fallbacks cover them. Flagged for the maintainer: the candidate's contribution log names the private folders only to say they were not opened.
- **Handoff and next action:** maintainer: approvals per asset category, then authorise creating `dervion/masquerade-manor` from the candidate and linking it in Vercel. Stop.

## 2026-12-03 — Maintainer approvals recorded; full release candidate verified
- **Agent and model/version (only if known):** Kiro (IDE); model selected dynamically, version unknown.
- **Role, authorization and scope:** The maintainer confirmed the approvals:
  - artwork (ChatGPT Plus);
  - voice (ElevenLabs Creator, commercial use);
  - videos (combined Gemini and ElevenLabs productions);
  - the original soundtrack;
  - the CC0 effects.

  Kiro recorded these decisions; it made none of them. No repository was created and nothing was deployed.
- **Branch, starting commit, resulting commit/PR or subject:** main at `a412cb8`; one local commit.
- **Actual work and changed paths:**
  - `docs/assets/PROVENANCE.csv` (365 rows);
  - `scripts/build-publication-candidate.mjs` (video scan false positives);
  - `tests/release.test.ts` (approved soundtrack rows; quoted CSV fields);
  - the redistribution inventory (kept private), `FINAL_COMPETITION_READINESS.md` and `VERIFICATION.md`.
- **Commands/tests executed and observed outcomes:** see `VERIFICATION.md`, "Full release candidate".
- **Failed, blocked or unrun checks:** two scan false positives on the videos (fixed); a test that parsed CSV naively (fixed).
- **Handoff and next action:** maintainer authorises creating `dervion/masquerade-manor` from `publication-candidate/` and linking it in Vercel. Stop.

## 2026-12-03 — Public repository created from the release candidate (private visibility)
- **Agent and model/version (only if known):** Kiro (IDE); model selected dynamically, version unknown.
- **Role, authorization and scope:** The maintainer authorised creating `dervion/masquerade-manor`, pushing the candidate, and redacting the private folder names in the public copy of this log. The repository was created **private**; making it public and deploying are left to the maintainer.
- **Branch, starting commit, resulting commit/PR or subject:** private repository main at `5bdf833`, one local commit. New repository: `aead887`, one fresh commit from `publication-candidate/`, with no history from this repository.
- **Actual work and changed paths:** `scripts/build-publication-candidate.mjs` (public-copy redaction of this log, with a completeness check); `docs/project/VERIFICATION.md` (reworded so the release scan does not trip); `FINAL_COMPETITION_READINESS.md`; `STATUS.md`.
- **Commands/tests executed and observed outcomes:**
  - `publication:candidate`: exit 0, 0 gate errors, no restricted files or private references.
  - In a copy of the candidate: 270 tests.
  - `gh repo create --private` and a push of 558 files.
  - `gh api …/license`: `AGPL-3.0`.
- **Failed, blocked or unrun checks:** the first redaction missed one phrasing (the builder's check stopped it), and the scan flagged my own verification wording once (reworded). GitHub's repository summary had not yet shown the licence when this entry was written.
- **Handoff and next action:** maintainer makes the repository public, then imports it in Vercel with the environment variables. Stop.

## 2026-12-04 — Public README corrected
- **Agent and model/version (only if known):** Kiro (IDE); model selected dynamically, version unknown.
- **Role, authorization and scope:** The maintainer asked for the editorial placeholder in the public README to be replaced with a statement of the included media.
- **Branch, starting commit, resulting commit/PR or subject:** private repository main at `36e9ddd`, one local commit. Public repository `dervion/masquerade-manor`: commit `83a8035` on top of `aead887`.
- **Actual work and changed paths:** `docs/submission/PUBLIC_README.md`:
  - states the included media (48 portraits, 299 voice lines, 8 videos, the original soundtrack, CC0 effects) and their own terms;
  - names the optional Gemini and OpenAI interpreter, and that no key is needed to play;
  - removes `VITE_INTENT_MODE=buttons` from the production build, because it would have turned the interpreter off permanently;
  - adds short Vercel and Fly.io settings.

  The candidate was rebuilt (0 gate errors, 0 restricted, no private references) and synced into the public repository; three files changed there: README, the candidate marker date and this log (redacted).
- **Handoff and next action:** add the Vercel URL to the README once the deployment works. Stop.

## 2026-12-04 — Public repository history squashed to one commit
- **Agent and model/version (only if known):** Kiro (IDE); model selected dynamically, version unknown.
- **Role, authorization and scope:** The maintainer asked to clear the history of `dervion/masquerade-manor`. This was checked first: no forks, no stars, only `main`, no tags.
- **Branch, starting commit, resulting commit/PR or subject:** public `main` went from `aead887` and `83a8035` to the single commit `6d38abb`, whose tree is identical to `83a8035`.
- **Commands/tests executed and observed outcomes:**
  - `git commit` on an orphan branch, with the tree checked identical to the old one;
  - `git push --force-with-lease` with the full old SHA;
  - GitHub API: 1 commit, licence AGPL-3.0, README without placeholders.
- **Failed, blocked or unrun checks:** the first attempt did not push, because the lease was given an abbreviated SHA; the second dropped the connection; the third, with the larger HTTP buffer, succeeded.
- **Remaining risks/limitations:** GitHub can keep unreferenced commits reachable by their full SHA for some time. Both old commits contained only the clean release, so nothing private was exposed. A local backup branch, `backup-before-squash`, exists in the temporary working copy only.
- **Handoff and next action:** Vercel import of the public repository. Stop.

## 2026-12-04 — Faster Gemini option for the live deployment (minimal thinking)
- **Agent and model/version (only if known):** Kiro (IDE); model selected dynamically, version unknown.
- **Role, authorization and scope:** On the live Vercel deployment (`https://masquerade-manor.vercel.app`), `/readyz` showed the interpreter configured, but the first typed question failed with `timeout` (gemini-3.8-flash, low thinking, the 2.5 s limit). The maintainer approved switching to a faster model and pushing.
- **Branch, starting commit, resulting commit/PR or subject:** private main at `0be9358`; one commit, mirrored to `dervion/masquerade-manor`.
- **Actual work and changed paths:** `server/upstream.ts` accepts `GEMINI_THINKING_LEVEL=minimal`, except for `gemini-3.8-flash` and Gemini 4 models, which reject it; `tests/gemini.test.ts`; `.env.example`; `docs/deploy/DEPLOYMENT.md`.
- **Sources, reuse and attribution:** Google's deprecation page, re-fetched 2026-12-04: `gemini-3.5-flash-lite` is stable with no shutdown date announced. The thinking guide (fetched 2026-12-02): `minimal` is near-off and the default on Flash-Lite.
- **Commands/tests executed and observed outcomes:** 271 tests; candidate rebuilt and checked.
- **Failed, blocked or unrun checks:** the accuracy and latency of Flash-Lite on the fixtures are unmeasured; no paid call has been made by Kiro.
- **Handoff and next action:** maintainer sets `GEMINI_MODEL=gemini-3.5-flash-lite` and `GEMINI_THINKING_LEVEL=minimal` in Vercel and redeploys. Stop.

## 2026-12-04 — Public repository history squashed again
- **Agent and model/version (only if known):** Kiro (IDE); model selected dynamically, version unknown.
- **Role, authorization and scope:** The maintainer asked to clear the public history again. Checked first: no forks, no stars, only `main`, no tags; local and remote identical.
- **Branch, starting commit, resulting commit/PR or subject:** public `main` went from `6d38abb` and `e21f6ed` to the single commit `7c36843`, whose tree is identical to `e21f6ed`.
- **Commands/tests executed and observed outcomes:** an orphan commit with the tree checked identical; `push --force-with-lease` with the full SHA succeeded first time; GitHub API: 1 commit, AGPL-3.0.
- **Remaining risks/limitations:** removed commits may stay reachable by full SHA on GitHub for a while; they held only release content. Vercel builds the new commit; its contents are unchanged.

## 2026-12-04 — Live Vercel deployment documented
- **Agent and model/version (only if known):** Kiro (IDE); model selected dynamically, version unknown.
- **Role, authorization and scope:** The maintainer deployed to Vercel and asked for it to be documented. Kiro only read public endpoints (`/`, `/readyz`, `/healthz`, an invalid cross-origin POST); it did not access the Vercel dashboard and sent no Gemini request.
- **Actual work and changed paths:** `docs/deploy/DEPLOYMENT.md` (deployment record), `FINAL_COMPETITION_READINESS.md` (item 4), `STATUS.md`, `VERIFICATION.md`, `docs/submission/PUBLIC_README.md` (play link at the top), `.gitignore` (`dist-demo-live/`).
- **Decisions and rationale:** environment variable names are inferred from `/readyz`; their values are not recorded.
- **Handoff and next action:** push, and sync the README link to the public repository if the maintainer approves. Then the demo video. Stop.

## 2026-12-04 — Public release cleanup and final development disclosure
- **Agent and model/version (only if known):** Kiro (IDE); model selected dynamically, version unknown.
- **Role, authorization and scope:** The maintainer decided:
  - the sound-effects licensing review, the Devpost draft, the disclosure draft and the Python caches stay out of the public repository;
  - a finalised disclosure, based on the maintainer's text, replaces the draft.

  The originals stay here.
- **Branch, starting commit, resulting commit/PR or subject:** private main at `c5d0b56`, one commit; public `masquerade-manor` commit `5480845`.
- **Actual work and changed paths:**
  - `docs/submission/DEVELOPMENT_DISCLOSURE.md` (new; maintainer's text, checked against the history: first commit 2026-11-25, application work from 2026-11-29). Two corrections were made to it: "Antigravity" without a vendor name, which the logs do not record; and OpenAI added as the alternative provider.
  - `scripts/build-publication-candidate.mjs`:
    - a private-only exclusion list;
    - `__pycache__` and `.pyc` are skipped;
    - the allowlist names the final disclosure;
    - public copies rename or describe references to private documents.
  - `docs/submission/public-steering/*.md` and `PUBLIC_README.md`: links now point to the final disclosure.
  - the ending-film renderer (kept private): comment reworded.
- **Commands/tests executed and observed outcomes:**
  - The candidate: exit 0; no private references, no missing-file references, 0 restricted.
  - 271 tests in the public copy.
  - The GitHub API confirms the four removed paths are absent and the disclosure is present.
- **Failed, blocked or unrun checks:** the first build found three steering links that the public steering copies bring in after the rename step (fixed at source). A second Python cache, under `tests/`, was also removed.
- **Remaining risks/limitations:** the removed files remain in the public repository's two earlier commits until the history is squashed.
- **Handoff and next action:** maintainer: squash the public history. Stop.

## 2026-12-04 — Final public repository cleanup and single-commit squash
- **Agent and model/version (only if known):** Kiro (IDE); model selected dynamically, version unknown.
- **Role, authorization and scope:** The maintainer approved a final cleanup of `dervion/masquerade-manor` and one final squash. The private repository's history must never be rewritten. No features or gameplay were changed.
- **Branch, starting commit, resulting commit/PR or subject:** private main at `60fadbe`, normal commit and push. Public main went from `5480845` to the single commit `d2aa664`.
- **Actual work and changed paths:**
  - `scripts/build-publication-candidate.mjs`: private-only exclusions, public-copy renames of references, package scripts that only work privately removed from the candidate.
  - Living documents corrected at source: `DEPLOYMENT.md`, `INTENT_RECOGNITION_REQUIREMENTS.md`, `PROVENANCE.md`, public steering, `PUBLIC_README.md`.
  - `scripts/fakes/fake-providers.mjs`: accepts every valid thinking level.
  - Records.
- **Commands/tests executed and observed outcomes:** see `VERIFICATION.md`, "Final public repository cleanup and squash".
- **Failed, blocked or unrun checks:**
  - The first builder run failed on two empty array slots left by the list edit (fixed).
  - Two evidence documents named excluded proof-of-concept scripts; the public copies now describe them in words.
  - The fake provider rejected `minimal` thinking (fixed).
  - A redundant local `git branch -f` failed after `git reset --soft` had already moved `main`; nothing was pushed until the state was verified.
- **Remaining risks/limitations:** removed commits may stay reachable by full SHA on GitHub for a while; they held only release content. The live model's fixture accuracy and latency are unmeasured.
- **Handoff and next action:** demo video, then Devpost. Stop.
