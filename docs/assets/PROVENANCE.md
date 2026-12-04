# Asset provenance and rights register

`PROVENANCE.csv` is the register. Add one row per external asset **before** it is committed to `public/assets/`.

Required for every externally generated image, voice line or sound effect:
- the generation service and plan or tier used, and the date
- the prompt or input reference (the matching row id from GRAPHICS_MANIFEST.md or AUDIO_MANIFEST.csv)
- the terms that apply to the output, as stated by the service on that date, including whether redistribution in an open-source repository and use in a public video are allowed
- whether it is approved for the public repository, and by whom

Generated art and audio are **not** automatically covered by the AGPL-3.0-only licence of the application. Only assets marked approved for public release belong in the public submission. External providers and separately licensed assets are excluded from the source-code grant and must be credited here and in THIRD_PARTY_NOTICES.

The release includes 48 ChatGPT Images WebPs (ChatGPT Plus), 299 ElevenLabs voice MP3s (Creator plan), 8 videos (Gemini video with an ElevenLabs sound mix, as combined productions), 8 original soundtrack files and the openly licensed sound effects. The maintainer approved them for public release on 2026-12-04; each row records `approved_by` and the file's SHA-256 hash. The 12 standalone ElevenLabs sound-effect files are not included.
