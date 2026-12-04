# Deployment

Status (2026-12-04): **live on Vercel at https://masquerade-manor.vercel.app** (see "Vercel" below). The Fly.io option further down is prepared and verified locally but not deployed.

## What is deployed
One Node 22 process (`server/prod.ts`, bundled to `dist-server/prod.mjs` by `npm run build:server`) that serves:
- the built game (`dist/`) with a strict Content-Security-Policy and other security headers, immutable caching for hashed files
- `POST /api/intent`, the proxy to the maintainer's intent-recognition service
- `GET /healthz` (liveness) and `GET /readyz` (configuration flags and counters, no secrets)

HTTPS is terminated by the host. The credential lives only in host secrets and environment variables.

## Requirements and how they are met
| Requirement | Implementation | Verified locally |
|---|---|---|
| HTTPS | Host terminates TLS (`force_https`); server sends HSTS | HSTS header yes; TLS needs the host |
| Server-side credentials | `INTENT_API_KEY` read from env, sent only as `Authorization` upstream | Not in bundle, responses, readiness or logs |
| Durable rate limiting | SQLite file on a volume (`RATE_LIMIT_DB`), WAL mode, transactional check-and-increment | Counts survive a restart; two limiter instances share one file |
| Global request limits | Rules: 30/min and 400/day per client, 600/min and 20,000/day globally (override with `RATE_LIMITS`) | Per-client and global limits enforced, `Retry-After` sent, refused requests do not consume budget |
| Timeout handling | Upstream 2.5 s abort; server `headersTimeout` 5 s, `requestTimeout` 10 s, sweep every 1 s | Half-sent request closed with 408 after 5.2 s; upstream timeout returns 502 |
| Abuse prevention | POST only, `application/json` only, 2 KB body cap, 1-200 char text, known channel, optional `ALLOWED_ORIGIN`, circuit breaker (5 upstream failures opens it for 30 s) | 405, 415, 403, 413, 400 and circuit opening all tested |
| Sanitised logs | One JSON line per request: time, status, outcome, latency, 8 characters of a salted HMAC of the client address | No player text, IP or key in logs (tested) |
| No retention of player text | Text is forwarded and never written to disk or logs; the limiter stores only salted client ids and counters with expiry | By code and by test |
| Health checks | `/healthz`, `/readyz`; Docker `HEALTHCHECK`; Fly HTTP check | Both endpoints tested |
| Manual-control fallback | Any 4xx/5xx, timeout or unconfigured provider leaves the move buttons working | 53 Chrome checks against the production build, including every failure mode |

## Options compared
Prices fetched 2026-11-29 from the providers' own pricing pages. They change; check again before approving.

| | A. Fly.io, one always-on machine + volume (**recommended**) | B. Cloudflare Workers + static assets + Durable Object limiter | C. Vite preview or a free tier that sleeps |
|---|---|---|---|
| Code changes | None. Runs the verified `server/prod.ts` as is | Port the proxy and limiter to the Workers runtime (new code, not verifiable here without Cloudflare's tooling) | None |
| Durable limits | SQLite on a volume (verified) | Durable Object storage (strongly consistent) | No |
| Cold starts for judges | None (`min_machines_running = 1`) | None | Yes, or no durability |
| Scaling | Single machine. Do not scale out without moving the limiter (counters are per volume) | Global | n/a |
| Listed price | `shared-cpu-1x` 256 MB: $2.19 per 30 days; 1 GB volume: $0.15/month; first 10 certificates free; egress $0.02/GB in North America and Europe | Free plan: 100,000 Worker requests/day, static asset requests free, SQLite Durable Objects available on the free plan | Varies |
| Free allowance | Free plan gives $5 of usage a month once a card is on file | Free plan | |
| Account needs | Credit card on file | Cloudflare account | |

Render and AWS were not compared: Render's pricing page did not load, and AWS would need several services (CDN, function, table) for the same result. Neither is needed.

### Recommendation
**Option A.** It deploys the exact server that was tested, has no cold starts during judging (16 December 2026 to 29 January 2027) and is the simplest to reason about. Keep it to one machine.

### Estimated cost, Option A
| Item | Per month | Through judging (about 2.5 months, to early February) |
|---|---|---|
| Machine (always on) | $2.19 | about $5.50 |
| Volume, 1 GB | $0.15 | about $0.40 |
| Egress (assumed under 5 GB: the bundle is 44 kB gzipped and assets are optional) | under $0.10 | under $0.25 |
| **Hosting subtotal** | **about $2.35** | **about $6** |
| Fly Free plan allowance | minus up to $5 | |
| **Likely hosting bill** | **$0**, if the allowance applies to the account | |

**Not included:** the intent-recognition provider's charges, which are arranged by the maintainer. The global daily cap (20,000 requests) bounds them: the worst case is 20,000 times the provider's per-request price, per day. The service requirements estimate about 15,000 requests in total.

## Steps when approved (not performed)
1. Create the Fly app, a 1 GB volume `mm_data` in the chosen region, and copy `deploy/fly.toml` to the root with the real name and `ALLOWED_ORIGIN`.
2. `fly secrets set GEMINI_API_KEY=… CLIENT_ID_SALT=$(openssl rand -base64 32)` (or `INTENT_API_URL=… INTENT_API_KEY=…` for a custom endpoint)
3. `fly deploy`, then check `/healthz`, `/readyz` (`limiter: "sqlite"`, `upstreamConfigured: true`) and play one night.
4. Run `npm run eval:intent -- --endpoint https://<host>/api/intent` against the frozen fixtures, with a temporary `RATE_LIMITS` override if needed.
5. Set a spending alert at the provider and on Fly.

## Not verified
- The Docker image was never built (no container runtime available). The same steps were run directly on Node.
- Nothing was run on Fly.io or any other host. TLS, the Fly proxy header and the volume are untested.
- No load test beyond 35 sequential requests. The limiter is synchronous SQLite, which is ample for a hackathon but not measured under concurrency.

## Live interpreter: Gemini (in production since 2026-12-04 with `gemini-3.5-flash-lite`; the fixture evaluation has not been run)
**What the server sends** (`server/gemini.ts`, docs fetched 2026-12-02): `POST https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent`, key in the `x-goog-api-key` header (never in the URL), body:
- `systemInstruction`: the nine moves and the abstention and prompt-injection rules, written from `src/domain/intents.ts` and the service requirements (not from the frozen fixtures);
- `contents`: `{"guest_arrived_by": <channel>, "player_line": <text ≤ 200 chars>}` as data;
- `generationConfig`: `thinkingConfig.thinkingLevel: "low"`, `maxOutputTokens: 512` (includes thinking), `responseFormat.text` with `mimeType: "APPLICATION_JSON"` and a schema `{intent: enum of the 9 ids + "none", confidence: number, abstained: boolean}`;
- no `tools` and no `toolConfig`: no search, grounding, URL context, code execution or function calls.

**Configuration** (server environment only; see `.env.example` and `server/upstream.ts`):

| Variable | Default | Notes |
|---|---|---|
| `GEMINI_API_KEY` | none | Required. Use a **paid-tier** key: on the free tier Google states that content is used to improve its products |
| `GEMINI_MODEL` | `gemini-3.8-flash` | The only place the model is named. Change it here when Google retires a model |
| `GEMINI_THINKING_LEVEL` | `low` | `minimal`, `low`, `medium` or `high`. `minimal` is the fastest; it is refused for `gemini-3.8-flash` and Gemini 4 models, which reject it. **If 3.8 Flash times out** (the game's 2.5 s limit): set `GEMINI_MODEL=gemini-3.5-flash-lite` and `GEMINI_THINKING_LEVEL=minimal` (stable, no shutdown date announced as of 2026-12-04; $0.30 / $2.50 per 1M tokens) |
| `GEMINI_MAX_OUTPUT_TOKENS` | `512` | Hard cap per request including thinking; capped at 4,096 |
| `INTENT_TOKEN_BUDGET` | `3000000` per day | Global across all players: per process on the Node server (Fly.io), shared through Upstash on Vercel. Checked before each call; failed answers that were billed (truncated, malformed) count too. Beyond it the game offers the moves |
| `INTENT_PROVIDER` | automatic | `custom` forces the original endpoint (`INTENT_API_URL`, `INTENT_API_KEY`) |
| `RATE_LIMITS` | 30/min and 400/day per client, 600/min and 20,000/day globally | Unchanged |

**Failure handling.** Any failure leaves the move buttons working; no retries (the requirements allow at most one, and the game's budget is 2.5 s).
- 429 quota: the proxy stops calling for at least 60 s, or the `Retry-After` value.
- 404 (model retired or not available to the key): the interpreter is reported as not ready in `/readyz`, so new games start with the moves. It is rechecked every 10 minutes with `models.get`.
- 401 or 403: stop for 10 minutes.
- Timeouts, 5xx and malformed or truncated answers count towards the existing circuit breaker (5 failures, 30 s).
- A prompt blocked by Google's safety filters becomes an abstention.
- The model's answer is validated by the existing parser. An unknown intent or an out-of-range confidence never reaches the game.

**Privacy and logs.** Player text is sent to Google and never logged or stored by this server. Logs carry the route, status, failure kind (for example `unavailable:quota`), duration and a pseudonymous client prefix. `/readyz` shows the provider, model, thinking level, model availability and token counts, never the key.

**Steps, in order (each needs the maintainer):**
1. Create a Gemini API key on a paid billing account and set a budget alert in Google Cloud.
2. `GEMINI_API_KEY=… npm run provider:check` (alias `gemini:check`). This calls `models.get` only, which generates nothing and uses no tokens. Exit 0 means the model is available to this key.
3. **Paid evaluation (needs approval):**
   `npm run build && npm run build:server`
   `GEMINI_API_KEY=… RATE_LIMITS='[{"name":"eval","scope":"client","max":1000,"windowMs":60000}]' PORT=5175 npm run start`
   `npm run eval:intent -- --endpoint http://localhost:5175/api/intent --authorized-paid-run`
   The script refuses without `--authorized-paid-run`. It checks the fixture hash, sends the 300 frozen items, applies the unchanged thresholds, and prints token use and the cost at both price periods.
4. With the result: deploy (`fly secrets set GEMINI_API_KEY=…`), check `/readyz` shows `"upstreamConfigured": true` and `"modelAvailable": true`, and play one night with typed questions.

**Estimated cost** (before measurement; standard tier, official prices fetched 2026-12-02). One request is about 550 to 650 input tokens (2,590 characters sent) and 20 output tokens plus low-level thinking, which is not yet measured.

| | gemini-3.8-flash until 2026-12-31 | from 2027-01-01 | gemini-3.5-flash-lite |
|---|---|---|---|
| Price per 1M tokens (input / output incl. thinking) | $0.75 / $3.75 | $1.50 / $7.50 | $0.30 / $2.50 |
| Per request (600 in; 70 to 320 out incl. thinking) | $0.0007 to $0.0016 | $0.0014 to $0.0033 | $0.0004 to $0.0010 |
| The 300-item evaluation | $0.20 to $0.48 | | $0.11 to $0.30 |
| 10,000 judging requests | $7 to $16 | $14 to $33 | $4 to $10 |

Judging runs from 2026-12-16 to 2027-01-29, so most judging traffic falls in the 2027 price period. At the 2027 prices the default daily token budget caps spending at about $7 (mostly input) to $22 (all output) per day.

**If gemini-3.8-flash fails the frozen thresholds, latency (p95 ≤ 800 ms) or cost,** `gemini-3.5-flash-lite` is the candidate to report next. It is stable, with no shutdown date announced, and it defaults to `minimal` thinking, which should be faster. Switching is one variable (`GEMINI_MODEL=gemini-3.5-flash-lite`; set `GEMINI_THINKING_LEVEL` as evaluated), but only with your approval and after its own fixture run. **Latency is the main risk:** thinking adds time, and the app times out at 2.5 s.

## Vercel: live at https://masquerade-manor.vercel.app (deployed by the maintainer, 2026-12-04)
**Deployment record (observed by Kiro from outside; the Vercel dashboard was not accessed):**

| | |
|---|---|
| Source | public repository `dervion/masquerade-manor`, single release commit `7c36843` |
| Host | Vercel, Build Output API (this section's build), Node 22 function `api/index` |
| Interpreter | Gemini `gemini-3.5-flash-lite`, thinking `minimal`, `maxOutputTokens` 512 |
| Limits | Upstash Redis (Vercel Marketplace): `limiter: "redis"`, `budget: "redis"`; daily token budget 1,000,000 |
| Origin check | requests from other origins are refused (403), so `ALLOWED_ORIGIN` is set |
| Environment variables set by the maintainer (inferred from `/readyz`) | `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_THINKING_LEVEL`, `INTENT_TOKEN_BUDGET`, Upstash (`KV_REST_API_*`), `CLIENT_ID_SALT`, `ALLOWED_ORIGIN`. Values are never recorded here |

**How it came up (each step read from the live `/readyz`):**
1. **First deploy:** game served, the moves only. `/readyz`: "set UPSTASH_REDIS_REST_URL…".
2. **Upstash connected:** `limiter: "redis"`. `/readyz`: "set CLIENT_ID_SALT…".
3. **Salt set:** `upstreamConfigured: true` with `gemini-3.8-flash`, low thinking. The first typed question failed with `timeout` (the game's 2.5 s limit), and the game fell back to the moves as designed.
4. **Faster model:** `minimal` thinking was allowed for models that support it (commit `f5b41b5`), and the maintainer set `gemini-3.5-flash-lite` and `minimal`. The next typed question succeeded: 1 request, `ok` 1, 0 failures; 474 tokens (443 prompt, 31 output, 0 thinking), about $0.0002.

**Also confirmed on the live site:**
- Vercel used the prebuilt `.vercel/output`, and the routed `/readyz`, `/healthz` and `/api/intent` reached the function. These were the two assumptions listed as unconfirmed.
- The security headers are present (CSP, HSTS, nosniff).
- The soundtrack is served, and the archived ElevenLabs effects return 404.

**Open:**
- `provider.modelAvailable` reads `"unknown"`: the startup `models.get` check did not report on that instance. Requests work.
- Response times were not measured, and the 300-item fixture evaluation has not been run against the live model.
- `/readyz` statistics are per function instance.

### Preparation notes (2026-12-03)
One Vercel project serves the game and the interpreter. The Fly.io path above is unchanged.

**What it builds.** `vercel.json` runs `node scripts/vercel-build.mjs`, which writes Vercel's Build Output API v3 (`.vercel/output/`):
- `static/`: the built game (`dist/`), with the security headers and an immutable cache on hashed bundles;
- `functions/api/index.func/`: one Node 22 function, bundled with esbuild (about 33 KB), for `/api/intent`, `/readyz` and `/healthz` (routed by `config.json`);
- the same proxy code as the Node server (`server/prod.ts`), so validation, timeouts, the Gemini adapter, the circuit breaker and the logs without player text are identical.

**The build refuses** when:
- it is not the public release candidate (`package.json` licence AGPL-3.0-only, no `local-data/`), so it never builds the private development repository;
- the public asset gate (`assets:check --public`: approvals and redistribution) fails;
- `VITE_INTENT_MODE` is anything other than unset or `proxy` (no development mock in production), or `VITE_DEMO_SEED=1` is set in production;
- `check-static` finds a restricted file in `dist/`.

**Serverless state.**
- Rate limits and the global daily token budget are kept in **Upstash Redis over its REST API** (no new dependency), shared by every function instance and durable across cold starts.
- A store error at the limiter or the budget read refuses the request, so the game falls back to the moves (fail closed). If only the budget *write* after an answer fails, the answer is kept and the miss is logged (`budget_store_error`), so that spend is unrecorded.
- The limiter is one atomic Redis script (check every rule, then increment): a client that is already limited cannot use up the global allowance, the same behaviour as the SQLite limiter.
- `/readyz` statistics (`stats`, `circuit`, `modelAvailable`) are per function instance; the token figure is the shared one, read only when a provider is live and cached for 15 s.
- **With a key but no store, or no `CLIENT_ID_SALT`, the live interpreter stays off** and `/readyz` says why. Limits that reset on every cold start would not bound spending.
- The circuit breaker and model availability are per instance: a failing provider is backed off per instance, and every failure still returns the moves at once.

**Vercel project settings** (Project → Settings):

| Setting | Value |
|---|---|
| Git repository | `dervion/masquerade-manor` (the public repository created from `npm run publication:candidate`), never `kiroween2026` |
| Framework preset | Other (`vercel.json` sets `"framework": null`) |
| Install / Build command | from `vercel.json`: `npm ci`, `node scripts/vercel-build.mjs` |
| Output directory | none (Build Output API) |
| Node.js version | 22.x |

**Environment variables** (Production; server-side only, never prefixed `VITE_`):

| Variable | Needed for | Value |
|---|---|---|
| `GEMINI_API_KEY` (or `OPENAI_API_KEY`) | LIVE interpreter | The maintainer's paid-tier key. Leave unset for the moves-only game |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | LIVE interpreter | From an Upstash Redis database (or the Marketplace integration, which sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`) |
| `CLIENT_ID_SALT` | LIVE interpreter | `openssl rand -base64 32` |
| `ALLOWED_ORIGIN` | recommended | The production URL, e.g. `https://masquerade-manor.vercel.app` (other origins are refused) |
| `INTENT_TOKEN_BUDGET`, `RATE_LIMITS`, `GEMINI_MODEL`, `GEMINI_THINKING_LEVEL`, `GEMINI_MAX_OUTPUT_TOKENS` | optional | As in the Gemini section above |

Do not set `VITE_INTENT_MODE` (the build refuses `mock` and `buttons`; the default is correct).

**The two modes:**
- **No key** (the public repository, forks, previews without secrets): typed questions are off and the nine preset moves play the authored game; `/api/intent` answers 503. Nobody needs a key.
- **Key, store and salt:** `/readyz` reports `"upstreamConfigured": true`, `"limiter": "redis"`, `"budget": "redis"`, and typed questions show **LIVE interpreter**. Quota exhaustion, a timeout, a retired model or a store outage show "Interpreter unavailable: use the moves", and all nine moves keep working.

**Verified locally (not on Vercel).** `scripts/vercel-local.mjs` runs the built `.vercel/output`: it applies `config.json`'s routes and headers, serves `static/` and calls the bundled function. `scripts/fakes/fake-providers.mjs` stands in for Gemini and Upstash. Results are in `docs/project/VERIFICATION.md`, "Vercel".

**Steps when approved (not performed):**
1. Approve the assets and create the public repository from the candidate.
2. Import it in Vercel with the settings above.
3. First deploy a preview without secrets and check the moves-only game and `/readyz`.
4. Add the Upstash database, `CLIENT_ID_SALT`, `ALLOWED_ORIGIN` and `GEMINI_API_KEY` (Production).
5. Redeploy, then check `/readyz` and one night with typed questions.
6. Set budget alerts in Google Cloud and Upstash.

**Confirmed on Vercel itself (2026-12-04):** the prebuilt `.vercel/output` is used as produced, and the routed `/readyz`, `/healthz` and `/api/intent` reach the function.

## Optional alternative: OpenAI (adapter implemented 2026-12-03; not called against OpenAI)
Same proxy, prompt, schema, limits, budget and fallbacks; `server/openai.ts`.
- **Model:** `gpt-6-luna` by default. It is the cheapest active text model with structured outputs on OpenAI's pricing page, fetched 2026-12-03: $0.10 input and $0.50 output per 1M tokens.
- **Rejected:** `gpt-5-nano` is cheaper ($0.05 / $0.40) but is deprecated, with shutdown on 2026-12-11, before judging starts. `gpt-4o-mini` shuts down on 2027-01-14, during judging.
- **Request:** `POST https://api.openai.com/v1/responses` with `Authorization: Bearer`, and `text.format` set to a strict `json_schema`.
- **Settings:**
  - `reasoning.effort: "none"`, the fastest; the model supports none to max.
  - `max_output_tokens: 256`, which includes reasoning tokens.
  - `store: false`.
  - No tools.
- **Answers handled as abstentions:** a refusal, or a response stopped by the content filter.

| Variable | Default | Notes |
|---|---|---|
| `OPENAI_API_KEY` | none | Selects OpenAI when no `GEMINI_API_KEY` is set; with both keys set, `INTENT_PROVIDER=openai` chooses it |
| `OPENAI_MODEL` | `gpt-6-luna` | The only place the model is named |
| `OPENAI_REASONING_EFFORT` | `none` | `none`, `minimal`, `low`, `medium` or `high` |
| `OPENAI_MAX_OUTPUT_TOKENS` | `256` | Capped at 4,096 |

**Estimated cost** (before measurement): about 600 input tokens and 20 output tokens per request, which is about $0.00007 per request. The 300-item evaluation would cost about $0.02, and 10,000 judging requests about $0.70.

**Checking it:** `npm run provider:check` (`models.get`, which uses no tokens). The paid evaluation uses the same `--authorized-paid-run` guard and needs your approval.

## Changes needed for a separately operated, authenticated inference service
For a custom provider (`INTENT_PROVIDER=custom`), the proxy sends `POST INTENT_API_URL` with `Authorization: Bearer INTENT_API_KEY` and the request body from the service requirements. Gemini and OpenAI have their own adapters (above). For any other provider, these application-side changes may be needed:

| If the provider requires | Change in this application | Cost or infra impact |
|---|---|---|
| A different header (e.g. `x-api-key`) or scheme | Make the header name and scheme configurable in `server/intentProxy.ts` (small) | none |
| Short-lived tokens (OAuth 2 client credentials) | Fetch and cache a token server-side, refresh before expiry, retry once on 401 | none |
| Signed requests (HMAC with timestamp) | Sign each request server-side with a secret from env | none |
| Mutual TLS | Load a client certificate and key from secrets into the upstream `fetch` agent | none |
| An IP allowlist | A fixed outbound IP. Fly lists a static egress IP at about $3.60/month | **adds cost** |
| A private network (no public endpoint) | Run in the same private network (e.g. Fly private networking or a tunnel) | depends on the provider's hosting |
| A different request or response shape | A mapping layer in the proxy so the browser contract and the frozen fixtures stay unchanged | none |
| A different latency profile | Only the timeout setting; the thresholds and fixtures are not changed | none |

In every case: the credential stays in host secrets, the browser never talks to the provider, the evaluation thresholds and frozen fixtures do not change, and the move buttons keep working if the provider fails.

## Before claiming deployment readiness (open)
1. **Build and run the Docker image.** Not done: no container runtime here. Options: install Docker Desktop locally (free for personal use, check its terms), or build with Fly's remote builder (needs a Fly account). Then run the container with a volume and repeat the production checks (`/healthz`, `/readyz`, the browser suite against it, and a restart to confirm durable limits on the volume).
2. **Confirm the real configuration and costs** in the Fly account (region, machine size, volume, any static egress IP) against the price list on the day, and set a spending alert.
3. **Provider interface** known, and any change from the table above made and tested.
