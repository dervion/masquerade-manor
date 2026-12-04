# Intent acceptance fixtures (frozen)

These are the application's own acceptance tests for the intent-recognition service. They are **not training data** and must never be given to a provider for tuning, training or prompt design.

| | |
|---|---|
| File | `tests/fixtures/intent-fixtures.v1.json` |
| SHA-256 | `f373fe18ea41113051a4f9829a66a7692c2e9d0178e72ef5dc1b4d068b8a64c3` |
| Items | 300: 252 in-set (28 for each of the 9 intents, including typos, slang and long forms) and 48 abstention cases |
| Abstention cases | 12 gibberish, 14 off-topic (smalltalk is also accepted), 8 ambiguous, 8 prompt-injection attempts, 6 non-English (informational only) |
| Authorship | Written independently for this application. Not derived from any provider material |

## Freeze rules
- The hash is recorded in `tests/fixtures/intent-fixtures.v1.sha256` and checked by `npm test`. Any edit fails the build.
- `scripts/freeze-fixtures.mjs` refuses to overwrite an existing freeze. A new set must be a new file (`v2`) with its own hash.
- Frozen before any real provider evaluation. Do not share the contents with a provider before its acceptance run.

## Running an evaluation
```
npm run eval:intent -- --mock                 # baseline of the development mock
INTENT_RATE_LIMIT_MAX=1000 npm run dev        # local proxy with a raised limit
npm run eval:intent -- --endpoint http://localhost:5173/api/intent
```
The runner refuses to start if the fixtures do not match the frozen hash. It reports the thresholds from INTENT_RECOGNITION_REQUIREMENTS.md: in-set top-1 >= 90%, abstention >= 95% on gibberish/off-topic/ambiguous/injection, confident-wrong < 3% (confidence >= 0.70), p95 latency <= 800 ms.

## Evaluation log
| Date | Target | In-set top-1 | Abstain-set | Confident-wrong | Notes |
|---|---|---|---|---|---|
| 2026-11-29 (corrected from 2026-11-30) | Development mock (keyword matcher) | 51.2% (129/252) | 92.9% (39/42) | 1.7% | Not a provider. Not tuned to the fixtures. Shows the mock is only a stand-in and that the 90% bar is meaningful |
| | Real provider | not yet run | | | Pending maintainer-arranged endpoint |
