# Masquerade Manor audio production

The standalone [utility](../../scripts/elevenlabs-audio.py) runs on macOS or Linux with Python 3.10+ and FFmpeg (`ffmpeg`, `ffprobe` and the `libmp3lame` encoder). It reads the [dialogue](AUDIO_MANIFEST.csv) and [effects](SFX_MANIFEST.csv) manifests directly and follows the [P1 handoff](the asset production handoff (internal)). It writes beneath Git-ignored `local-data/elevenlabs/<workspace>/`, using `default` unless `--workspace` is supplied before the subcommand.

## Plan offline

From the repository root:

```sh
python3 scripts/elevenlabs-audio.py plan --phase A
python3 scripts/elevenlabs-audio.py plan --phase B
python3 scripts/elevenlabs-audio.py plan --phase C --max-priority 2
python3 scripts/elevenlabs-audio.py plan --phase D
```

`run --phase A --dry-run` also produces the offline plan. Both forms run without a key or network and write no files. To simulate another rate, use `--speech-model eleven_flash_v2_5`, `--speech-rate` (credits per character) or `--sfx-rate` (credits per requested second). Repeat `--id` to plan an exact subset of the selected phase. Within each phase, requests run in ascending priority and preserve manifest order within each priority for production.

| Phase | Selection | Assets | Multilingual v2 / SFX v3 credits | Flash v2.5 credits |
| --- | --- | ---: | ---: | ---: |
| A | One audition per role | 8 | 755 | 379 |
| B | 7 narration lines and 25 arrivals | 32 | 3,304 | 1,659 |
| C | P2 only, `--max-priority 2` | 75 | 5,933 | 2,984 |
| C | P2 and P3, default | 267 | 16,913 | 8,521 |
| D | P1 effects and warm ambience, default | 12 | 1,996 | |
| D | All effects and ambience, `--max-priority 3` | 26 | 8,856 | |

These are fresh-workspace estimates for one request per asset, before account or voice-specific modifiers. They use 1 credit per character for Multilingual v2, 0.5 for Flash v2.5 and 40 per requested second for SFX, rounded up per request. Verify rates against the intended account and promotional balance. ElevenAPI also offers USD billing. The CLI budget caps local estimates for a specific plan in a workspace, and the provider controls actual billing. [Subscription pricing](https://elevenlabs.io/pricing), [API pricing](https://elevenlabs.io/pricing/api), [SFX rates](https://elevenlabs.io/docs/overview/capabilities/sound-effects).

## Proposed casting

These Infinity voice IDs are from ElevenLabs’ published replacement list. Availability in the intended workspace and fit remain to be checked. The [voice map](ELEVENLABS_VOICES.json) fixes each ID, representative line, stability, similarity and speed. Use `--voice-map` to review an alternate JSON file. [ElevenLabs voice list](https://elevenlabs.io/docs/help-center/product/voices/my-voices/what-are-default-voices).

| Role | Proposed voice | Voice ID | Audition line ID |
| --- | --- | --- | --- |
| The Doorkeeper's Thought | Sawyer | `8dEUmyPMdDdK91vboYih` | `narrator.act.dusk` |
| The Official | Alicia | `BFd5oBc2DDna33pSi4Gf` | `authority-agent-raven.arrival` |
| The Hurried | Finley | `fnYMz3F5gMEDGMWcH1ex` | `honest-sexton-pell.arrival` |
| The Charmer | Florence | `22N9cF8z0o7y23njdyaY` | `familiar-lord-valmont.arrival` |
| The Friendly | Maisie | `QtY3JBOUKEB5xzrRfOKc` | `authority-magister-lumen.arrival` |
| The Distressed | Jade | `g7LVvkPWALzPxOQbF6OE` | `emotional-odette.arrival` |
| The Elder | Wyatt | `FrS6cKLB1wg4WYgPa9GW` | `honest-archivist-thistle.arrival` |
| The Unmasked | Warren | `7QN34D2r3hCNwbOYIeK0` | `authority-agent-raven.closing` |

The [game defines eight voices](../../src/content/voices.json). The manifest assigns 299 lines to seven voices, with every closing line assigned to the Doorkeeper. Phase A uses Raven’s unchanged closing line for The Unmasked audition. B and C follow manifest casting. All TTS requests send the exact dialogue as text. Stage directions and emotional-delivery notes remain reference material for listening review. The tool applies the role’s settings consistently.

A local voice map can include an optional `character_overrides` object that maps manifest character IDs to voice IDs. The override uses the role’s settings and applies to the guest’s arrival and replies in Phases B and C. The original role mapping still governs auditions and Doorkeeper narration, including guest closing lines.

## Generate one approved phase

1. Set `ELEVENLABS_API_KEY` in your shell. For example, in zsh you can enter it without echoing the key or storing it in shell history.

   ```zsh
   read -rs 'ELEVENLABS_API_KEY?ElevenLabs API key: '
   export ELEVENLABS_API_KEY
   python3 scripts/elevenlabs-audio.py voices
   python3 scripts/elevenlabs-audio.py voices --search Sawyer
   ```

2. Check the intended workspace’s API access, plan and applicable promotion. Add the selected Infinity voices to My Voices if they are missing from `voices`. This listing uses the paginated voice search endpoint and makes no generation requests. A speech batch checks its selected IDs before the first POST. [Voice search API](https://elevenlabs.io/docs/api-reference/voices/search).
3. Have the maintainer approve the mapping, model, plan digest and budget. Set `AUDIO_APPROVED_PLAN`, `AUDIO_APPROVED_CREDITS`, `AUDIO_ACCOUNT_PLAN` and `AUDIO_TERMS_REF` to those reviewed values. The terms reference should include the applicable terms and their review date, plus a local reference for any private offer. Leave keys and private account identifiers out of all four values. For example, to run the approved Phase A plan:

   ```sh
   python3 scripts/elevenlabs-audio.py run --phase A \
     --approved-plan "$AUDIO_APPROVED_PLAN" --budget "$AUDIO_APPROVED_CREDITS" \
     --account-plan "$AUDIO_ACCOUNT_PLAN" --terms-ref "$AUDIO_TERMS_REF" --batch-size 8
   ```

4. Review the auditions before approving B. For B, C and D, pass that phase’s own digest and budget. Use the same selection and rate options from its dry run. Phase A stages samples under `auditions/public/assets/`. B through D stage production audio under `production/public/assets/`. Both preserve the manifest’s filenames. The estimate for B includes fresh production requests for all 32 lines.

Requests run serially and at least one second apart by default. Set `--interval` before the subcommand to change the spacing. The CLI stops at the first error and displays `Retry-After` when the service sends it. Each invocation with generation requests creates a separate `runs/<timestamp>/events.jsonl` containing reservation, response, validation and error records. Where supplied, the log includes the provider’s request ID and billing-related response header. It omits the API key and dialogue.

Re-run the same approved command to resume. Completed valid MP3s are skipped, including valid files staged manually. Provenance for a manually staged file requires separate evidence. A validated response interrupted during installation is recovered locally. An invalid existing file is preserved for inspection. If a prior request has no validated audio, inspect the run log, local response files and ElevenLabs history or usage. An authorized paid retry requires `--retry-uncertain <ID>` and room in the approved budget for both the earlier reservation and the new attempt. Keep the same workspace and plan when resuming. A changed selection or recipe produces a new digest and requires a fresh budget decision that accounts for any earlier attempts.

For a new take of a completed audition, use a fresh `--workspace` and select the audition line with `--id`. Plan the new take before approval. The original clip and its generation record stay in the first workspace.

## Audio validation and effects

The utility probes and decodes MP3s with FFmpeg, checks for mono/stereo at 44.1 or 48 kHz, and checks durations and intake size limits. Voice clips must be 0.3–30 seconds long, with warnings for unusual duration relative to word count. SFX durations permit a small tolerance for MP3 framing. Compare each recording to the authored line and listen for timing, pronunciation, noise and loop seams before approving it.

The SFX API documents a 0.5–30 second duration range for explicit requests. The utility requests a 30-second looping source for each 60-second ambience file, repeats it locally and encodes a 60-second MP3. For the optional 0.2-second UI click it requests 0.5 seconds and trims locally. Those credits are based on the requested lengths. [Create sound effect API](https://elevenlabs.io/docs/api-reference/text-to-sound-effects/convert), [Create speech API](https://elevenlabs.io/docs/api-reference/text-to-speech/convert).

## Listen in the local game

Run `npm run dev:audio` from the repository root and open [the local audio preview](http://127.0.0.1:5178). This generates an asset manifest in the ignored `local-data/elevenlabs/audio-current/public/assets/` directory and serves it on loopback. Turn on **Sound**, **Music**, and **Narration** for the tracks you want to review. Other manor states use synthesized ambience when their recordings are absent. The standard build uses `public/`.

## Rights and provenance review

Public terms were reviewed on 2026-11-29. The maintainer confirmed the Creator plan was active when the recordings were generated. The account balance, actual billing, and terms of any ElevenLabs offer remain unverified. The official Kiroween rules describe a Kiro credit offer. The standard ElevenLabs terms allow additional conditions at issuance. [Kiroween rules](https://kiroween.devpost.com/rules), [EEA terms](https://elevenlabs.io/terms-of-use-eu), [non-EEA terms](https://elevenlabs.io/terms-of-use), [ElevenAPI terms](https://elevenlabs.io/elevenapi-terms).

- **Commercial use.** ElevenLabs’ public guidance generally permits output generated on paid plans, subject to rights in inputs and outputs, service terms, and the use policy. Free-plan output is limited to noncommercial use. Beta output has separate restrictions. Apply the account’s actual plan and offer to the specific generation. [Publishing guidance](https://elevenlabs.io/docs/help-center/legal/can-i-publish-the-content-i-generate-on-the-platform), [use policy](https://elevenlabs.io/use-policy).
- **Public playback.** Review the public game and YouTube video against the applicable terms. Free-plan public sharing is subject to noncommercial use and ElevenLabs title attribution under its public guidance. Check for separate terms or attribution obligations for the actual plan or offer. A browser game can also expose its MP3 URLs directly, so consider downloadable access for the deployment. [Publishing guidance](https://elevenlabs.io/docs/help-center/legal/can-i-publish-the-content-i-generate-on-the-platform).
- **Downloadable MP3 redistribution.** The standard terms address output rights as between the customer and ElevenLabs. Before including standalone files in GitHub or exposing them from a deployed game, confirm the rights to distribute the files under the actual offer and terms. For a public repository, confirm what downstream users may do and document the applicable asset terms separately from the source-code license. [EEA terms](https://elevenlabs.io/terms-of-use-eu), [non-EEA terms](https://elevenlabs.io/terms-of-use), [project provenance policy](PROVENANCE.md).
- **Sound effects and ambience.** ElevenCreative Exhibit 4 covers sound effects through the API. It allows use as part of a larger production, subject to the plan and agreement, and restricts making the output available as isolated files or as a sound collection outside its stated exceptions. Review the deployment's direct MP3 access before public release. [ElevenCreative Terms, Exhibit 4](https://elevenlabs.io/creative-terms#exhibit-4-sound-effects).

After generating a batch, write a review CSV locally:

```sh
python3 scripts/elevenlabs-audio.py provenance
```

Each export is a new `provenance-review-*.csv` file with the canonical register’s columns. It covers production files with matching hashes and generation receipts, flags any existing register coverage, and records model, request ID when available, and any local edit. Draft rows keep `redistribution_permitted` and `approved_for_public` at `no` with `approved_by` blank. After separate maintainer approval, merge accepted rows into [PROVENANCE.csv](PROVENANCE.csv) and follow the [intake handoff](the asset production handoff (internal)). Only approved files should be copied out of local staging.

## Verification

```sh
python3 -m unittest discover -s tests -p 'elevenlabs_audio_test.py' -v
```

The offline regression tests exercise authored text and path mapping, plan approval, cumulative estimates, resuming, interrupted installs, invalid existing files, provenance drafts, and the FFmpeg repeat and trim steps. They use local synthetic fixtures and a mocked provider.
