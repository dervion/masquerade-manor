// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
// Drives the real app in Chrome and writes verification/browser-report.json.
// Usage: CHROME_PATH=... BASE=http://localhost:5173 BASE_PROXY=http://localhost:5174 node scripts/browser-verify.mjs
// BASE runs in mock mode; BASE_PROXY must run with VITE_INTENT_MODE=proxy. These are automated checks, not assistive-technology tests.
import { chromium } from 'playwright-core';
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.env.BASE ?? 'http://localhost:5173';
const PROXY = process.env.BASE_PROXY ?? 'http://localhost:5174';
const CHROME = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const evidence = process.env.BROWSER_OUTPUT_DIR ?? join(root, 'verification');
const shots = join(evidence, 'screens'); mkdirSync(shots, { recursive: true });
const dir = join(root, 'src/content/scenarios');
const truth = Object.fromEntries(readdirSync(dir).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8'))).map((s) => [s.guest.name, s.truth]));

const results = [];
const axeResults = {};
const contrastResults = {};
const check = (name, ok, detail = '') => { results.push({ name, pass: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); };
const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const errorsOf = (page, bag) => { page.on('pageerror', (e) => bag.push(String(e))); page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) bag.push(m.text()); }); };
const heading = (p) => p.evaluate(() => document.activeElement?.tagName);
const open = async (p, base = BASE, ctx = {}) => { await p.goto(base); await p.waitForSelector('.title-actions .primary'); await p.click('.title-actions .primary'); await p.waitForSelector('.door-layout'); };
const name = (p) => p.textContent('.plate-name');
const capture = async (p, file, fullPage = false) => {
  await p.locator('main img').evaluateAll((images) => Promise.all(images.map((img) => img.decode().catch(() => {}))));
  await p.screenshot({ path: join(shots, file), fullPage });
};
async function judge(p, how = 'right') {
  const n = await name(p); const t = truth[n];
  const right = t === 'genuine' ? 'admit' : 'unmask';
  const wrong = t === 'genuine' ? 'bar' : 'admit';
  await p.click(`[data-decision="${how === 'right' ? right : wrong}"]`);
  await p.waitForSelector('.reveal-panel');
}

// ---------- A. a full ten-guest night on desktop, perfect play ----------
{
  const errs = []; const page = await browser.newPage({ viewport: { width: 1360, height: 860 } }); errorsOf(page, errs);
  await open(page);
  const acts = new Set(); const manors = new Set(); let seq = [];
  for (let i = 0; i < 10; i++) {
    acts.add(await page.textContent('.topbar .act'));
    seq.push(await page.textContent('.counter'));
    if (i === 0) { await page.fill('#ask', 'Who are you really? Prove it.'); await page.press('#ask', 'Enter'); await page.waitForSelector('.log .line.player'); await page.waitForTimeout(2600); await page.screenshot({ path: join(shots, 'desktop-door-dusk.png') }); }
    if (i === 5) { await page.waitForTimeout(3300); await page.screenshot({ path: join(shots, 'desktop-door-midnight.png') }); }
    if (i === 9) { await page.waitForTimeout(3300); await page.screenshot({ path: join(shots, 'desktop-door-lastknock.png') }); }
    manors.add(await page.evaluate(() => document.body.dataset.manor));
    await judge(page);
    if (i === 3) { await page.waitForTimeout(3300); await page.screenshot({ path: join(shots, 'desktop-reveal.png'), fullPage: true }); }
    await page.click('.reveal-panel .primary');
  }
  await page.waitForSelector('.end-screen');
  await capture(page, 'desktop-ending-guardian.png', true);
  check('A1 ten-guest night plays through to an ending', (await page.textContent('h1')) === 'The Guardian', `acts: ${[...acts].join(' > ')}`);
  check('A2 all four acts appear', acts.size === 4);
  check('A3 counter runs Guest 1..10 of 10', seq[0] === 'Guest 1 of 10' && seq[9] === 'Guest 10 of 10');
  await page.click('.title-actions .seal:nth-child(2)');
  await page.waitForSelector('.grimoire');
  await capture(page, 'desktop-grimoire.png', true);
  check('A4 Grimoire shows history, techniques and adaptation', (await page.textContent('.grimoire')).includes('How the Manor chooses') && (await page.locator('.history li').count()) === 10);
  check('A5 no console or page errors in a full night', errs.length === 0, errs.slice(0, 2).join(' | '));
  await page.close();
}

// ---------- B. fallen manor, dark state, and survivor ----------
for (const [label, plan] of [['fallen', () => 'wrong'], ['survivor', (i) => (i === 2 || i === 6 ? 'wrong' : 'right')]]) {
  const errs = []; const page = await browser.newPage({ viewport: { width: 1360, height: 860 } }); errorsOf(page, errs);
  await open(page);
  let i = 0, dark = false;
  while (!(await page.$('.end-screen')) && i < 12) {
    await judge(page, plan(i));
    dark ||= (await page.evaluate(() => document.body.dataset.manor)) === 'dark';
    if (label === 'fallen' && i === 1) { await page.waitForTimeout(3300); await page.screenshot({ path: join(shots, 'desktop-reveal-corrupt.png') }); }
    await page.click('.reveal-panel .primary'); i++;
  }
  await page.waitForSelector('.end-screen');
  await capture(page, `desktop-ending-${label}.png`, true);
  const h1 = await page.textContent('h1');
  check(`B ${label} ending reached`, label === 'fallen' ? h1 === 'The Fallen Manor' && dark && i < 10 : h1 === 'The Survivor', h1);
  check(`B ${label} no errors`, errs.length === 0, errs[0] ?? '');
  await page.close();
}

// ---------- C. mobile ----------
{
  const errs = []; const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }); const page = await ctx.newPage(); errorsOf(page, errs);
  await open(page); await page.waitForTimeout(2700);
  await page.screenshot({ path: join(shots, 'mobile-door.png') });
  const missiveTab = page.getByRole('tab', { name: 'Missive' });
  const qTab = page.getByRole('tab', { name: 'Question' });
  const notesTab = page.getByRole('tab', { name: 'Notes' });
  const focused = (locator) => locator.evaluate((el) => el === document.activeElement);
  const missivePanel = page.getByRole('tabpanel', { name: 'Missive' });
  check('C mobile: door focuses Missive and shows the first-guest guide',
    await focused(missiveTab) && await missivePanel.locator('.guide').isVisible());
  await page.keyboard.press('ArrowRight');
  const questionSelected = await focused(qTab) && await qTab.getAttribute('aria-selected') === 'true'
    && await missiveTab.getAttribute('tabindex') === '-1'
    && await page.getByRole('tabpanel', { name: 'Question' }).isVisible()
    && await page.getByRole('tabpanel').count() === 1;
  await page.keyboard.press('End');
  const notesSelected = await focused(notesTab) && await page.getByRole('tabpanel', { name: 'Notes' }).isVisible();
  await page.keyboard.press('ArrowRight');
  const wrapped = await focused(missiveTab);
  await page.keyboard.press('ArrowLeft');
  const wrappedBack = await focused(notesTab);
  await page.keyboard.press('Home');
  const homeSelected = await focused(missiveTab);
  await page.keyboard.press('Tab');
  check('C mobile: tabs move focus with arrows, Home and End, and Tab enters the active panel',
    questionSelected && notesSelected && wrapped && wrappedBack && homeSelected && await focused(missivePanel));
  await qTab.click();
  await page.click('.moves-wrap summary'); // on phones the moves are tucked away until tapped
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(shots, 'mobile-door-bottom.png') });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('C1 mobile: no horizontal overflow (door)', overflow <= 1, `overflow ${overflow}px`);
  const sizes = await page.evaluate(() => { const q = (s) => [...document.querySelectorAll(s)].map((e) => { const r = e.getBoundingClientRect(); return { h: Math.round(r.height), w: Math.round(r.width) }; }).filter((r) => r.h > 0); return { move: q('.move'), decision: q('.decision'), send: q('.send'), chip: q('.chip') }; });
  const minOf = (xs) => Math.min(...xs.map((x) => x.h));
  check('C2 mobile: decision and move buttons are at least 44px tall', minOf(sizes.decision) >= 44 && minOf(sizes.move) >= 44, `decision ${minOf(sizes.decision)}, move ${minOf(sizes.move)}, send ${minOf(sizes.send)}, chip ${minOf(sizes.chip)}`);
  check('C3 mobile: every control meets the 24px WCAG 2.2 minimum', minOf(sizes.chip) >= 24 && minOf(sizes.send) >= 24);
  await page.click('.move[data-intent="verify_identity"]');
  await judge(page);
  await page.waitForTimeout(3300);
  await page.screenshot({ path: join(shots, 'mobile-reveal.png'), fullPage: true });
  check('C4 mobile: no horizontal overflow (reveal)', (await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 1);
  check('C5 mobile: no errors', errs.length === 0, errs[0] ?? '');
  await ctx.close();
}

// ---------- C6. narrow topbar throughout a full night ----------
{
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, reducedMotion: 'reduce' });
  await open(page);
  const acts = new Set();
  const clipped = [];
  const measureTopbar = () => page.locator('.topbar').evaluate((header) => {
    const bounds = header.getBoundingClientRect();
    return {
      act: header.querySelector('.act').textContent,
      outside: [...header.children].filter((child) => {
        if (!child.getClientRects().length) return false;
        const box = child.getBoundingClientRect();
        return box.left < bounds.left - 1 || box.right > Math.min(innerWidth, bounds.right) + 1;
      }).map((child) => child.className),
    };
  });
  for (let i = 0; i < 10; i++) {
    const clue = page.locator('.clue').first();
    if (await clue.count()) await clue.click();
    const door = await measureTopbar();
    acts.add(door.act);
    if (door.outside.length) clipped.push(`guest ${i + 1} door (${door.act}): ${door.outside.join(', ')}`);
    if (i === 9 && !door.outside.length) {
      await page.locator('.settings-trigger').click();
      const menuFits = await page.locator('.settings-dropdown').evaluate((menu) => {
        const box = menu.getBoundingClientRect();
        return getComputedStyle(menu).visibility === 'visible' && box.left >= 0 && box.right <= innerWidth;
      });
      if (!menuFits) clipped.push('guest 10 Settings dropdown');
      await page.keyboard.press('Escape');
    }
    await judge(page);
    const reveal = await measureTopbar();
    if (reveal.outside.length) clipped.push(`guest ${i + 1} reveal (${reveal.act}): ${reveal.outside.join(', ')}`);
    await page.click('.reveal-panel .primary');
  }
  check('C6 320px: every topbar item fits on the door and reveal in all four acts',
    acts.size === 4 && clipped.length === 0, clipped.join(' | ') || [...acts].join(' > '));
  await page.close();
}

// ---------- D. keyboard only ----------
{
  const errs = []; const page = await browser.newPage({ viewport: { width: 1360, height: 860 } }); errorsOf(page, errs);
  await page.goto(BASE); await page.waitForSelector('.title-actions .primary');
  const tabTo = async (sel, max = 90) => { for (let i = 0; i < max; i++) { if (await page.evaluate((s) => document.activeElement?.matches(s), sel)) return true; await page.keyboard.press('Tab'); } return false; };
  check('D1 keyboard: reach "Open the door" and activate with Enter', (await tabTo('.title-actions .primary')) && (await page.keyboard.press('Enter'), await page.waitForSelector('.door-layout', { timeout: 3000 }).then(() => true)));
  const focusVisible = await page.evaluate(() => { const s = getComputedStyle(document.activeElement); return s.outlineStyle; });
  check('D2 keyboard: focus sets focus on the screen heading after navigation', (await heading(page)) === 'H2');
  check('D3 keyboard: reach and inspect a clue with Space', (await tabTo('.clue')) && (await page.keyboard.press('Space'), await page.waitForSelector('.note').then(() => true)));
  const ring = await page.evaluate(() => { const s = getComputedStyle(document.activeElement); return { style: s.outlineStyle, width: s.outlineWidth }; });
  check('D4 keyboard: focused control shows a visible outline', ring.style !== 'none' && parseFloat(ring.width) >= 2, `${ring.style} ${ring.width}`);
  check('D5 keyboard: type a question and send with Enter', (await tabTo('#ask')) && (await page.keyboard.type('Why does this have to happen right now?'), await page.keyboard.press('Enter'), await page.waitForSelector('.log .line.player', { timeout: 3000 }).then(() => true)));
  check('D6 keyboard: reach a move button and activate with Enter', (await tabTo('.move[data-intent="ask_purpose"]')) && (await page.keyboard.press('Enter'), (await page.locator('.log .line.player').count()) >= 2));
  const n = await name(page); const dec = truth[n] === 'genuine' ? 'admit' : 'unmask';
  check('D7 keyboard: reach a decision and activate it', (await tabTo(`[data-decision="${dec}"]`)) && (await page.keyboard.press('Enter'), await page.waitForSelector('.reveal-panel', { timeout: 3000 }).then(() => true)));
  check('D8 keyboard: reveal moves focus to its heading, Next guest reachable', (await heading(page)) === 'H2' && (await tabTo('.reveal-panel .primary')) && (await page.keyboard.press('Enter'), await page.waitForSelector('.door-layout').then(() => true)));
  check('D9 keyboard: no errors', errs.length === 0, errs[0] ?? '');
  await page.close();
}

// ---------- E. reduced motion ----------
{
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 860 }, reducedMotion: 'reduce' }); const page = await ctx.newPage();
  await page.goto(BASE); await page.waitForSelector('.title-actions .primary');
  check('E1 reduced motion: OS preference turns Calm motion on by default', (await page.evaluate(() => document.documentElement.dataset.motion)) === 'reduced' && (await page.getAttribute('.chip:has-text("Calm motion")', 'aria-pressed')) === 'true');
  await page.click('.title-actions .primary'); await page.waitForSelector('.door-layout');
  const anim = await page.evaluate(() => ['.fog1', '.sconce .flame', '.title-glow'].map((s) => { const e = document.querySelector(s); return e ? getComputedStyle(e).animationName : 'none'; }));
  check('E2 reduced motion: fog and flame animations are off', anim.every((a) => a === 'none'), anim.join(','));
  await page.waitForTimeout(150);
  check('E3 reduced motion: the guest is settled immediately (no arrival animation state)', !(await page.evaluate(() => document.querySelector('.stage')?.classList.contains('arriving'))));
  const expectedLit = truth[await name(page)] === 'genuine' ? 4 : 3;
  await judge(page, 'wrong');
  check('E4 reduced motion: unmasking is instant', await page.evaluate(() => document.querySelector('.reveal-stage')?.classList.contains('revealed')));
  const candles = await page.locator('.topbar .candles').evaluate((el) => ({
    label: el.getAttribute('aria-label'),
    visibleFlames: [...el.querySelectorAll('.flame')].filter((flame) => {
      const style = getComputedStyle(flame);
      return flame.getClientRects().length && style.visibility === 'visible' && Number(style.opacity) > 0;
    }).length,
  }));
  check('E5 Calm motion: lost flames go out immediately and match the integrity label',
    candles.label === `Manor integrity: ${expectedLit} of 5 candles lit` && candles.visibleFlames === expectedLit,
    `${candles.label}; ${candles.visibleFlames} visible`);
  await ctx.close();
}

// ---------- F. service failure modes (proxy mode) ----------
{
  const modes = {
    'http 500': (r) => r.fulfill({ status: 500, body: 'boom' }),
    'rate limited 429': (r) => r.fulfill({ status: 429, body: '{"error":"rate_limited"}', contentType: 'application/json' }),
    'not configured 503 (the real proxy, no key set)': null,
    'abstention': (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ intent: null, confidence: 0.1, abstained: true }) }),
    'low confidence': (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ intent: 'comply', confidence: 0.2, abstained: false }) }),
    'malformed body': (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"nope":true}' }),
    'invalid json': (r) => r.fulfill({ status: 200, contentType: 'application/json', body: 'not json' }),
    'network failure': (r) => r.abort('failed'),
    'timeout (response after 3.5 s)': async (r) => { await new Promise((x) => setTimeout(x, 3500)); try { await r.fulfill({ status: 200, contentType: 'application/json', body: '{"intent":"comply","confidence":0.9,"abstained":false}' }); } catch { /* page moved on */ } },
  };
  for (const [label, handler] of Object.entries(modes)) {
    const errs = []; const page = await browser.newPage({ viewport: { width: 1360, height: 860 } }); errorsOf(page, errs);
    await page.route('**/readyz', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"upstreamConfigured":true}' }));
    if (handler) await page.route('**/api/intent', handler);
    await open(page, PROXY);
    const before = await page.textContent('.patience');
    await page.fill('#ask', 'Who are you really?'); await page.press('#ask', 'Enter');
    await page.waitForFunction(() => { const s = document.querySelector('.svc')?.dataset.state; return s === 'unavailable' || document.querySelector('.notice')?.textContent.includes('could not make that out'); }, null, { timeout: 8000 }).catch(() => {});
    const state = await page.getAttribute('.svc', 'data-state');
    const notice = await page.textContent('.notice');
    const unchanged = (await page.textContent('.patience')) === before && (await page.locator('.log .line.player').count()) === 0;
    await page.click('.move[data-intent="verify_identity"]');
    const playable = (await page.locator('.log .line.guest').count()) >= 2;
    const okState = label.startsWith('abstention') || label.startsWith('low confidence') ? /make that out/.test(notice) : state === 'unavailable';
    check(`F ${label}: handled, no patience lost, game still playable`, okState && unchanged && playable && errs.filter((e) => !/Failed to load resource|net::ERR/.test(e)).length === 0, `state=${state} notice="${notice.slice(0, 50)}"`);
    if (label === 'timeout (response after 3.5 s)') check('F timeout: the late reply does not act on a guest the player already moved on from', (await page.locator('.log .line.player').count()) === 1);
    await page.close();
  }
  // live success and medium-confidence confirm
  const page = await browser.newPage({ viewport: { width: 1360, height: 860 } });
  // A server without a configured provider must not offer typed questions at all (it would claim a service that cannot answer).
  {
    const pu = await browser.newPage({ viewport: { width: 1360, height: 860 } });
    await open(pu, PROXY);
    const disabled = await pu.locator('#ask').isDisabled();
    check('F no provider configured: typed questions are off and the moves are offered, nothing claims readiness', disabled && (await pu.getAttribute('.svc', 'data-state')) === 'off' && !(await pu.textContent('.svc')).includes('ready'), await pu.textContent('.svc'));
    await pu.close();
  }
  await page.route('**/readyz', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"upstreamConfigured":true}' }));
  await page.route('**/api/intent', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ intent: 'verify_identity', confidence: 0.93, abstained: false }) }));
  await open(page, PROXY);
  await page.fill('#ask', 'who are you really'); await page.press('#ask', 'Enter'); await page.waitForSelector('.log .line.player');
  check('F live provider result is acted on and labelled LIVE (not MOCK)', (await page.textContent('.svc')).includes('LIVE') && !(await page.textContent('.svc')).includes('MOCK'));
  await page.close();
  const p2 = await browser.newPage({ viewport: { width: 1360, height: 860 } });
  await p2.route('**/readyz', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"upstreamConfigured":true}' }));
  await p2.route('**/api/intent', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ intent: 'comply', confidence: 0.55, abstained: false }) }));
  await open(p2, PROXY);
  await p2.fill('#ask', 'hmm ok then'); await p2.press('#ask', 'Enter'); await p2.waitForSelector('.confirm:not([hidden])');
  const askedBefore = await p2.locator('.log .line.player').count();
  await p2.click('.confirm button:has-text("No")');
  check('F medium confidence asks "Did you mean", and No does nothing', askedBefore === 0 && (await p2.locator('.log .line.player').count()) === 0);
  await p2.close();
}

// ---------- H. zoom and reflow ----------
{
  // WCAG 1.4.10 reflow: 400% zoom on a 1280px window is a 320 CSS px viewport. 200% zoom is checked with deviceScaleFactor.
  for (const [label, vp, dpr] of [['400% zoom (320 CSS px)', { width: 320, height: 640 }, 4], ['200% zoom (640 CSS px)', { width: 640, height: 430 }, 2]]) {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: dpr }); const page = await ctx.newPage();
    await open(page); await page.waitForTimeout(1700);
    const ov = async () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    const missiveOverflow = await ov();
    await page.screenshot({ path: join(shots, `zoom-${vp.width}-door.png`) });
    await page.getByRole('tab', { name: 'Question' }).click();
    await page.locator('.moves-wrap:not([open]) summary').click();
    const door = Math.max(missiveOverflow, await ov());
    const clipped = await page.evaluate(() => [...document.querySelectorAll('.decision, .move, .send, #ask')].filter((e) => { const r = e.getBoundingClientRect(); return r.right > window.innerWidth + 1 || r.width < 20; }).length);
    await judge(page); await page.waitForTimeout(400);
    const rev = await ov();
    await page.click('.reveal-panel .primary'); await page.waitForTimeout(200);
    check(`H ${label}: no horizontal scrolling on door and reveal, no clipped controls`, door <= 1 && rev <= 1 && clipped === 0, `door ${door}px, reveal ${rev}px, clipped ${clipped}`);
    await ctx.close();
  }
  // text-only zoom: 200% root font size must not break the layout
  const page = await browser.newPage({ viewport: { width: 1360, height: 860 } });
  await page.goto(BASE); await page.addStyleTag({ content: 'html{font-size:200% !important}' });
  await page.click('.title-actions .primary'); await page.waitForSelector('.door-layout'); await page.addStyleTag({ content: 'html{font-size:200% !important}' });
  await page.waitForTimeout(1700);
  const fs = await page.evaluate(() => getComputedStyle(document.body).fontSize);
  const ov2 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  await page.screenshot({ path: join(shots, 'text-zoom-200.png') });
  check('H text-only zoom 200%: body text scales and nothing scrolls sideways', parseFloat(fs) >= 35 && ov2 <= 1, `body ${fs}, overflow ${ov2}px`);
  await page.close();
}

// ---------- I. automated accessibility audit (axe-core, WCAG 2.2 A/AA rules) ----------
{
  const axeSrc = readFileSync(join(root, 'node_modules/axe-core/axe.min.js'), 'utf8');
  const page = await browser.newPage({ viewport: { width: 1360, height: 860 } });
  const audit = async (label) => {
    await page.addScriptTag({ content: axeSrc });
    const r = await page.evaluate(async () => { const res = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations', 'incomplete'] }); return { v: res.violations.map((x) => ({ id: x.id, impact: x.impact, n: x.nodes.length, sample: x.nodes[0]?.target?.join(' ') })), inc: res.incomplete.map((x) => `${x.id}(${x.nodes.length})`) }; });
    axeResults[label] = r;
    check(`I axe ${label}: no WCAG A/AA violations`, r.v.length === 0, r.v.map((x) => `${x.id} x${x.n} ${x.sample}`).join('; ') || `needs-review: ${r.inc.join(', ') || 'none'}`);
  };
  await page.goto(BASE); await page.waitForSelector('.title-actions .primary'); await page.waitForTimeout(400); await audit('title');
  await page.click('.title-actions .primary'); await page.waitForSelector('.door-layout'); await page.waitForTimeout(2600);
  await page.click('.clue'); await page.click('.move[data-intent="verify_identity"]'); await audit('door');
  await judge(page); await page.waitForTimeout(3400); await audit('reveal');
  await page.click('.reveal-panel .primary'); await page.waitForTimeout(200);
  for (let i = 1; i < 10; i++) { await judge(page); await page.click('.reveal-panel .primary'); }
  await page.waitForSelector('.end-screen'); await page.waitForTimeout(500); await audit('ending');
  await page.click('.title-actions .seal:nth-child(2)'); await page.waitForSelector('.grimoire'); await audit('grimoire');
  await page.close();
}

// ---------- J. contrast measured on rendered pixels (text over gradients, scenes and any supplied art) ----------
{
  const SEL = '.source-link, .source-link a, .eyebrow, .subtitle, .tagline, .remember, .fine, .plate-name, .plate-title, .topbar .act, .counter, .score, .line, .notice, .patience, .missive .channel, .missive .hint, .missive .meta, .note, .consequence, .closing, .note-line, .tell p, .tell b, .where, .lesson p, .delta, .epilogue, .ending-line, .big-score, .page b, .page p, .page small, .history li, .endings, .g-section summary';
  const lum = (r, g, b) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const measure = async (page, label) => {
    await page.mouse.move(0, 0);
    await page.evaluate(async () => {
      window.scrollTo({ top: 0, behavior: 'instant' });
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    const els = await page.evaluate((sel) => [...document.querySelectorAll(sel)].map((e, i) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); if (!r.width || !r.height || cs.visibility === 'hidden' || r.bottom < 0 || !e.checkVisibility({ contentVisibilityAuto: true, opacityProperty: true, visibilityProperty: true }) || e.closest('details:not([open])') && !e.matches('summary') && !e.closest('summary')) return null; e.dataset.cx = String(i); return { i, sel: e.className || e.tagName, text: e.textContent.trim().slice(0, 40), color: cs.color, size: parseFloat(cs.fontSize), weight: parseInt(cs.fontWeight, 10), x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height }; }).filter(Boolean), SEL);
    // hide glyphs, shadows and text decorations (underlines belong to the text, not its background), then screenshot the background
    await page.addStyleTag({ content: '[data-cx], [data-cx] * { color: transparent !important; text-shadow: none !important; -webkit-text-fill-color: transparent !important; caret-color: transparent !important; text-decoration-color: transparent !important; }' });
    await page.waitForTimeout(80);
    const png = await page.screenshot({ fullPage: true });
    const worst = await page.evaluate(async ({ b64, els }) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0);
      const k = img.width / document.documentElement.clientWidth;
      const L = (r, g, b) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      return els.map((e) => {
        const m = e.color.match(/[\d.]+/g).map(Number); const a = m[3] ?? 1;
        const w = Math.max(1, Math.round(e.w * k)), h = Math.max(1, Math.round(e.h * k));
        const d = x.getImageData(Math.round(e.x * k), Math.round(e.y * k), w, h).data;
        const ratios = [];
        const step = Math.max(1, Math.floor((w * h) / 4000));
        for (let p = 0; p < w * h; p += step) {
          const o = p * 4; const br = d[o], bg = d[o + 1], bb = d[o + 2];
          const fr = m[0] * a + br * (1 - a), fg = m[1] * a + bg * (1 - a), fb = m[2] * a + bb * (1 - a);
          const l1 = L(fr, fg, fb), l2 = L(br, bg, bb);
          ratios.push((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05));
        }
        ratios.sort((p, q) => p - q);
        return { ...e, ratio: ratios[Math.floor(ratios.length * 0.05)] ?? 21 };  // 5th percentile: near worst case, ignores stray pixels
      });
    }, { b64: png.toString('base64'), els });
    await page.evaluate(() => { document.querySelectorAll('[data-cx]').forEach((e) => delete e.dataset.cx); document.querySelectorAll('style').forEach((st) => { if (st.textContent.includes('[data-cx]')) st.remove(); }); });
    const fails = worst.filter((e) => e.ratio < ((e.size >= 24 || (e.size >= 18.66 && e.weight >= 700)) ? 3 : 4.5));
    const min = worst.reduce((a, e) => (e.ratio < a.ratio ? e : a), { ratio: 99 });
    contrastResults[label] = { elements: worst.length, min: +min.ratio.toFixed(2), minAt: `${min.sel}: "${min.text}"`, failures: fails.map((f) => `${f.sel} "${f.text}" ${f.ratio.toFixed(2)}`) };
    check(`J contrast ${label}: every text element meets AA against the rendered background`, fails.length === 0, `${worst.length} elements, lowest ${min.ratio.toFixed(2)} at ${min.sel}${fails.length ? '; FAIL ' + fails.slice(0, 3).map((f) => `${f.sel} ${f.ratio.toFixed(2)}`).join(', ') : ''}`);
  };
  const page = await browser.newPage({ viewport: { width: 1360, height: 860 } });
  await page.goto(BASE); await page.waitForSelector('.title-actions .primary'); await page.waitForTimeout(600); await measure(page, 'title');
  await page.click('.title-actions .primary'); await page.waitForSelector('.door-layout'); await page.waitForTimeout(2600);
  await page.click('.clue'); await page.click('.move[data-intent="verify_identity"]'); await measure(page, 'door (warm manor)');
  await judge(page, 'wrong'); await page.waitForTimeout(3300); await measure(page, 'reveal after a mistake');
  await page.click('.reveal-panel .primary');
  // after one mistake the manor is uneasy or corrupted; measure the next door in that state
  if (await page.$('.door-layout')) { await page.waitForTimeout(2600); await page.click('.move[data-intent="ask_purpose"]'); await measure(page, 'door (corrupted manor)'); }
  while (!(await page.$('.end-screen'))) { await judge(page, 'wrong'); await page.click('.reveal-panel .primary'); }
  await page.waitForTimeout(600); await measure(page, 'ending (fallen)');
  await page.click('.title-actions .seal:nth-child(2)'); await page.waitForSelector('.grimoire'); await page.evaluate(() => document.querySelectorAll('.grimoire details').forEach((d) => (d.open = true))); await page.waitForTimeout(300); await measure(page, 'grimoire (all sections open)');
  await page.close();
}

// ---------- G. stylistic captures for review ----------
{
  const page = await browser.newPage({ viewport: { width: 1360, height: 860 } });
  await page.goto(BASE); await page.waitForTimeout(700); await page.screenshot({ path: join(shots, 'desktop-title.png') });
  await page.close();
}

await browser.close();
const failed = results.filter((r) => !r.pass);
mkdirSync(join(root, 'verification'), { recursive: true });
writeFileSync(join(evidence, 'browser-report.json'), JSON.stringify({ generated: new Date().toISOString(), chrome: CHROME.split('/').slice(-4, -3)[0], passed: results.length - failed.length, failed: failed.length, results, axe: axeResults, contrast: contrastResults }, null, 2) + '\n');
console.log(`\n${results.length - failed.length} passed, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
