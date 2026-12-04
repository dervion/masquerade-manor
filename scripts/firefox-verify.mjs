// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
// Drives the real installed Firefox through WebDriver BiDi (no geckodriver, no extra dependency).
// Usage: FIREFOX_PATH=... BASE=http://localhost:5173 node scripts/firefox-verify.mjs
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const FF = process.env.FIREFOX_PATH ?? '/Applications/Firefox.app/Contents/MacOS/firefox';
const BASE = process.env.BASE ?? 'http://localhost:5173';
const PORT = 9333;
const shots = join(root, 'verification', 'screens'); mkdirSync(shots, { recursive: true });
const truth = Object.fromEntries(readdirSync(join(root, 'src/content/scenarios')).map((f) => JSON.parse(readFileSync(join(root, 'src/content/scenarios', f), 'utf8'))).map((s) => [s.guest.name, s.truth]));

const profile = mkdtempSync(join(tmpdir(), 'mm-ff-'));
writeFileSync(join(profile, 'user.js'), 'user_pref("browser.shell.checkDefaultBrowser", false);\nuser_pref("datareporting.policy.dataSubmissionEnabled", false);\nuser_pref("toolkit.telemetry.reportingpolicy.firstRun", false);\nuser_pref("media.autoplay.default", 0);\n');
const ff = spawn(FF, ['-headless', '-no-remote', '-profile', profile, '--remote-debugging-port', String(PORT), '--width', '1360', '--height', '860', 'about:blank'], { stdio: ['ignore', 'pipe', 'pipe'] });
process.on('exit', () => ff.kill()); // never leave a headless Firefox behind, even after a failed check
const version = await new Promise((r) => { const v = spawn(FF, ['--version']); let o = ''; v.stdout.on('data', (d) => (o += d)); v.on('close', () => r(o.trim())); });
await new Promise((r) => { const on = (d) => { if (String(d).includes('WebDriver BiDi listening')) r(); }; ff.stderr.on('data', on); ff.stdout.on('data', on); setTimeout(r, 8000); });

const ws = new WebSocket(`ws://127.0.0.1:${PORT}/session`);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 0; const pending = new Map(); const events = [];
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.type === 'error' ? p.j(new Error(d.error + ': ' + d.message)) : p.r(d.result); } else if (d.method) events.push(d); };
const send = (method, params = {}) => new Promise((r, j) => { const i = ++id; pending.set(i, { r, j }); ws.send(JSON.stringify({ id: i, method, params })); });

await send('session.new', { capabilities: {} });
await send('session.subscribe', { events: ['log.entryAdded'] });
const ctx = (await send('browsingContext.getTree', {})).contexts[0].context;
const nav = (url) => send('browsingContext.navigate', { context: ctx, url, wait: 'complete' });
const de = (v) => {
  if (!v || typeof v !== 'object') return v;
  switch (v.type) {
    case 'undefined': return undefined; case 'null': return null;
    case 'string': case 'number': case 'boolean': return v.value;
    case 'array': return v.value.map(de);
    case 'object': return Object.fromEntries(v.value.map(([k, x]) => [typeof k === 'string' ? k : de(k), de(x)]));
    default: return v.value;
  }
};
const js = async (expr) => { const r = await send('script.evaluate', { expression: `(async () => { ${expr} })()`, target: { context: ctx }, awaitPromise: true, resultOwnership: 'none' }); if (r.type === 'exception') throw new Error(r.exceptionDetails.text); return de(r.result); };
const shot = async (name) => { const r = await send('browsingContext.captureScreenshot', { context: ctx }); writeFileSync(join(shots, name), Buffer.from(r.data, 'base64')); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
const check = (name, ok, detail = '') => { results.push({ name, pass: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); };
const T = JSON.stringify(truth);

// full night
await nav(BASE);
await js(`for (let i=0;i<50 && !document.querySelector('.title-actions .primary');i++) await new Promise(r=>setTimeout(r,100)); return true`);
await shot('firefox-title.png');
await js(`document.querySelector('.title-actions .primary').click(); return true`);
await sleep(300);
const night = await js(`
  const truth = ${T}; const acts = new Set(); const wait = (ms)=>new Promise(r=>setTimeout(r,ms));
  const input = document.querySelector('#ask'); input.value = 'Who are you really? Prove it.';
  document.querySelector('.ask-form').requestSubmit();
  for (let i=0;i<30 && !document.querySelector('.log .line.player');i++) await wait(50);
  const typed = !!document.querySelector('.log .line.player');
  for (let i=0;i<10;i++) {
    acts.add(document.querySelector('.topbar .act').textContent);
    const t = truth[document.querySelector('.plate-name').textContent];
    document.querySelector('.clue')?.click();
    document.querySelector('[data-decision="' + (t === 'genuine' ? 'admit' : 'unmask') + '"]').click();
    await wait(30);
    if (!document.querySelector('.reveal-panel')) return { error: 'no reveal at ' + i };
    document.querySelector('.reveal-panel .primary').click();
    await wait(30);
  }
  return { typed, acts: [...acts], h1: document.querySelector('h1')?.textContent, screen: document.querySelector('#app').dataset.screen };
`);
check('Firefox: typed question answered (mock)', night.typed);
check('Firefox: ten-guest night through four acts to an ending', night.screen === 'end' && night.acts.length === 4, `${night.h1}; ${night.acts?.join(' > ')}`);
await sleep(600); await shot('firefox-ending.png');

// grimoire persists across reload
const g = await js(`[...document.querySelectorAll('.title-actions .seal')].find(b=>/Grimoire/.test(b.textContent)).click(); await new Promise(r=>setTimeout(r,100)); return document.querySelectorAll('.history li').length`);
await nav(BASE);
const persisted = await js(`for (let i=0;i<50 && !document.querySelector('.title-actions .seal');i++) await new Promise(r=>setTimeout(r,100)); [...document.querySelectorAll('.title-actions .seal')].find(b=>/Grimoire/.test(b.textContent)).click(); await new Promise(r=>setTimeout(r,100)); return document.querySelectorAll('.history li').length`);
check('Firefox: Grimoire history saved and survives a reload', g === 10 && persisted === 10, `${g} then ${persisted}`);
await shot('firefox-grimoire.png');

// door rendering and calm motion
await js(`[...document.querySelectorAll('.title-actions .seal')].find(b=>/Close/.test(b.textContent)).click(); await new Promise(r=>setTimeout(r,100)); document.querySelector('.title-actions .primary').click(); return true`);
await sleep(2700); await shot('firefox-door.png');
const render = await js(`const f = document.querySelector('.img-figure') ?? document.querySelector('svg.figure'); const s = f.getBoundingClientRect(); const st = document.querySelector('.stage').getBoundingClientRect(); return { svgW: Math.round(s.width), svgH: Math.round(s.height), stageH: Math.round(st.height), overflow: document.documentElement.scrollWidth - innerWidth, kind: f.tagName.toLowerCase() === 'svg' ? 'svg' : 'image', font: getComputedStyle(document.body).fontSize }`);
check('Firefox: guest figure (supplied portrait or SVG fallback) and stage render with size, no horizontal overflow', render.svgW > 100 && render.svgH > 100 && render.overflow <= 1, JSON.stringify(render));
const calm = await js(`document.querySelector('.settings-trigger').click(); [...document.querySelectorAll('.settings-dropdown .setting-item')].find(b=>/Calm/.test(b.textContent)).click(); await new Promise(r=>setTimeout(r,50)); return getComputedStyle(document.querySelector('.fog1')).animationName`);
check('Firefox: Calm motion removes animation', calm === 'none', calm);
const reveal = await js(`document.querySelector('[data-decision="bar"]').click(); await new Promise(r=>setTimeout(r,50)); return document.querySelector('.reveal-stage').classList.contains('revealed')`);
check('Firefox: unmasking is instant in Calm motion', reveal);

// The original soundtrack in Firefox: Music on, a Web Audio loop with the verified loop points, then Music off stops it.
await nav(BASE);
const track = await js(`
  const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const loops = [];
  const st = AudioBufferSourceNode.prototype.start, sp = AudioBufferSourceNode.prototype.stop;
  AudioBufferSourceNode.prototype.start = function (...a) { const rec = { d: this.buffer?.duration, ls: this.loopStart, le: this.loopEnd, off: a[1], stopped: false }; loops.push(rec); this.__r = rec; return st.apply(this, a); };
  AudioBufferSourceNode.prototype.stop = function (...a) { if (this.__r) this.__r.stopped = true; return sp.apply(this, a); };
  for (let i = 0; i < 50 && !document.querySelector('.title-actions .primary'); i++) await wait(100);
  const musicIn = (selector) => [...document.querySelectorAll(selector)].find((b) => b.textContent === 'Music');
  // Since ec0f30e the title's Music toggle is inside its Settings menu: open it when the toggle is not shown.
  if (!musicIn('.prefs .chip, .setting-item')?.offsetParent) document.querySelector('.settings-trigger')?.click();
  musicIn('.prefs .chip, .setting-item').click(); document.querySelector('.title-actions .primary').click();
  for (let i = 0; i < 60 && !loops.length; i++) await wait(100);
  const on = loops.map((r) => ({ ...r }));
  document.querySelector('.settings-trigger').click();
  const music = musicIn('.settings-dropdown .setting-item');
  music.click(); await wait(500); music.click();
  return { on, stoppedAfterOff: loops[0]?.stopped === true, total: loops.length };
`);
const first = track.on[0];
check('Firefox: Music plays the original soundtrack with loop points 1 to 49 s; Music off stops it', !!first && Math.abs(first.d - 50) < 0.01 && first.ls === 1 && first.le === 49 && first.off === 1 && track.stoppedAfterOff, JSON.stringify(track));

const errors = events.filter((e) => e.method === 'log.entryAdded' && e.params.level === 'error' && !/favicon/.test(e.params.text ?? '')).map((e) => e.params.text);
check('Firefox: no console errors', errors.length === 0, errors.slice(0, 2).join(' | '));

await send('session.end').catch(() => {});
ws.close(); ff.kill();
mkdirSync(join(root, 'verification'), { recursive: true });
writeFileSync(join(root, 'verification', 'firefox-report.json'), JSON.stringify({ generated: new Date().toISOString(), browser: version, results }, null, 2) + '\n');
const failed = results.filter((r) => !r.pass).length;
console.log(`\n${version}: ${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
