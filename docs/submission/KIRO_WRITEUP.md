# How Kiro was used

This describes only what actually happened. Masquerade Manor was built in the **Kiro IDE** by one maintainer directing Kiro as the implementation agent, between 2026-11-29 00:30 and the date of this document (see the git history and `docs/contributions/kiro.md`). Kiro CLI, Kiro Web and Kiro Crew were not used. No custom agents, MCP servers or powers were used.

## Spec-driven development
`.kiro/specs/masquerade-manor/` holds the spec Kiro wrote before writing code and kept updating as it went:
- `requirements.md`: 14 requirement groups in "when / shall" form (arrival, investigation, intent policy, decisions, reveal, adaptive selection, Grimoire, accessibility, proxy, submission hygiene, the full night, audio and assets, interpreter transparency) and numbered acceptance criteria.
- `design.md`: layers, the service interface, the confidence policy, the scoring table and the adaptive-selection formula.
- `tasks.md`: milestones with checkboxes, marked done, partly done or open, including the things that were not done.

How it helped: the scoring table and the confidence thresholds (act at 0.70, ask "Did you mean" from 0.40, otherwise fall back to buttons) were decided in the spec first. The tests were then written straight from those numbers, so behaviour that drifted from the spec failed a test rather than slipping through. The spec is also where a scope boundary was written down once (the app never judges real messages) and then enforced in code and copy.

Compared with vibe coding: in the first vertical slice Kiro planned layers and interfaces before UI, and the external service sat behind an interface with a labelled mock from the first commit. Later, swapping in an HTTP adapter and a production proxy needed no change to game logic.

## A second spec, written from an audit (competition sprint)
`.kiro/specs/competition-excellence/` started from weaknesses found by auditing the finished game. The worst was that our signature feature, "The Manor remembers", showed a line on the door that gave away whether the guest was honest. The spec states each weakness, the requirement (R1 to R7), the design invariants and the tasks.

During verification:
- The demo command (`npm run demo:memory`) and a 2000-night measurement showed that the first fix described swaps that had not happened.
- A deliberately broken swap cap showed that the property tests were too gentle.
- A screenshot caught a layout collapse.

All of these were fixed and are listed in `docs/competition/KIRO_WORKFLOW_EVIDENCE.md`.

## Property-based tests
`tests/properties.test.ts` uses a seeded generator (no dependency, no shrinking) over 400 generated nights per property. It checks that:
- the honest share never changes and no guest repeats;
- the same seed gives the same night;
- different histories give different nights;
- the Manor never rewrites a guest the player has already met;
- at most two guests are swapped per night;
- every link from a mistake to a later guest is sound.

Mutation checks confirmed the tests fail when those rules are broken.

## Steering
Three always-included steering files in `.kiro/steering/`, plus one file-matched file:
- `scope.md`: the maintainer's scope. Work only on this application; external intelligence is a black box reached through a documented API; no provider-side work; no publishing, deploying or spending without approval.
- `project.md`: the active single-application plan, and the rule that scenario correctness stays deterministic.
- `evidence.md`: report only what was run; label mocks; no invented metrics.
- `scenario-quality.md` (`inclusion: fileMatch` on `src/content/scenarios/*.json`): the authoring rules for guests (evidence decides, honest guests may look suspicious, no costume predicts the verdict, transfer, feedback). It is included only while a scenario is being edited.

What made the biggest difference: the scope and evidence rules. They shaped concrete decisions, for example writing the intent fixtures independently and freezing them with a hash before any provider run, labelling the mock "MOCK" in the UI, and keeping a list of checks that were *not* performed in the verification record.

## Agent hooks
Three file-save hooks in `.kiro/hooks/`:
- `validate-content.kiro.hook`: when a scenario JSON file is edited, run the content schema tests.
- `regen-manifests.kiro.hook`: when scenarios or the voice cast change, regenerate the art, voice and sound manifests and run their sync tests.
- `scenario-quality.kiro.hook`: when a scenario changes, run the deterministic scenario auditor (`npm run audit:scenarios`). It checks evidence consistency, outcome ambiguity, appearance bias, feedback, difficulty and transfer coverage. Its first run found that both letter-carried guests were honest and that one voice was used only by impostors.

The same commands were run by hand throughout the build. **Whether the hooks fired automatically in the IDE was not confirmed**; the maintainer should check the hook panel before this claim is made publicly.

## What Kiro produced
Directed and reviewed by the maintainer, Kiro wrote the following (23 commits; summary and list in `docs/contributions/kiro.md`):
- the game engine and the 25 authored scenarios;
- the adaptive memory;
- most of the interface;
- the tests and verification scripts;
- the asset manifests, the intake gate and the publication safeguards;
- the original soundtrack, composed in code;
- the Gemini interpreter adapter;
- the Node and Vercel deployment code;
- most of the documentation.

Other agents contributed too, recorded in their own logs:
- Codex integrated the generated artwork and voice (ChatGPT Images, ElevenLabs) and made audits and fixes.
- Antigravity made portraits, the mobile layout and the atmospheric videos.
- ChatGPT did the early discovery.

Kiro also found and fixed its own defects through tests and browser checks. They are listed in `docs/project/VERIFICATION.md` and `docs/competition/KIRO_WORKFLOW_EVIDENCE.md`.
