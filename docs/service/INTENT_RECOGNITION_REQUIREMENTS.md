# External service requirements: Masquerade Manor

Status (2026-12-04): the contract for the optional interpreter. It is implemented by the Gemini and OpenAI adapters (`server/gemini.ts`, `server/openai.ts`) and the custom-endpoint option, and checked by the frozen fixtures. The public deployment uses Gemini `gemini-3.5-flash-lite`. These are requirements for a black-box API. The application does not need, and must not request, provider source, datasets, weights or internal documentation. No capability is assumed to exist until the maintainer confirms an endpoint and contract.

## 1. `intent-recognition` (required for the headline experience)

**User-facing purpose.** The player types or speaks a question to a fictional masked guest at the door. The service maps it to one investigation move. The game then plays the authored reply for that move. The service never judges whether the guest is a scammer. All fictional scenario content and correctness stay in the application.

**Intent set (closed, versioned `v1`).**
| id | Example player utterance |
|---|---|
| `verify_identity` | "Who are you really? Prove it." |
| `callback_official` | "I'll ring the bank on its public number." |
| `question_urgency` | "Why does this have to happen right now?" |
| `ask_link_destination` | "Where does that link actually go?" |
| `ask_purpose` | "What exactly do you want from me?" |
| `ask_payment_method` | "Why do you need gift cards?" |
| `refuse_and_report` | "I'm reporting you." |
| `comply` | "Fine, here is my code." |
| `smalltalk_other` | "Nice weather." |

**Request.**
```json
{ "capability": "intent-recognition", "intent_set": "v1",
  "text": "who are you really? prove it", "locale": "en",
  "context": { "channel": "email" } }
```
Limits: `text` 1–200 characters. The text is fictional game input, with no personal data expected.

**Response.**
```json
{ "intent": "verify_identity", "confidence": 0.93,
  "alternatives": [ { "intent": "ask_purpose", "confidence": 0.04 } ],
  "abstained": false, "intent_set": "v1" }
```
Abstention: `{ "intent": null, "abstained": true, "confidence": 0.2 }` for gibberish, out-of-set input or low certainty.

**Confidence behavior.** Scores are in 0–1 and are documented by the provider as to meaning (calibrated or not). App policy: ≥0.70 act; 0.40–0.70 ask "Did you mean…?"; <0.40 or abstained show the move buttons.

**Quality (verified by application-side fixtures only).** The app will keep about 300 fictional utterances, with paraphrases, typos and off-topic input, as its own test data.
- Top-1 accuracy of at least 90% on in-set utterances.
- At least 95% abstention or low confidence on gibberish and out-of-set text.
- Wrong answers with confidence ≥0.70 below 3%.
- Stable results for the same input.

**Latency.** p50 ≤ 400 ms, p95 ≤ 800 ms. The app times out at 2.5 s.

**Errors and fallback.** HTTP 4xx and 5xx, timeout and malformed JSON all produce the button fallback, with a quiet notice that typed questions are unavailable. No retries beyond one. The app never invents an intent.

**Volume.** Development and testing about 5,000 requests. Judging and demo about 10,000 requests over the period, with bursts of about 5 requests per second. The proxy rate-limits per client.

**Operational needs.** An API key (held in the app's server-side proxy only), the provider's published terms, stated retention of request text, and written confirmation that this use is permitted.

## 2. `speech-synthesis` (optional)

**Purpose.** Spoken voice for the Doorkeeper and guests. Preferred use is offline pre-rendering of the authored lines into static audio files at build time. Real-time use is not required.

**Request.** `{ "text": "Good evening. May I see your invitation?", "voice": "<voice-id>", "format": "mp3" }` with text up to 300 characters.
**Response.** Audio bytes or a URL, with a content type and duration.
**Quality.** Clear and intelligible, with 2–3 distinct voices. Latency is not critical when pre-rendered. If used live, first byte within 1.5 s.
**Errors.** The app shows the text and plays no sound.
**Volume.** About 300 lines once.
**Rights.** Written confirmation that the generated audio can be redistributed in an open-source repository and a public video.

## 3. Not requested
Behavioral-pattern classification, regression, and risk scoring of real messages. The application handles mistake patterns with deterministic tags, and it does not assess real messages.
