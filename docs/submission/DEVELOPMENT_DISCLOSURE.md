# Development Disclosure

## Project
**Masquerade Manor: The Manor Remembers**. Kiroween 2026, Costume Contest.

## Development timeline
Masquerade Manor was conceived and developed during the Kiroween 2026 submission period. Project discovery began on November 25, 2026, and application development began on November 29, 2026.

The submitted application was developed specifically for this hackathon. No pre-existing proprietary application code, model weights, training datasets or intelligence foundation were incorporated into the submitted game.

Standard development frameworks, libraries and third-party services are documented in the repository (`THIRD_PARTY_NOTICES.md`, `package.json`).

## Development tools
Kiro was used for:
- spec-driven development;
- application implementation;
- steering and agent hooks;
- scenario validation;
- property-based testing;
- release preparation.

Additional development assistance:
- OpenAI Codex: independent code review, asset integration and testing;
- Antigravity: interface refinement and audiovisual improvements.

Kiro specifications, hooks and steering documents are in the root `.kiro/` directory. Kiro's contribution log is `docs/contributions/kiro.md`.

## Artwork and audio
The submitted game includes:
- artwork generated with ChatGPT Images;
- character dialogue and narration generated with ElevenLabs (Creator plan);
- cinematic videos generated with Google Gemini, including finished audiovisual compositions that incorporate ElevenLabs sound effects;
- an original soundtrack, composed in code (`scripts/render-soundtrack.mjs --release`);
- openly licensed (Kenney, CC0 1.0) and original procedural sound effects;
- built-in SVG artwork and synthesized audio fallbacks.

Standalone ElevenLabs sound-effect files and private production materials are excluded from this public release.

Asset origins, attribution and the applicable distribution terms are documented in `docs/assets/PROVENANCE.csv` and `THIRD_PARTY_NOTICES.md`.

## External AI services
The application supports optional external intent recognition, through the Google Gemini API or the OpenAI API. The public deployment uses Gemini.

The interpreter only maps a player's typed question to one of nine predefined investigation moves. Guest responses, evidence, adaptive encounters and verdicts are decided by the application's deterministic game engine.

No external model weights or training datasets are distributed with the application. All core gameplay is available without an API key or any external AI service.

## Public release
This repository contains the application-only Kiroween 2026 release.

The application source is licensed under GNU AGPL-3.0-only. Generated media and third-party assets remain subject to their own terms, as documented in `NOTICE`, `THIRD_PARTY_NOTICES.md` and the provenance register.

The public release excludes unrelated development projects, private research materials, credentials and internal production files.
