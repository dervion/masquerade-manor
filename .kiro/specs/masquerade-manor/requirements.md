# Requirements: Masquerade Manor

Masquerade Manor is a single-page browser game for the Kiroween 2026 Costume Contest category. The player is the doorkeeper of a haunted masquerade. Masked guests arrive carrying messages. The player questions each guest in their own words, then decides to Admit, Bar or Unmask. All scenarios are fictional. The app is not a scam checker and never gives a verdict about real messages.

External intelligence is limited to `intent-recognition` (see `docs/service/INTENT_RECOGNITION_REQUIREMENTS.md`, the authoritative service contract). Correctness never depends on it.

## R1 Arrival and atmosphere
1.1 When a guest arrives, the app shall show an animated arrival (knock, door light, guest emerging) and the guest's name plate and opening line.
1.2 The app shall present a gothic masquerade visual identity: candlelit scene, distinct masks per guest, fog, no generic dashboard or quiz styling.
1.3 Where the user prefers reduced motion (OS setting or in-app toggle), the app shall replace motion with instant state changes.

## R2 Investigation
2.1 The app shall show the guest's message (sender, optional subject, body) with inspectable parts.
2.2 When the player activates an inspectable part, the app shall reveal its clue note once and add it to the clue list.
2.3 The app shall accept typed questions (1-200 characters) and map each to one of nine investigation intents: verify_identity, callback_official, question_urgency, ask_link_destination, ask_purpose, ask_payment_method, refuse_and_report, comply, smalltalk_other.
2.4 The app shall always offer nine move buttons, one per intent, that behave exactly like the corresponding typed question.
2.5 The guest's reply shall come from authored dialogue, chosen deterministically by intent and the number of times that intent has been asked. Repeating a question advances the guest's lines.
2.6 Some replies shall reveal a clue. The guest shall grow weary after 8 questions and stop answering.

## R3 Intent handling policy
3.1 When the service returns confidence >= 0.70 the app shall act on the intent.
3.2 When confidence is >= 0.40 and < 0.70 the app shall ask "Did you mean...?" and act only on confirmation.
3.3 When the service abstains, has confidence < 0.40, errors, times out (2.5 s) or returns malformed data, the app shall show the move buttons with a short notice and shall not invent an intent.
3.4 Mock results shall be labeled "MOCK" in the UI whenever the mock is active, and shall never be presented as a real service result.

## R4 Decisions and consequences
4.1 The player shall choose Admit, Bar or Unmask once per guest.
4.2 Scoring and candles (Manor Safety, starts at 5) shall follow the table in design.md and be fully deterministic.
4.3 Unmask on an impostor shall earn full credit only if the player found at least one evidence clue.
4.4 The night shall end early if candles reach 0.

## R5 Reveal and education
5.1 After a decision, the app shall play a reveal: mask cracks, true face is shown (ghoul for impostors, warm face for genuine guests).
5.2 The reveal shall name each tell in the scenario, mark which the player found, and give a short practical rule.
5.3 Educational content shall be authored, never generated at runtime.
5.4 Genuine guests shall exist. Barring or unmasking a genuine guest shall be a mistake with a stated lesson.

## R6 Night and adaptive selection
6.1 A night shall consist of N guests (default 10 in the full game; 3 in the first vertical slice) drawn without repeats from the scenario set.
6.2 Selection shall be deterministic for a given seed and shall weight scenarios toward tells the player has previously missed, and away from recently played scenarios.
6.3 A night shall include at least one genuine guest when the set contains one.

## R7 Grimoire and progress
7.1 The app shall save progress locally (nights played, best score, tell statistics, learned tells). No account and no network storage.
7.2 The Grimoire shall list learned tells with their rules, show the tells the player misses most, and state which mask type is their weak spot.
7.3 The player shall be able to reset progress.

## R8 Accessibility and controls
8.1 Every interaction shall be possible by keyboard. Focus shall move to the new screen heading on navigation.
8.2 Guest dialogue shall be in an `aria-live` log.
8.3 Sound effects, ambient music, and narration shall each be off by default and have independent visible controls.
8.4 Layout shall work from 360 px wide.
8.5 The game shall play locally available audio through its asset manifest. Synthesized effects, ambience and browser narration provide playback when their corresponding recorded assets are unavailable.

## R9 Service proxy
9.1 The proxy shall keep credentials server-side (environment variables) and never log or store player text.
9.2 The proxy shall validate input (text 1-200 chars, known channel, locale `en`), rate limit per client, time out upstream calls, and return sanitized errors.
9.3 When not configured, the proxy shall return 503 and the app shall fall back to buttons.

## R10 Submission hygiene
10.1 No secrets in the repository. `.env.example` documents configuration.
10.2 Root `.kiro` is tracked.
10.3 Scenario JSON shall pass the schema test: all nine intents answered, clue references valid, every listed tell backed by a clue.

## R11 The Manor Remembers (full game)
11.1 A night shall have ten guests across four acts (Dusk, Midnight, The Witching Hour, The Last Knock), escalating in difficulty, with narration at each act change.
11.2 About 35% of every night's guests shall be honest, so the player cannot win by refusing everyone.
11.3 Selection shall be deterministic for a seed, weight guests by the tells the player has missed, damp recently met guests, and use only in-game behaviour.
11.4 When a guest was shaped by the player's history, the door shall say why.
11.5 Each guest shall limit questions by difficulty (10, 8, 7). Patience shall never be time-based, and service failures, abstentions and low-confidence results shall never consume it.
11.6 The night shall end in The Guardian (candles >= 4 and >= 80% correct), The Fallen Manor (candles 0, early) or The Survivor, as story endings that make no claim about real-world skill.
11.7 The environment shall reflect state: candles, manor state (warm, uneasy, corrupt, dark), fog and tension rising through the night, an ending scene.

## R12 Grimoire
12.1 The Grimoire shall show pages learned, techniques that uncovered clues, encounter history with missed clues, nights and endings, and a plain-language explanation of how the Manor chooses guests.
12.2 It shall grow richer with progress, stay local, say nothing about the player outside the game, and be erasable with a confirmation.

## R13 Audio and assets
13.1 Sound effects, music and narration shall be independently controlled and off by default; dialogue shall always be shown as text.
13.2 Externally produced images and voice shall be optional, found through `public/assets/manifest.json`, lazy loaded except essentials, and fall back silently to built-in art and sound.
13.3 Voice, sound and graphics manifests shall be generated from the content and tested for sync. A provenance register shall record rights for each external asset.

## R14 Interpreter transparency and evaluation
14.1 The UI shall always show whether the interpreter is MOCK, LIVE, ready, unavailable or off.
14.2 About 300 acceptance fixtures shall be frozen with a recorded hash and an evaluation harness that applies the documented thresholds.

## Measurable acceptance criteria
- AC1 `npm test` passes, including domain, content schema, intent policy, mock, HTTP adapter, proxy and UI flow tests.
- AC2 `npm run build` succeeds with no type errors.
- AC3 A full night of the slice (3 guests) is playable with the mock and with buttons only.
- AC4 With the service failing or disabled, the game remains fully playable.
- AC5 No unlabeled mock result appears in the UI.
- AC6 Full game: at least 25 scenarios across 5 mask themes plus genuine, all schema-valid.
- AC7 Ten-guest night reaches each of the three endings in automated tests and in Chrome.
- AC8 `npm run verify:browser` passes (mobile, keyboard, reduced motion, service failure modes).
- AC9 A clean copy of the publication candidate installs, passes tests and builds.
