---
inclusion: fileMatch
fileMatchPattern: "src/content/scenarios/*.json"
---
# Scenario authoring rules (Masquerade Manor)

Applies when a guest scenario is created or edited. Run `npm run audit:scenarios` and `npm run test:content` afterwards. The scenario-quality hook does this on save.

- **Evidence decides.** The verdict must follow from clues the player can find in the missive or by asking. Honest guests need at least two reassuring clues, and they should reward being checked: `verify_identity` or `callback_official` reveals one.
- **Honest guests may look suspicious.** Give each honest guest at least one `ambiguous` clue, so that over-suspicion is tested.
- **No costume predicts the verdict.** Mask style, channel and voice must each be used by both honest guests and impostors across the pool. Check the auditor's appearance-bias section before choosing them.
- **Transfer.** Prefer tells that already have a carrier on another channel, so the Manor can bring the trick back in a new costume. Avoid adding a sixth single-carrier tell.
- **Feedback.** Every clue note says why it matters. Every tell or reassuring clue must have a "where to find it" hint, and the lesson text should be specific to the guest.
- **Difficulty 3** keeps at least one tell behind a question.
- **Fiction only.** No real organisations, people, phone numbers or URLs, and never suggest that a real message is safe.
- After content changes, regenerate the manifests (`npm run manifests`). Changed lines need new voice clips, so tell the maintainer before editing dialogue that has already been recorded.
