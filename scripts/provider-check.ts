// SPDX-License-Identifier: AGPL-3.0-only
// Confirms that the configured model is available to this API key (Gemini or OpenAI), using models.get only.
// It generates no content, so it consumes no tokens. The key is read from the environment and never printed.
//   GEMINI_API_KEY=... npm run provider:check     (or OPENAI_API_KEY=...; GEMINI_MODEL / OPENAI_MODEL optional)
import { upstreamFromEnv } from '../server/upstream';

const choice = upstreamFromEnv(process.env);
if (!choice.checker) { console.error(choice.problem ?? 'Set GEMINI_API_KEY or OPENAI_API_KEY (and optionally the model).'); process.exit(2); }
const c = choice.checker;
try {
  const ok = await c.modelAvailable(AbortSignal.timeout(10_000));
  console.log(JSON.stringify({ date: new Date().toISOString(), ...choice.describe, available: ok }));
  process.exit(ok ? 0 : 1);
} catch (e) {
  console.error(JSON.stringify({ provider: choice.describe.provider, model: c.model, available: 'unknown', error: e instanceof Error ? e.message : 'error' })); // a failure kind only, never the key
  process.exit(1);
}
