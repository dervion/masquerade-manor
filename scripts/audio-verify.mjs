// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
// Real-Chrome audio playback check (automated; not a human listening test). Usage: BASE=http://localhost:5173 node scripts/audio-verify.mjs
// Hooks HTMLMediaElement.play and records each clip's playing/ended/pause/error events, and hooks Web Audio buffer
// sources (the soundtrack loops) and parameter writes (the procedural heartbeat). Writes verification/audio-report.json.
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
const BASE = process.env.BASE ?? 'http://localhost:5173';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail}`); };

// Web Audio hooks: every AudioBufferSourceNode start/stop/end (soundtrack loops) and every 62 or 58 Hz frequency
// write (the two thumps of the procedural heartbeat in src/ui/audio.ts).
const webAudioHooks = () => {
  window.__loops = []; window.__heart = 0;
  const st = AudioBufferSourceNode.prototype.start, sp = AudioBufferSourceNode.prototype.stop;
  AudioBufferSourceNode.prototype.start = function (...a) {
    const rec = { duration: this.buffer?.duration, loop: this.loop, loopStart: this.loopStart, loopEnd: this.loopEnd, offset: a[1], t0: performance.now(), stopped: false, ended: false };
    window.__loops.push(rec); this.addEventListener('ended', () => (rec.ended = true)); this.__rec = rec; return st.apply(this, a);
  };
  AudioBufferSourceNode.prototype.stop = function (...a) { if (this.__rec) this.__rec.stopped = true; return sp.apply(this, a); };
  const sv = AudioParam.prototype.setValueAtTime;
  AudioParam.prototype.setValueAtTime = function (v, t) { if (v === 62 || v === 58) window.__heart++; return sv.call(this, v, t); };
  window.__liveLoops = () => window.__loops.filter((r) => r.loop && !r.stopped && !r.ended).length;
};
const soundtrackLoops = (loops) => loops.filter((r) => r.loop && r.loopStart === 1 && r.loopEnd === 49 && r.duration >= 49.9 && r.offset === 1);

// The audio toggles live in the Settings menu (title bar or header, since ec0f30e): open it when it is closed.
const toggle = async (page, label) => {
  const item = page.locator('.chip', { hasText: new RegExp(`^${label}$`) }).first();
  if (!(await item.isVisible())) { const trig = page.locator('.settings-trigger:visible').first(); if (await trig.count()) await trig.click(); }
  await item.click();
};
async function session(label, toggles, steps, routes = async () => {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  await routes(ctx);
  await ctx.addInitScript(webAudioHooks);
  await ctx.addInitScript(() => {
    window.__media = [];
    const orig = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      const rec = { src: this.src.replace(location.origin, ''), t0: performance.now(), events: [] };
      // Overlap is judged from the elements' own state at the instant this clip starts: pause() takes effect at once,
      // while its 'pause' event can be dispatched much later on a busy main thread.
      rec.voicesPlaying = /\/voice\//.test(this.src) ? (window.__els ?? []).filter((e) => e !== this && /\/voice\//.test(e.src) && !e.paused && !e.ended).length : 0;
      window.__media.push(rec); (window.__els ??= []).push(this);
      for (const e of ['playing', 'ended', 'pause', 'error']) this.addEventListener(e, () => rec.events.push([e, Math.round(performance.now() - rec.t0), Math.round(this.currentTime * 1000)]));
      const p = orig.call(this);
      p.then(() => rec.resolved = true, (err) => rec.rejected = String(err.name));
      return p;
    };
  });
  const page = await ctx.newPage();
  const music = []; page.on('requestfinished', async (r) => { if (/\/assets\/music\//.test(r.url())) { const z = await r.sizes().catch(() => ({ responseBodySize: 0 })); music.push({ file: new URL(r.url()).pathname.split('/').pop(), bytes: z.responseBodySize }); } });
  const errs = []; page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => m.type() === 'error' && !/favicon\.ico$/.test(m.location().url ?? '') && errs.push(`${m.text()} @ ${m.location().url}`));
  await page.goto(BASE); await page.waitForSelector('.title-actions .primary');
  for (const t of toggles) await toggle(page, t);
  const extra = await steps(page);
  const media = await page.evaluate(() => window.__media);
  const web = await page.evaluate(() => ({ loops: window.__loops, heart: window.__heart, live: window.__liveLoops() }));
  await ctx.close();
  return { media, errs, ...web, music, extra };
}
const playedOk = (r) => r.resolved && r.events.some(([e]) => e === 'playing');
const sfx = (m) => m.filter((r) => r.src.includes('/assets/sfx/'));
const voice = (m) => m.filter((r) => r.src.includes('/assets/voice/'));

// 1. Sound + Music + Narration through one full guest.
const night = async (page) => {
  await page.click('.title-actions .primary');
  await page.waitForTimeout(3500);
  await page.click('.move[data-intent="verify_identity"]');
  await page.waitForTimeout(2500);
  await page.click('[data-decision="unmask"]').catch(() => page.click('[data-decision="bar"]'));
  await page.waitForTimeout(4500);
  await page.click('.reveal-panel .primary');
  await page.waitForTimeout(3000);
};
const all = await session('all', ['Sound', 'Music', 'Narration'], night);
const s1 = sfx(all.media);
const ids = [...new Set(s1.map((r) => r.src.split('/').pop().replace('.mp3', '')))];
check('supplied sound effects actually start playing in Chrome (Sound on)', s1.length > 0 && s1.filter((r) => !r.src.includes('ambient_')).every(playedOk), ids.join(','));
check('knock, creak, crack and mask fall are the openly licensed files; reveal and judgment are synthesized (no file)',
  ['knock_door', 'door_creak', 'mask_crack', 'mask_fall'].every((i) => ids.includes(i)) && !ids.some((i) => /^(reveal_|judgment_|candle_|clue_|ambient_)/.test(i)),
  ids.join(','));
const st1 = soundtrackLoops(all.loops);
check('Music plays the original soundtrack loop with its verified loop points (1 to 49 s of a 50 s file)', st1.length >= 1 && all.music.some((m) => /^manor_warm\.(ogg|mp3)$/.test(m.file)), JSON.stringify({ loops: all.loops.map((l) => [l.duration?.toFixed(2), l.loopStart, l.loopEnd, l.offset]), files: all.music.map((m) => m.file) }));
check('the soundtrack replaces the hall recording: no ambience clip plays', !s1.some((r) => r.src.includes('ambient_')));
check('no procedural heartbeat while the soundtrack plays (it carries its own)', all.heart === 0, `${all.heart} heartbeat writes`);
const v1 = voice(all.media);
check('recorded narration and guest voice clips play', v1.length >= 2 && v1.some(playedOk), v1.map((r) => r.src.replace('/assets/voice/', '')).join(' | '));
// No overlapping dialogue: when a voice clip starts, no earlier voice clip may still be playing.
const overlap = v1.filter((r) => r.voicesPlaying > 0).length;
check('no two voice clips play at the same time', v1.length >= 2 && overlap === 0, `${v1.length} clips, ${overlap} started while another voice was playing`);
check('no console or page errors with all audio on', all.errs.length === 0, all.errs.join(' ; '));

// 2. Music alone: ambience, no effects, no voice.
const musicOnly = await session('music', ['Music'], night);
check('Music alone: the soundtrack plays, no sound effects, no voice', soundtrackLoops(musicOnly.loops).length >= 1 && sfx(musicOnly.media).length === 0 && voice(musicOnly.media).length === 0,
  sfx(musicOnly.media).map((r) => r.src.split('/').pop()).join(','));
const mBytes = musicOnly.music.reduce((a, m) => a + m.bytes, 0);
check('network: one night start fetches the current loop and prefetches only the next state', musicOnly.music.length <= 2 && musicOnly.music.every((m) => /^manor_(warm|uneasy)\./.test(m.file)) && mBytes < 1.7e6, JSON.stringify(musicOnly.music));

// 3. Sound alone: effects, no ambience, no voice.
const soundOnly = await session('sound', ['Sound'], night);
check('Sound alone: effects play, no soundtrack or ambience, no voice', sfx(soundOnly.media).length > 0 && !sfx(soundOnly.media).some((r) => r.src.includes('ambient_')) && soundOnly.loops.filter((l) => l.loop).length === 0 && soundOnly.music.length === 0 && voice(soundOnly.media).length === 0);

// 4. Narration alone, then turned off mid-line, then a decision while a line is playing.
const narr = await session('narr', ['Narration'], async (page) => {
  await page.click('.title-actions .primary');
  await page.locator('.settings-trigger').click();
  const narration = page.locator('.settings-dropdown .setting-item', { hasText: /^Narration$/ });
  await page.waitForTimeout(1200);
  await narration.click();
  await page.waitForTimeout(800);
  await narration.click();
  await page.keyboard.press('Escape');
  await page.click('.move[data-intent="ask_purpose"]');
  await page.waitForTimeout(600);
  await page.click('[data-decision="bar"]');
  await page.waitForTimeout(800);
});
const v4 = voice(narr.media);
check('Narration alone: no effects, soundtrack or ambience', sfx(narr.media).length === 0 && narr.loops.filter((l) => l.loop).length === 0, `${v4.length} voice clips`);
check('turning Narration off pauses the playing clip', v4.length >= 1 && v4[0].events.some(([e]) => e === 'pause' || e === 'ended'), JSON.stringify(v4[0]?.events));
const askClip = v4.find((r) => /ask_purpose/.test(r.src));
check('a decision stops the guest line that was still speaking', !askClip || askClip.events.some(([e]) => e === 'pause' || e === 'ended'), askClip ? JSON.stringify(askClip.events) : 'no recorded ask_purpose clip for this guest');

// 4b. As candles go out, the soundtrack crossfades to the state's own loop; one loop survives each crossfade.
const darken = async (page, until = (st) => st !== 'warm', max = 10, decision = 'admit') => {
  for (let i = 0; i < max; i++) {
    const state = await page.evaluate(() => document.body.dataset.manor);
    if (state && until(state)) break;
    if (!(await page.locator(`[data-decision="${decision}"]`).count())) break; // the night is over
    await page.click(`[data-decision="${decision}"]`); await page.waitForTimeout(250);
    await page.click('.reveal-panel .primary'); await page.waitForTimeout(400);
  }
};
{
  const r = await session('darken', ['Music', 'Calm motion'], async (page) => {
    await page.click('.title-actions .primary'); await page.waitForTimeout(1500);
    let peak = 0; const timer = setInterval(async () => { peak = Math.max(peak, await page.evaluate(() => window.__liveLoops()).catch(() => 0)); }, 150);
    await darken(page); const mid = await page.evaluate(() => window.__liveLoops());
    await page.waitForTimeout(3600); clearInterval(timer);
    return { state: await page.evaluate(() => document.body.dataset.manor), mid, after: await page.evaluate(() => window.__liveLoops()), peak };
  });
  const files = r.music.map((m) => m.file);
  check('as the Manor darkens, the soundtrack crossfades to that state\'s loop and the previous loop stops', r.extra.state !== 'warm' && files.some((f) => f.startsWith(`manor_${r.extra.state}.`)) && soundtrackLoops(r.loops).length >= 2 && r.extra.after === 1 && r.extra.peak <= 2 && r.loops.filter((l) => l.loop).slice(0, -1).every((l) => l.stopped), JSON.stringify({ ...r.extra, files }));
}

// 4d. Every combination of Music, Sound and Narration through one guest.
for (const music of [false, true]) for (const sound of [false, true]) for (const narration of [false, true]) {
  const toggles = [...(music ? ['Music'] : []), ...(sound ? ['Sound'] : []), ...(narration ? ['Narration'] : [])];
  const r = await session(toggles.join('+') || 'none', toggles, night);
  const got = { music: soundtrackLoops(r.loops).length > 0, sound: sfx(r.media).length > 0, narration: voice(r.media).length > 0 };
  check(`combination ${toggles.join(' + ') || 'all off'}: soundtrack iff Music, effects iff Sound, voice iff Narration; no doubled heartbeat; no errors`,
    got.music === music && got.sound === sound && got.narration === narration && r.heart === 0 && r.live <= 1 && r.errs.length === 0, JSON.stringify({ ...got, heart: r.heart, live: r.live, errs: r.errs.length }));
}

// 4e. Music switched off mid-loop and toggled quickly: nothing keeps playing, nothing piles up.
{
  const r = await session('toggle', ['Music'], async (page) => {
    await page.click('.title-actions .primary'); await page.waitForTimeout(2500);
    const before = await page.evaluate(() => window.__liveLoops());
    await page.locator('.settings-trigger').click();
    const chipM = page.locator('.settings-dropdown .setting-item', { hasText: /^Music$/ });
    await chipM.click(); await page.waitForTimeout(600);
    const off = await page.evaluate(() => window.__liveLoops());
    for (let i = 0; i < 7; i++) await toggle(page, 'Music'); // ends on
    await page.keyboard.press('Escape');
    await page.waitForTimeout(4000);
    return { before, off, after: await page.evaluate(() => window.__liveLoops()) };
  });
  check('Music off stops the soundtrack within 0.6 s; rapid toggling leaves exactly one loop', r.extra.before === 1 && r.extra.off === 0 && r.extra.after === 1, JSON.stringify(r.extra));
}

// 4f. Opus not decodable: the MP3 alternative plays. Soundtrack missing: the old fallback plays, with the procedural
// heartbeat from Music alone (Sound off), which before 2026-12-02 was silent.
{
  const r = await session('no-opus', ['Music'], async (page) => { await page.click('.title-actions .primary'); await page.waitForTimeout(3000); },
    (ctx) => ctx.route('**/assets/music/*.ogg', (rt) => rt.fulfill({ status: 200, contentType: 'audio/ogg', body: Buffer.from('not audio') })));
  check('an undecodable Opus file falls back to the MP3 alternative', soundtrackLoops(r.loops).length === 1 && r.music.some((m) => /^manor_warm\.mp3$/.test(m.file)) && r.errs.length === 0, JSON.stringify(r.music));
  const f = await session('no-soundtrack', ['Music', 'Calm motion'], async (page) => {
    await page.click('.title-actions .primary'); await page.waitForTimeout(800);
    await darken(page, () => false, 8, 'bar'); await page.waitForTimeout(3000);
    return { els: await page.evaluate(() => (window.__els ?? []).filter((e) => /ambient_/.test(e.src) && !e.paused).length) };
  }, (ctx) => ctx.route('**/assets/music/**', (rt) => rt.fulfill({ status: 404, body: '' })));
  check('missing soundtrack: the hall or drone fallback plays, with the procedural heartbeat under Music alone, and no errors', soundtrackLoops(f.loops).length === 0 && f.heart > 0 && f.errs.filter((e) => !/Failed to load resource/.test(e)).length === 0, JSON.stringify({ ambienceClips: f.extra.els, heart: f.heart, errs: f.errs.filter((e) => !/Failed to load resource/.test(e)) }));
}

// 4c. No effect file the game can fetch is a restricted ElevenLabs file (by SHA-256; they are archived locally).
{
  const { createHash } = await import('node:crypto');
  const { readFileSync } = await import('node:fs');
  const list = JSON.parse(readFileSync(new URL('../deploy/restricted-assets.json', import.meta.url), 'utf8'));
  const banned = new Set([...list.files, ...(list.derived?.files ?? [])].map((f) => f.sha256));
  const man = await (await fetch(new URL('/assets/manifest.json', BASE))).json();
  const urls = Object.values({ ...(man.sfx ?? {}), ...(man.sfxPublic ?? {}) });
  const hits = [];
  for (const u of urls) { const r = await fetch(new URL(u, BASE)); const h = createHash('sha256').update(Buffer.from(await r.arrayBuffer())).digest('hex'); if (banned.has(h)) hits.push(u); }
  // Five names are reused by the openly licensed set (checked by hash above); the other seven must not exist at all.
  const shipped = new Set(urls.map((u) => u.split('/').pop()));
  const gone = list.files.map((f) => f.file.split('/').pop()).filter((n) => !shipped.has(n));
  const served = (await Promise.all(gone.map(async (n) => (await fetch(new URL('/assets/sfx/' + n, BASE))).headers.get('content-type') ?? ''))).filter((t) => /audio/.test(t)).length;
  check('no served effect is a restricted ElevenLabs file, and the archived-only effects are not served', urls.length === 5 && hits.length === 0 && gone.length === 7 && served === 0, `${urls.length} effects hash-checked, restricted ${hits.length}; ${gone.length} archived-only names, served as audio ${served}`);
}

// 5. Missing file falls back without errors.
const ctx = await browser.newContext();
await ctx.route('**/assets/sfx/knock_door.mp3', (r) => r.fulfill({ status: 404, body: '' }));
await ctx.route('**/assets/voice/**', (r) => r.fulfill({ status: 404, body: '' }));
const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(BASE); await page.waitForSelector('.title-actions .primary');
for (const t of ['Sound', 'Narration']) await toggle(page, t);
await page.click('.title-actions .primary'); await page.waitForTimeout(2500);
await page.click('.move[data-intent="ask_purpose"]'); await page.waitForTimeout(800);
const alive = await page.locator('.move[data-intent="verify_identity"]').isEnabled();
check('missing sound or voice files fall back and the game stays playable', errs.length === 0 && alive, errs.join(';'));
await ctx.close();

const version = browser.version();
await browser.close();
const fail = results.filter((r) => !r.ok).length;
writeFileSync(new URL('../verification/audio-report.json', import.meta.url), JSON.stringify({ browser: `Chrome ${version}`, base: BASE, date: new Date().toISOString(), note: 'Automated playback events only. No human listening.', results }, null, 2) + '\n');
console.log(`\nChrome ${version}: ${results.length - fail} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
