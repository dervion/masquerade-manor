// SPDX-License-Identifier: AGPL-3.0-only
// Local stand-ins for verification only (no network, no cost): a Gemini generateContent/models.get endpoint and an
// Upstash Redis REST /pipeline endpoint (INCR, INCRBY, GET, PEXPIREAT). Never used by the game itself.
//   GEMINI_PORT=5190 REDIS_PORT=5191 node scripts/fakes/fake-providers.mjs
// Control: POST http://127.0.0.1:$GEMINI_PORT/__mode with body "ok" | "429" | "slow" | "404"; GET /__calls.
import { createServer } from 'node:http';

let mode = 'ok', calls = 0;
const store = new Map();
const body = (req) => new Promise((r) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => r(b)); });
const json = (res, status, obj, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(obj)); };

createServer(async (req, res) => {
  const b = await body(req);
  if (req.url === '/__mode') { mode = b.trim(); return json(res, 200, { mode }); }
  if (req.url === '/__calls') return json(res, 200, { calls });
  const pick = (line) => (/who|prove|identity/.test(line) ? 'verify_identity' : /link|url/.test(line) ? 'ask_link_destination' : /pay|money|card/.test(line) ? 'ask_payment_method' : 'none');
  if (req.url.startsWith('/v1/')) { // OpenAI Responses API stand-in
    if (req.headers.authorization !== 'Bearer fake-key') return json(res, 401, { error: { code: 'invalid_api_key' } });
    if (req.method === 'GET') return mode === '404' ? json(res, 404, { error: { code: 'model_not_found' } }) : json(res, 200, { id: req.url.split('/').pop(), object: 'model' });
    calls++;
    if (mode === '429') return json(res, 429, { error: { type: 'insufficient_quota' } }, { 'retry-after': '5' });
    if (mode === '404') return json(res, 404, { error: { code: 'model_not_found' } });
    if (mode === 'slow') await new Promise((r) => setTimeout(r, 4000));
    const j = JSON.parse(b);
    if (j.tools || j.store !== false || j.text?.format?.type !== 'json_schema' || j.text.format.strict !== true) return json(res, 400, { error: { code: 'bad_request' } });
    const intent = pick(JSON.parse(j.input[0].content).player_line.toLowerCase());
    return json(res, 200, { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ intent, confidence: intent === 'none' ? 0.1 : 0.92, abstained: intent === 'none' }) }] }], usage: { input_tokens: 600, output_tokens: 20, output_tokens_details: { reasoning_tokens: 0 } } });
  }
  if (req.headers['x-goog-api-key'] !== 'fake-key') return json(res, 403, { error: { status: 'PERMISSION_DENIED' } });
  if (req.method === 'GET') return mode === '404' ? json(res, 404, {}) : json(res, 200, { name: 'models/gemini-3.8-flash' });
  calls++;
  if (mode === '429') return json(res, 429, { error: { status: 'RESOURCE_EXHAUSTED' } }, { 'retry-after': '5' });
  if (mode === '404') return json(res, 404, {});
  if (mode === 'slow') await new Promise((r) => setTimeout(r, 4000));
  const j = JSON.parse(b); const line = JSON.parse(j.contents[0].parts[0].text).player_line.toLowerCase();
  if (!['minimal', 'low', 'medium', 'high'].includes(j.generationConfig.thinkingConfig.thinkingLevel) || j.tools) return json(res, 400, {}); // any valid level; tools never allowed
  const intent = /who|prove|identity/.test(line) ? 'verify_identity' : /link|url/.test(line) ? 'ask_link_destination' : /pay|money|card/.test(line) ? 'ask_payment_method' : 'none';
  json(res, 200, { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ intent, confidence: intent === 'none' ? 0.1 : 0.92, abstained: intent === 'none' }) }] } }], usageMetadata: { promptTokenCount: 600, candidatesTokenCount: 20, thoughtsTokenCount: 80 } });
}).listen(Number(process.env.GEMINI_PORT ?? 5190));

createServer(async (req, res) => {
  if (req.headers.authorization !== 'Bearer fake-token') return json(res, 401, { error: 'unauthorized' });
  const cmds = JSON.parse(await body(req));
  json(res, 200, cmds.map(([c, k, v, ...rest]) => {
    c = String(c).toUpperCase();
    if (c === 'EVAL') { // the limiter script (server/redisStore.ts LIMIT_SCRIPT): check all, then increment all
      const n = Number(v); const a = [k, v, ...rest].slice(2); const keys = a.slice(0, n), max = a.slice(n, 2 * n).map(Number);
      for (let i = 0; i < n; i++) if ((store.get(keys[i]) ?? 0) >= max[i]) return { result: i + 1 };
      for (const key of keys) store.set(key, (store.get(key) ?? 0) + 1);
      return { result: 0 };
    }
    if (c === 'INCR' || c === 'INCRBY') { const n = (store.get(k) ?? 0) + (c === 'INCR' ? 1 : Number(v)); store.set(k, n); return { result: n }; }
    if (c === 'GET') return { result: store.has(k) ? String(store.get(k)) : null };
    if (c === 'PEXPIREAT') return { result: 1 };
    return { error: `ERR unknown ${c}` };
  }));
}).listen(Number(process.env.REDIS_PORT ?? 5191));
console.log('fake providers up');
