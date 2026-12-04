# Tasks: Masquerade Manor

Legend: [x] done, [ ] open.

## Milestone 1: first vertical slice (3 guests)
- [x] T1 Project scaffold (Vite, TypeScript, Vitest)
- [x] T2 Domain: intents, tells, scenario schema, night, scoring, adaptive selection, progress, intent policy
- [x] T3 Content: 3 authored scenarios (urgency impostor, reward impostor, honest guest)
- [x] T4 Intent services: interface, labeled mock, HTTP adapter, parser
- [x] T5 Proxy handler, Node adapter, Vite plugin, `.env.example`
- [x] T6 UI: title, door (arrival, message, typed + button interrogation, decisions), reveal, night end, Grimoire
- [x] T7 Art and audio: SVG masks, scenery, synthesized sound, reduced motion
- [x] T8 Tests (domain, content, services, proxy, UI flow) and build
- [x] T9 Contribution log and status update
- Note: T6 art/UI visually checked in headless Chrome at 1360 px and 390 px; no screen reader pass yet.

## Milestone 2: full game
- [x] T10 Author ~22 more scenarios (urgency, authority, reward, familiarity, spoof, honest). Each must pass the content test
- [x] T11 Night length 10 and difficulty ramp, night-start "the Manor remembers" message
- [x] T12 Grimoire polish: weak-spot art, per-tell pages
- [x] T13 Hook: validate content on save (`.kiro/hooks/validate-content.kiro.hook`; format not yet confirmed to fire in the Kiro IDE)

## Milestone 3: polish
- [~] T14 Visual pass: manor states, acts, endings, vignette and candle snuffing done; per-guest backdrops and final art depend on supplied assets
- [~] T15 Sound design: independent sound/music/narration, playable generated speech, effects and warm ambience in local preview. Listening and release clearance pending.
- [~] T16 Accessibility: automated contrast, focus, keyboard, reduced-motion and mobile checks pass; screen-reader audit NOT done
- [ ] T17 Optional voice input (must not delay release)

## Milestone 4: integration
- [ ] T18 Real intent service run against fixtures (needs maintainer-arranged endpoint)
- [ ] T19 Durable rate limiter and deployment config (needs maintainer approval)
- [x] T20 Intent fixtures set (~300 utterances) and contract test

## Milestone 5: submission
- [~] T21 README, disclosure draft, publication manifest, third-party notices done; licence holder and provider details need the maintainer
- [ ] T22 Demo video script and recording, write-up on Kiro use
- [x] T23 Clean-copy verification and secret/publication scan (candidate), 2026-11-29 (corrected from 2026-11-30)

## Added after the first slice
- [x] T24 Asset pipeline: manifests (voice 299 lines, 53 graphics, 26 sound effects), loader with fallback, provenance register, builder script
- [x] T25 Endings, acts, explainable adaptation, patience, interpreter status chip
- [x] T26 Browser verification script and verification record (docs/project/VERIFICATION.md)
- [x] T27 Publication manifest and candidate builder
- [~] T28 Generated asset integration: 48 graphics and 311 audio files are included in the private game checkout with tracked provenance. Public asset clearance remains pending.
- [ ] T29 Real provider run of the frozen fixtures (maintainer arranges endpoint)
- [ ] T30 Screen-reader and real-device testing; listening test of the audio
- [ ] T31 Durable rate limiter and deployment (needs maintainer approval)

## Release candidate (gameplay scope frozen 2026-11-29)
- [x] T32 Date corrections documented (the date-corrections record (internal))
- [x] T33 Asset intake utility (`npm run assets:check`, src/tools/intake.ts) and machine-readable asset spec
- [x] T34 Balance review and fixes (docs/project/BALANCE.md, tests/balance.test.ts)
- [x] T35 Accessibility: reflow at 320 px, focusable log, ARIA fix, rendered-pixel contrast, axe audit, screen-reader page headings
- [x] T36 Firefox verification (WebDriver BiDi); Safari blocked by a system setting
- [x] T37 Production server with durable SQLite limiter, circuit breaker, sanitised logs, health checks; Dockerfile and Fly template (not built or deployed)
- [x] T38 Submission materials: public README, Devpost draft, Kiro write-up, demo script, release and manual acceptance checklists
- [ ] T39 Maintainer manual acceptance (the maintainer's manual acceptance session (internal))
