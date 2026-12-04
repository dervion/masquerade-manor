// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
// Evaluate an interpreter against the frozen fixtures.
//   npm run eval:intent -- --mock                      (baseline of the development mock; NOT a provider result)
//   npm run eval:intent -- --endpoint http://localhost:5173/api/intent   (through the local proxy, whatever it is wired to)
// For a real run raise the proxy limit first: INTENT_RATE_LIMIT_MAX=1000 npm run dev
// A paid provider (the production server's /readyz reports Gemini) needs --authorized-paid-run: the maintainer's
// explicit approval. Token use is read from /readyz before and after; cost uses the official prices in server/gemini.ts.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { evaluate, parseFixtures } from '../src/eval/intentEval';
import { HttpIntentService } from '../src/services/intent/http';
import { MockIntentService } from '../src/services/intent/mock';
import { GEMINI_PRICES } from '../server/gemini';
import { OPENAI_PRICES } from '../server/openai';

const dir = new URL('../tests/fixtures/', import.meta.url);
const raw = readFileSync(new URL('intent-fixtures.v1.json', dir));
const frozen = readFileSync(new URL('intent-fixtures.v1.sha256', dir), 'utf8').split(/\s+/)[0];
const actual = createHash('sha256').update(raw).digest('hex');
if (actual !== frozen) { console.error(`Fixtures do not match the frozen hash.\n  frozen ${frozen}\n  actual ${actual}\nRefusing to evaluate.`); process.exit(2); }

const args = process.argv.slice(2);
const endpointIdx = args.indexOf('--endpoint');
const useMock = args.includes('--mock');
if (!useMock && endpointIdx < 0) { console.error('Use --mock or --endpoint <url>'); process.exit(2); }
const endpoint = endpointIdx >= 0 ? args[endpointIdx + 1] : '';
const readyzUrl = endpoint ? new URL('/readyz', endpoint).href : '';
type Ready = { provider?: { provider?: string; model?: string; thinkingLevel?: string; reasoningEffort?: string; modelAvailable?: unknown }; stats?: { tokens?: { prompt: number; output: number; thought: number }; failures?: Record<string, number> } };
const ready = async (): Promise<Ready | null> => { try { const r = await fetch(readyzUrl); return r.ok ? ((await r.json()) as Ready) : null; } catch { return null; } };
const before = useMock ? null : await ready();
if (!useMock && ['gemini', 'openai'].includes(before?.provider?.provider ?? '') && !args.includes('--authorized-paid-run')) {
  console.error(`The endpoint is wired to ${before!.provider!.provider} (${before!.provider!.model}). A fixture run sends 300 billable requests.\nRe-run with --authorized-paid-run only after the maintainer has approved the spend.`);
  process.exit(3);
}
const svc = useMock ? new MockIntentService() : new HttpIntentService({ endpoint: args[endpointIdx + 1], timeoutMs: 5000 });
const label = useMock ? 'MOCK (development keyword matcher, not a provider)' : `endpoint ${args[endpointIdx + 1]}`;

const report = await evaluate(svc, parseFixtures(JSON.parse(raw.toString('utf8'))).items, { concurrency: useMock ? 8 : 4 });
const pc = (x: number) => (100 * x).toFixed(1) + '%';
console.log(`Target: ${label}\nFixtures: sha256 ${actual.slice(0, 16)}... (${report.total} items)`);
console.log(`In-set top-1:        ${pc(report.inSet.top1)} (${report.inSet.correct}/${report.inSet.n})   need >= 90%   ${report.pass.top1AtLeast90 ? 'PASS' : 'FAIL'}`);
console.log(`Abstain-set correct: ${pc(report.abstainSet.rate)} (${report.abstainSet.correct}/${report.abstainSet.n})   need >= 95%   ${report.pass.abstainAtLeast95 ? 'PASS' : 'FAIL'}`);
console.log(`Confident-wrong:     ${pc(report.confidentWrongRate)}   need < 3%    ${report.pass.confidentWrongUnder3 ? 'PASS' : 'FAIL'}`);
console.log(`Latency p50/p95/max: ${report.latencyMs.p50}/${report.latencyMs.p95}/${report.latencyMs.max} ms   need p95 <= 800   ${report.pass.p95Under800 ? 'PASS' : 'FAIL'}`);
console.log(`Errors (timeouts, HTTP, malformed): ${report.errors}   Informational (foreign language): ${report.informational.correct}/${report.informational.n}`);
console.log('Per intent:', Object.entries(report.byIntent).map(([k, v]) => `${k} ${v.correct}/${v.n}`).join(', '));
const after = useMock ? null : await ready();
if (before?.stats?.tokens && after?.stats?.tokens) {
  const d = { prompt: after.stats.tokens.prompt - before.stats.tokens.prompt, output: after.stats.tokens.output - before.stats.tokens.output, thought: after.stats.tokens.thought - before.stats.tokens.thought };
  const n = report.total - report.errors || 1;
  console.log(`Provider: ${after.provider?.provider} ${after.provider?.model ?? ''} thinking ${after.provider?.thinkingLevel ?? after.provider?.reasoningEffort ?? '-'}   date ${new Date().toISOString()}`);
  console.log(`Tokens: prompt ${d.prompt}, output ${d.output}, thinking ${d.thought}   per answered request: ${(d.prompt / n).toFixed(0)} in, ${((d.output + d.thought) / n).toFixed(0)} out incl. thinking`);
  for (const p of { ...GEMINI_PRICES, ...OPENAI_PRICES }[after.provider?.model ?? ''] ?? []) {
    const per = (d.prompt * p.input + (d.output + d.thought) * p.output) / 1e6 / n;
    console.log(`Cost ${p.until ? `until ${p.until}` : 'from' in p && p.from ? `from ${p.from}` : 'standard'}: this run $${(per * n).toFixed(4)}; per request $${per.toFixed(6)}; 10,000 judging requests $${(per * 10_000).toFixed(2)}`);
  }
  console.log(`Upstream failures by kind: ${JSON.stringify(after.stats.failures ?? {})}`);
}
console.log(`First misses:\n${report.misses.slice(0, 12).map((m) => `  ${m.id} "${m.text}" expected ${m.expected} got ${m.got} (${m.confidence})`).join('\n')}`);
