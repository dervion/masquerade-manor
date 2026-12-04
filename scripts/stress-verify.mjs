// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
// Impatient-player checks in real Chrome (rapid presses, interrupted animations, audio toggles, resizing, keyboard, reload).
// Usage: BASE=http://localhost:5175 node scripts/stress-verify.mjs   Writes verification/stress-report.json.
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
const BASE = process.env.BASE ?? 'http://localhost:5175';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const b = await chromium.launch({ executablePath: CHROME, headless: true });
const c = await b.newContext({ viewport: { width: 1360, height: 860 } }); const p = await c.newPage();
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => m.type() === 'error' && !/favicon\.ico$/.test(m.location().url ?? '') && errs.push(m.text()));
const results = []; const ok = (name, pass, detail = '') => { results.push({ name, pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${detail}`); };
const counter = async () => (await p.locator('.counter').count()) ? await p.locator('.counter').textContent() : `no door (${await p.title()})`;
await p.goto(BASE); await p.waitForSelector('.title-actions .primary');
await p.click('.title-actions .primary'); await p.waitForTimeout(500);
await p.evaluate(() => { const s = document.querySelector('[data-decision="unmask"]'); s.click(); s.click(); s.click(); });
await p.waitForTimeout(200);
ok('rapid repeated decision presses decide once', (await p.locator('.reveal-panel').count()) === 1);
await p.evaluate(() => { const s = document.querySelector('.reveal-panel .primary'); s.click(); s.click(); s.click(); });
await p.waitForTimeout(200);
ok('rapid repeated "Next guest" advances exactly one guest', (await counter()) === 'Guest 2 of 10', await counter());
await p.click('[data-decision="bar"]'); await p.click('.reveal-panel .primary'); await p.waitForTimeout(50);
ok('deciding during the arrival animation and skipping the reveal animation work', (await counter()) === 'Guest 3 of 10', await counter());
await p.locator('.settings-trigger').click();
for (const t of ['Narration', 'Sound', 'Music', 'Narration', 'Sound', 'Music']) {
  await p.locator('.settings-dropdown .setting-item', { hasText: new RegExp(`^${t}$`) }).click();
}
await p.keyboard.press('Escape');
ok('toggling narration, sound and music repeatedly during play raises no errors', errs.length === 0, errs.join(';'));
const over = [];
for (const w of [390, 820, 821, 1024, 1360]) { await p.setViewportSize({ width: w, height: 860 }); await p.waitForTimeout(120); const o = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (o > 1) over.push(`${w}:${o}`); }
ok('resizing 1360 → 390 → 820 → 821 → 1024 → 1360 mid-door causes no horizontal overflow', over.length === 0, over.join(' '));
let reached = false; for (let i = 0; i < 80 && !reached; i++) { await p.keyboard.press('Tab'); reached = await p.evaluate(() => document.activeElement?.getAttribute('data-decision') === 'bar'); }
if (reached) { await p.keyboard.press('Enter'); await p.waitForTimeout(150); }
ok('keyboard alone reaches the verdict seals and decides', reached && (await p.locator('.reveal-panel').count()) === 1);
const before = await p.evaluate(() => JSON.parse(localStorage.getItem('masquerade-manor:v1') ?? '{}').encounters?.length ?? 0);
await p.reload(); await p.waitForSelector('.title-actions .primary');
const after = await p.evaluate(() => JSON.parse(localStorage.getItem('masquerade-manor:v1') ?? '{}').encounters?.length ?? 0);
ok('reload mid-night returns to the title and keeps every decided encounter', after === before && before >= 3, `${before} → ${after}`);
ok('no console or page errors', errs.length === 0, errs.join(';'));
const version = b.version(); await b.close();
const failed = results.filter((x) => !x.pass).length;
writeFileSync(new URL('../verification/stress-report.json', import.meta.url), JSON.stringify({ browser: `Chrome ${version}`, base: BASE, date: new Date().toISOString(), results }, null, 2) + '\n');
console.log(`\nChrome ${version}: ${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
