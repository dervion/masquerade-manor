// SPDX-License-Identifier: AGPL-3.0-only
// Chrome check of the Vercel output in both modes (run against scripts/vercel-local.mjs; no Google calls).
//   NONE=http://localhost:5185 LIVE=http://localhost:5187 FAKE=http://127.0.0.1:5190 node scripts/vercel-verify.mjs
// LIVE must point at a configured instance whose Gemini base URL is the fake provider (scripts/fakes/fake-providers.mjs).
import { chromium } from 'playwright-core';

// LIVE2: a second, fresh configured instance for the quota case (an open circuit would mask the other failures).
const { NONE = 'http://localhost:5185', LIVE = 'http://localhost:5187', LIVE2 = 'http://localhost:5188', FAKE = 'http://127.0.0.1:5190' } = process.env;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); };
const mode = (m) => fetch(`${FAKE}/__mode`, { method: 'POST', body: m });
const open = async (base) => {
  const page = await browser.newPage({ viewport: { width: 1360, height: 860 } }); const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(base); await page.waitForSelector('.title-actions .primary'); await page.click('.title-actions .primary'); await page.waitForSelector('.door-layout');
  await page.waitForTimeout(400);
  return { page, errs };
};
const read = (page) => page.evaluate(() => { const s = document.querySelector('.svc'); const i = document.querySelector('#ask'); return { svc: s?.textContent ?? '', state: s?.getAttribute('data-state') ?? '', input: !!i && !i.disabled, moves: [...document.querySelectorAll('.move[data-intent]')].filter((b) => !b.disabled).length }; });
const ask = async (page, text) => { const before = await page.locator('.log .line').count(); await page.fill('#ask', text); await page.press('#ask', 'Enter'); await page.waitForTimeout(3200); return (await page.locator('.log .line').count()) - before; };

// 1. No key: moves only, no typed questions, all nine moves.
{
  const { page, errs } = await open(NONE); const s = await read(page);
  check('no key: typed questions off, the nine preset moves available', !s.input && s.moves === 9 && /off/i.test(s.svc), JSON.stringify(s));
  await page.click('.move[data-intent="verify_identity"]'); await page.waitForTimeout(800);
  check('no key: a preset move plays the authored reply', (await page.locator('.log .line.guest').count()) >= 2);
  check('no key: no page errors', errs.length === 0, errs.join(' | '));
  await page.close();
}
// 2. Key and durable store: LIVE interpreter.
await mode('ok');
{
  const { page, errs } = await open(LIVE); const s0 = await read(page);
  check('configured: typed questions on, nine moves still available', s0.input && s0.moves === 9, JSON.stringify(s0));
  const added = await ask(page, 'Who are you really? Prove it.'); const s1 = await read(page);
  check('configured: a typed question is interpreted and shows LIVE interpreter', added >= 2 && s1.state === 'live' && /LIVE/.test(s1.svc), JSON.stringify({ added, ...s1 }));
  // 3. Failures: timeout, then retired model (same instance); quota on a fresh instance below.
  for (const [m, label] of [['slow', 'timeout (2.5 s)'], ['404', 'model retired']]) {
    await mode(m); const t0 = Date.now();
    await page.fill('#ask', 'Why do I need to pay with a gift card?'); await page.press('#ask', 'Enter');
    await page.waitForFunction(() => document.querySelector('.svc')?.getAttribute('data-state') === 'unavailable', null, { timeout: 6000 }).catch(() => {});
    const s = await read(page); const ms = Date.now() - t0;
    check(`${label}: the game shows the moves at once (${ms} ms) and all nine stay usable`, s.state === 'unavailable' && s.moves === 9 && ms < 3500, JSON.stringify(s));
    await page.click('.move[data-intent="ask_payment_method"]'); await page.waitForTimeout(600);
  }
  check('configured: no page errors', errs.length === 0, errs.join(' | '));
  await page.close();
}
// 4. After the retired-model answer, new visitors get the moves only.
{
  const r = await (await fetch(`${LIVE}/readyz`)).json();
  check('retired model: /readyz reports not ready, so new games start with the moves', r.upstreamConfigured === false && r.provider.modelAvailable === false, JSON.stringify({ upstreamConfigured: r.upstreamConfigured, modelAvailable: r.provider.modelAvailable }));
  const { page } = await open(LIVE); const s = await read(page);
  check('retired model: a new game has typed questions off and nine moves', !s.input && s.moves === 9, JSON.stringify(s));
  await page.close();
}
// 5. Quota exhausted (429), on a fresh instance: moves at once, then the proxy stops calling Google for a while.
await mode('ok');
{
  const { page } = await open(LIVE2);
  await ask(page, 'Who are you really? Prove it.');
  await mode('429'); const c0 = (await (await fetch(`${FAKE}/__calls`)).json()).calls; const t0 = Date.now();
  await page.fill('#ask', 'Where does that link go?'); await page.press('#ask', 'Enter');
  await page.waitForFunction(() => document.querySelector('.svc')?.getAttribute('data-state') === 'unavailable', null, { timeout: 6000 }).catch(() => {});
  const s = await read(page); const ms = Date.now() - t0;
  await mode('ok'); await page.fill('#ask', 'Who sent you?'); await page.press('#ask', 'Enter'); await page.waitForTimeout(800);
  const c1 = (await (await fetch(`${FAKE}/__calls`)).json()).calls;
  const r = await (await fetch(`${LIVE2}/readyz`)).json();
  check(`quota exhausted: moves at once (${ms} ms), nine usable, and no further Google call while cooling off`, s.state === 'unavailable' && s.moves === 9 && ms < 1500 && c1 - c0 === 1 && r.circuit === 'open', JSON.stringify({ ...s, callsDuringTest: c1 - c0, circuit: r.circuit }));
  await page.close();
}
await mode('ok');
await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\nVercel output: ${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
