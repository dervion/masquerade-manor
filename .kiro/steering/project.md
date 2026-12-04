---
inclusion: always
---
<!-- Public copy for the masquerade-manor repository. The steering Kiro actually used is preserved unchanged in the private development repository (dervion/kiroween2026); this copy differs only where it pointed to documents that are not published. See docs/submission/DEVELOPMENT_DISCLOSURE.md. -->

# Kiroween project steering (active, single application)

Active scope is in `scope.md`. This project is ONE application for the Kiroween 2026 hackathon (target category: Costume Contest; Frankenstein secondary). Two applications and a shared foundation are NOT required; Skeleton Crew is no longer targeted.

- Read docs/service/INTENT_RECOGNITION_REQUIREMENTS.md, docs/project/VERIFICATION.md (current state) and docs/submission/DEVELOPMENT_DISCLOSURE.md.
- Phase (when first written): concept awaiting maintainer approval. The concept was approved on 2026-11-29 and gameplay scope was frozen at the release candidate. Specs live under `.kiro/specs/<feature>/` (requirements, design, tasks).
- External intelligence is consumed only through documented APIs behind an adapter (`IntentService`). Treat providers as black boxes. Never request provider source, datasets, weights or internal documents. Never present mocks as real results. Credentials only in environment variables, never in the repo or browser bundle.
- Scenario correctness and educational content stay deterministic in application code. Never judge real messages or claim anything is safe.
- Record actual Kiro use and all substantive work in docs/contributions/kiro.md, append only, with: date and task, role and scope, starting and resulting commit, changed paths, sources, decisions, commands run and results, checks not run, evidence, risks, handoff. Preserve historical records of other agents and earlier phases.
- No publishing, deployment, pushes, tags, visibility changes, paid usage or destructive actions without maintainer authorization. Never add `.kiro` to `.gitignore`.
- The private development repository also holds earlier planning documents for other concepts (a shared foundation and two applications). They are historical, not part of this application, and are described in docs/submission/DEVELOPMENT_DISCLOSURE.md.
