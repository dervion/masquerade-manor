# Masquerade Manor: The Manor Remembers

**Play it: https://masquerade-manor.vercel.app**: no account or key needed. Typed questions are answered by a live interpreter when available; the nine preset moves always work.

*Every scam wears a mask.*

**Masquerade Manor: The Manor Remembers** is an adaptive cybersecurity awareness game set in a fictional gothic fantasy world, where modern scams and social engineering techniques take on historical disguises.

You are the doorkeeper of a haunted masquerade. Inspect suspicious messages, question masked guests and decide whom to **Admit**, **Bar** or **Unmask**. Every mistake has consequences: candles go out, the Manor darkens, and a deception technique you missed may return through a different communication channel. The costumes stand for deceptive identities, and the Manor's memory gives you another chance to recognise the same manipulation in a new form.

*Technology changes. Deception does not. The Manor remembers.*

Built for the Kiroween 2026 hackathon, **Costume Contest** category.

**How to play:** read the missive and tap underlined words to inspect them. Use a move to question the guest, such as asking for proof of identity or offering to call back. Then Admit an honest guest, Bar an impostor, or Unmask one when you have found the proof. Mistakes snuff out candles. Keep the manor lit until dawn.

All guests and messages are fictional. This is a game. It does not check real messages and never says anything is safe. Progress is stored only in your browser.

## Play
```bash
npm install
npm run dev          # http://localhost:5173
```
All ten guests and all endings are playable with preset moves. Typed questions are optional and require a configured interpreter or the labelled development mock.

## How it works
- **Authored and deterministic:** 25 guests, their clues, replies, tells and lessons are written by hand and validated by tests. The correct decision always comes from the evidence in the scenario, never from a model.
- **Adaptive ("The Manor remembers"):** after you admit an impostor, another guest carrying a missed trick can appear later that night. The game prefers a different channel when one is available. Across nights, a seeded, explainable weighting sends guests that carry tells you have missed. About a third of every night stays honest, guests you have already met are never changed, and the reason a guest was sent is shown only after your decision. The Grimoire explains all of this in plain language. See `npm run demo:memory`.
- **Typed questions (optional):** a language model maps what you type to one of the nine moves. It never decides a verdict. Supported providers: Gemini and OpenAI (`gpt-6-luna`), both server-side only. The public deployment uses Gemini `gemini-3.5-flash-lite` with minimal thinking; the code default is `gemini-3.8-flash`. If the interpreter is unavailable, unsure or not configured, the move buttons take over and nothing is lost. The UI always shows whether the interpreter is a `MOCK`, `LIVE` or unavailable. **No API key is needed to play.**
- **Art and sound:** this repository includes the game's finished media:
  - 48 painted portraits and illustrations (ChatGPT Images);
  - 299 voiced lines and narration (ElevenLabs);
  - 8 cinematic stage and ending videos (Gemini video with an ElevenLabs sound mix);
  - an original four-state soundtrack, composed in code (`scripts/render-soundtrack.mjs --release`);
  - openly licensed sound effects (Kenney CC0).

  They load from `public/assets/` through a manifest. If any file is missing, the game falls back to built-in SVG art, synthesized sound and on-screen text. The media are **not** covered by the AGPL: each file's source, terms and approval are recorded in `docs/assets/PROVENANCE.csv`.

## Configuration
Copy `.env.example` to `.env`. The service credential stays server-side in a small rate-limited proxy (`server/`) and is never sent to the browser. With no configuration the app runs with move buttons only, or with a clearly labelled development mock in `npm run dev`.

## Run in production
```bash
npm run build && npm run build:server
RATE_LIMIT_DB=./limits.sqlite npm start   # http://localhost:8080
```
One Node 22 process serves the game, the rate-limited proxy (durable limits in SQLite), `/readyz` and `/healthz`. Without a key, the game offers the nine moves. With `GEMINI_API_KEY` (or `OPENAI_API_KEY`) set, typed questions show **LIVE**.

**Vercel:** import this repository with framework preset "Other"; `vercel.json` sets the build. With no environment variables, the game runs with the moves. For typed questions, set:
- `GEMINI_API_KEY`;
- an Upstash Redis database (`UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`) for durable limits;
- `CLIENT_ID_SALT`.

**Fly.io** uses the `Dockerfile`. All settings are in `docs/deploy/DEPLOYMENT.md`.

## Tests and checks
```bash
npm test                         # unit, content, memory, property-based, balance, audio, assets, intake, proxy, server, contrast, UI flow
npm run balance                  # strategy simulation over 500 seeded nights
npm run verify:browser           # Chrome: full nights, endings, mobile, keyboard, zoom, axe, rendered contrast, failure modes
npm run eval:intent -- --mock    # frozen acceptance fixtures (docs/service/FIXTURES.md)
npm run assets:check             # checks supplied art and audio against the manifests
npm run audit:scenarios          # scenario quality: evidence, ambiguity, appearance bias, feedback, transfer
npm run demo:memory              # prints a real 'Manor remembers' sequence from the game code
```

## Built with Kiro
Specs (`.kiro/specs/masquerade-manor`), steering (`.kiro/steering`) and an agent hook (`.kiro/hooks`) drove the build. See `docs/contributions/kiro.md` for an honest record of what was done and what was not.

## Licence
Copyright (c) 2026 Mark Benronnery Arevada.

The Masquerade Manor Hackathon Edition is free software under the **GNU Affero General Public License, version 3 only** (`AGPL-3.0-only`; full text in `LICENSE`). If you run a modified version for others over a network, you must offer them its source. The app shows a "Source code" link for this; set `VITE_SOURCE_URL` to your repository.

The licence covers the application material in this repository. It does not cover the separately operated intent-recognition service, generated or third-party art and audio (`docs/assets/PROVENANCE.csv`), third-party software (`THIRD_PARTY_NOTICES.md`), or other editions and content that are not in this repository. See `NOTICE`.

Issues are welcome. Pull requests are not accepted at present; see `CONTRIBUTING.md`.

## Disclosures
Development history, pre-existing work and dependencies: `docs/submission/DEVELOPMENT_DISCLOSURE.md`.
