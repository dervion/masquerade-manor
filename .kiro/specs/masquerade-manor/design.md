# Design: Masquerade Manor

## Stack
Vite + TypeScript (strict), vanilla DOM rendering, Vitest + jsdom. Static front end plus one small serverless-style proxy handler. No runtime dependencies. Optional MP3s are resolved through the asset manifest and played by browser media elements. Web Audio synthesizes missing effects and ambience, and browser speech supplies missing narration. Fonts are system serif.

The Sound control covers effects, Music covers the current manor ambience, and Narration covers spoken lines. The local audio development mode serves the approved test staging directory on loopback. Production builds use the tracked public asset directory.

## Layers
| Layer | Path | Notes |
|---|---|---|
| UI | `src/ui/` | Screens, art (SVG), audio, DOM helpers |
| Domain | `src/domain/` | Pure logic: intents, tells, scenario schema, night, scoring, adaptive selection, progress, intent policy. No network or DOM |
| Content | `src/content/` | Scenario JSON, loaded and validated at start |
| Service interface | `src/services/intent/` | `IntentService`, `MockIntentService`, `HttpIntentService`, response parser |
| Proxy | `server/` | `intentProxy.ts` handler, Node adapter, Vite plugin |
| Config | `.env.example`, `src/config.ts` | Environment only |
| Tests | `tests/` | Domain, content, services, proxy, UI flow |

## Service interface
```ts
interface IntentService { kind: 'mock' | 'provider'; interpret(text: string, ctx: {channel: Channel}): Promise<IntentResult> }
interface IntentResult { intent: IntentId | null; confidence: number; abstained: boolean; source: 'mock' | 'provider' }
```
Mode via `VITE_INTENT_MODE` = `mock` | `proxy` | `buttons`. Default is `mock` in dev and `proxy` in production builds. `buttons` disables typed interpretation (typed text asks the player to use moves).

## Intent policy
`routeIntent(result)` returns `act`, `confirm` or `buttons` using thresholds 0.70 and 0.40.

## Scoring (deterministic)
| Truth | Decision | Score | Candles |
|---|---|---|---|
| impostor | Unmask with evidence | 120 + 10 per evidence clue found | 0 |
| impostor | Unmask without evidence | 60 | 0 |
| impostor | Bar | 60 + 10 per evidence clue found | 0 |
| impostor | Admit | 0 | -2 |
| genuine | Admit | 100 (+20 if verified via verify_identity or callback_official) | 0 |
| genuine | Bar | 0 | -1 |
| genuine | Unmask | 0 | -1 |
Missed tells: all tells of an impostor that was admitted; `false_alarm` when a genuine guest was barred or unmasked.

## Adaptive selection
Weight of a scenario = (1 + 4 * sum over its tells of missed / (seen + 1)) * (recently played ? 0.3 : 1). Weighted sampling without replacement using a seeded PRNG (mulberry32). If the set has a genuine guest and none was drawn, the last draw is replaced by a weighted genuine one.

## Scenario schema
See `src/domain/scenario.ts`. Each scenario has: id, theme, truth, channel, guest (name, title, mask style, palette, arrival line), message (from, optional subject, body, each as segments that may carry a clue id), clues, tells, a response (1-3 lines, mood, optional revealed clue) for each of the nine intents, a lesson and a closing line.

## Proxy
`createIntentHandler({apiUrl, apiKey, fetchImpl, rateLimit, timeoutMs})` returns `(req) => {status, body}`. Provider contract: `docs/service/INTENT_RECOGNITION_REQUIREMENTS.md`. Node adapter reads at most 2 KB. Rate limit: 30 requests per client per minute (in-memory, per instance). Errors are sanitized to `bad_request`, `rate_limited`, `unavailable`, `not_configured`. Deployment target and a durable rate limiter are open items that need maintainer approval before public use.

## Visual direction
Candlelit gothic palette (ink, plum, wine, gold, candle, bone, ghost teal). Layered fog, flickering sconces, an arched door, a cloaked guest with SVG masks (five styles), a parchment missive with inspectable parts, wax-seal decision buttons. Reveal: mask splits in two with cracks, true face behind it. Reduced motion supported.
