// SPDX-License-Identifier: AGPL-3.0-only
// Renders the Masquerade Manor soundtrack: four state loops, composed here in code.
//   node scripts/render-soundtrack.mjs --release   the game's soundtrack: the fully original loops only, written to
//                                                  public/assets/music/manor_<state>.{ogg,mp3}, with a report in
//                                                  verification/soundtrack-report.json. Reads no ElevenLabs file.
//   node scripts/render-soundtrack.mjs             the private comparison PoC in local-data/soundtrack-poc/ (also the
//                                                  composite versions with the hall layer, the act cue and stems).
// Original material (all of it written in this file): harmony, melody (one shared "mask motif" transformed per state),
// arrangement, every synthesized instrument (pads, low strings, celesta, pizzicato, Risset-style bell, heartbeat,
// wind), reverb, EQ and mix. Existing material: the hall ambience (ElevenLabs Sound Effects, private) is re-pitched,
// filtered and mixed underneath as one texture layer; the act cue also uses the act bell. No credits are spent.
// Output goes to git-ignored local-data/soundtrack-poc/: loops (with and without the hall layer), private stems,
// and report.json. Nothing is written to public/ and nothing is approved for release.
// Usage: node scripts/render-soundtrack.mjs        (needs ffmpeg with libmp3lame and libopus)
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, statSync, rmSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const RELEASE = process.argv.includes('--release');
const OUT = join(root, 'local-data', 'soundtrack-poc');
const RELEASE_DIR = join(root, 'public', 'assets', 'music');
for (const d of ['loops', 'stems', 'tmp']) mkdirSync(join(OUT, d), { recursive: true });
if (RELEASE) mkdirSync(RELEASE_DIR, { recursive: true });
const SR = 44100, LOOP = 48, N = SR * LOOP;
const FILE_LUFS = -24; // file level; the game plays the loop at a lower element volume (see report)

// ---------- small DSP kit ----------
function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
const stereo = (n = N) => [new Float32Array(n), new Float32Array(n)];
const loopHz = (f) => Math.max(1, Math.round(f * LOOP)) / LOOP; // whole cycles per loop, so drones and LFOs meet at the seam

/** One synthesized note written cyclically into b (it wraps past the loop end), so the loop is seamless by construction. */
function note(b, { f, t, dur, gain, partials, env = 'pad', att = 0.02, rel = 0.6, decay = 1, pan = 0, vib = 0, vibHz = 5, drift = 0 }) {
  const n = Math.floor((dur + (env === 'pad' ? rel : 0)) * SR);
  const len = b[0].length; let k = ((Math.round(t * SR) % len) + len) % len;
  const gl = Math.cos(((pan + 1) * Math.PI) / 4) * gain, gr = Math.sin(((pan + 1) * Math.PI) / 4) * gain;
  const ps = partials.filter(([r]) => f * r < 16000); const ph = new Float64Array(ps.length);
  const sus = Math.floor(dur * SR);
  for (let i = 0; i < n; i++) {
    const s = i / SR; let e;
    if (env === 'pad') { e = s < att ? Math.sin((0.5 * Math.PI * s) / att) ** 2 : 1; if (i >= sus) e *= Math.exp(-(s - dur) / (rel / 4.6)); }
    else if (env === 'perc') e = s < att ? s / att : 1;
    else { e = (s / dur) ** 3; if (s > dur - 0.04) e *= Math.max(0, (dur - s) / 0.04); } // swell, cut at the end
    const fm = (1 + vib * Math.sin(2 * Math.PI * vibHz * s)) * (drift ? 2 ** ((drift * Math.min(1, s / dur)) / 1200) : 1);
    let v = 0;
    for (let p = 0; p < ps.length; p++) { const [r, a, dm = 1] = ps[p]; ph[p] += (2 * Math.PI * f * r * fm) / SR; v += Math.sin(ph[p]) * (env === 'perc' ? a * Math.exp(-s / (decay * dm)) : a); }
    v *= e; b[0][k] += v * gl; b[1][k] += v * gr; if (++k >= len) k = 0;
  }
}
const saw = (K = 10, bright = 3) => Array.from({ length: K }, (_, i) => [i + 1, (1 / (i + 1)) * Math.exp(-i / bright)]);
function pad(b, ms, t, dur, gain, { bright = 2.5, att = 2, rel = 3, vib = 0.0015 } = {}) {
  ms.forEach((m, j) => { for (const [cents, side] of [[-7, -1], [0, 0], [7, 1]]) note(b, { f: mtof(m) * 2 ** (cents / 1200), t, dur, gain: gain / 3, partials: saw(10, bright), att, rel, pan: side * 0.55 * (j % 2 ? -1 : 1), vib, vibHz: 4.3 + j * 0.37 }); });
}
const strings = (b, m, t, dur, gain, o = {}) => note(b, { f: mtof(m), t, dur, gain, partials: saw(8, 2), att: o.att ?? 1.5, rel: o.rel ?? 2.5, vib: 0.0025, vibHz: 5.1, pan: o.pan ?? 0 });
const CELESTA = [[1, 1, 1], [2, 0.3, 0.55], [3, 0.12, 0.4], [4.2, 0.06, 0.25], [5.4, 0.035, 0.2]];
const celesta = (b, m, t, gain, o = {}) => note(b, { f: mtof(m) * 2 ** ((o.cents ?? 0) / 1200), t, dur: (o.decay ?? 1.3) * 5, gain, partials: CELESTA, env: 'perc', att: 0.004, decay: o.decay ?? 1.3, pan: o.pan ?? 0, drift: o.drift ?? 0 });
const pizz = (b, m, t, gain, pan = 0) => note(b, { f: mtof(m), t, dur: 1.4, gain, partials: [[1, 1], [2, 0.5, 0.7], [3, 0.25, 0.5], [4, 0.1, 0.4]], env: 'perc', att: 0.003, decay: 0.28, pan });
const RISSET = [[0.56, 1, 1], [0.92, 0.67, 0.9], [1.19, 1, 0.65], [1.71, 1.8, 0.55], [2, 2.67, 0.325], [2.74, 1.67, 0.35], [3, 1.46, 0.25], [3.76, 1.33, 0.2], [4.07, 1.33, 0.15]].map(([r, a, d]) => [r, a / 6, d]);
const bell = (b, m, t, gain, T = 8) => note(b, { f: mtof(m), t, dur: T * 1.2, gain, partials: RISSET, env: 'perc', att: 0.002, decay: T });
/** A heartbeat: two low, falling thumps ("lub-dub"). */
function heart(b, t, gain, gap = 0.3) {
  for (const [dt, g] of [[0, 1], [gap, 0.7]]) {
    const len = b[0].length; let k = ((Math.round((t + dt) * SR) % len) + len) % len; let ph = 0;
    for (let i = 0; i < 0.22 * SR; i++) { const s = i / SR; ph += (2 * Math.PI * (40 + 34 * Math.exp(-s / 0.03))) / SR; const v = Math.sin(ph) * (1 - Math.exp(-s / 0.004)) * Math.exp(-s / 0.055) * gain * g; b[0][k] += v; b[1][k] += v; if (++k >= len) k = 0; }
  }
}
/** A loop-periodic drone: every partial rounded to whole cycles per loop; optional loop-periodic tremolo and swell. */
function drone(b, f, gain, partials, { pan = 0, tremHz = 0, trem = 0, swellCycles = 0, swellDepth = 0 } = {}) {
  const gl = Math.cos(((pan + 1) * Math.PI) / 4) * gain, gr = Math.sin(((pan + 1) * Math.PI) / 4) * gain;
  const fs = partials.map(([r, a]) => [loopHz(f * r), a]); const th = loopHz(tremHz || 1), sc = swellCycles / LOOP;
  for (let i = 0; i < N; i++) {
    const s = i / SR; let v = 0; for (const [pf, a] of fs) v += Math.sin(2 * Math.PI * pf * s) * a;
    if (trem) v *= 1 - trem * (0.5 + 0.5 * Math.sin(2 * Math.PI * th * s));
    if (swellDepth) v *= 1 - swellDepth * (0.5 + 0.5 * Math.cos(2 * Math.PI * sc * s));
    b[0][i] += v * gl; b[1][i] += v * gr;
  }
}
/** Run a stateful filter over the loop twice and keep the second pass: the filter state at the seam is the steady state. */
function cyclic(x, fn) { const d = new Float32Array(2 * N); d.set(x); d.set(x, N); fn(d); return d.slice(N); }
function biquad(x, { type, f, q = 0.707, db = 0 }) {
  const A = 10 ** (db / 40), w = (2 * Math.PI * f) / SR, al = Math.sin(w) / (2 * q), c = Math.cos(w); let b0, b1, b2, a0, a1, a2;
  if (type === 'peak') { b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A; }
  else if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; } // band-pass
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const y = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = x[i]; y2 = y1; y1 = y; x[i] = y; }
}
/** Wind: white noise through a band-pass whose centre moves with a loop-periodic sweep. */
function wind(b, gain, lo, hi, cycles, seed) {
  for (let ch = 0; ch < 2; ch++) {
    const r = rng(seed + ch); const x = new Float32Array(N); for (let i = 0; i < N; i++) x[i] = r() * 2 - 1;
    const y = cyclic(x, (d) => { let low = 0, band = 0; for (let i = 0; i < d.length; i++) { const s = (i % N) / SR; const fc = lo + (hi - lo) * (0.5 + 0.5 * Math.sin((2 * Math.PI * cycles * s) / LOOP + ch)); const F = 2 * Math.sin((Math.PI * fc) / SR); const hp = d[i] - low - 0.5 * band; band += F * hp; low += F * band; d[i] = band; } });
    for (let i = 0; i < N; i++) b[ch][i] += y[i] * gain;
  }
}
/** A small Freeverb-style room (8 combs, 4 all-passes per side), run cyclically. */
function reverb(b, wet, room = 0.84, damp = 0.25) {
  const combs = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617], aps = [556, 441, 341, 225];
  const out = [0, 1].map((ch) => cyclic(b[ch], (d) => {
    const inp = Float32Array.from(d); d.fill(0); const sp = ch * 23;
    for (const L of combs) { const buf = new Float32Array(L + sp); let j = 0, st = 0; for (let i = 0; i < d.length; i++) { const o = buf[j]; st = o * (1 - damp) + st * damp; buf[j] = inp[i] * 0.015 + st * room; d[i] += o; if (++j >= buf.length) j = 0; } }
    for (const L of aps) { const buf = new Float32Array(L + sp); let j = 0; for (let i = 0; i < d.length; i++) { const o = buf[j]; const v = d[i]; buf[j] = v + o * 0.5; d[i] = o - v; if (++j >= buf.length) j = 0; } }
  }));
  for (let ch = 0; ch < 2; ch++) for (let i = 0; i < N; i++) b[ch][i] = b[ch][i] * (1 - wet * 0.5) + out[ch][i] * wet;
}
const mixInto = (dst, src, g = 1) => { for (let ch = 0; ch < 2; ch++) for (let i = 0; i < dst[ch].length; i++) dst[ch][i] += src[ch][i] * g; };
const scale = (b, g) => { for (const c of b) for (let i = 0; i < c.length; i++) c[i] *= g; return b; };
const interleave = (b) => { const o = new Float32Array(b[0].length * 2); for (let i = 0; i < b[0].length; i++) { o[2 * i] = b[0][i]; o[2 * i + 1] = b[1][i]; } return Buffer.from(o.buffer); };
const tmp = (name) => join(OUT, 'tmp', name);
function ff(args, input) { const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-y', ...args], { input, maxBuffer: 1 << 30 }); if (r.status !== 0) throw new Error(String(r.stderr).slice(-800)); return r; }
const RAW = ['-f', 'f32le', '-ar', String(SR), '-ac', '2'];
function loudness(b) {
  const r = ff([...RAW, '-i', 'pipe:0', '-af', 'ebur128=peak=true+sample', '-f', 'null', '-'], interleave(b)); const t = String(r.stderr);
  const summary = t.slice(t.lastIndexOf('Summary:'));
  return { lufs: Number((summary.match(/I:\s+(-?[\d.]+|-inf) LUFS/) || [])[1]), truePeak: Number((summary.match(/True peak:[\s\S]*?Peak:\s+(-?[\d.]+)/) || [])[1]), samplePeak: Number((summary.match(/Sample peak:[\s\S]*?Peak:\s+(-?[\d.]+)/) || [])[1]) };
}
function decode(file, rate = SR) { const r = ff(['-i', file, '-f', 'f32le', '-ac', '2', '-ar', String(rate), 'pipe:1']); const f = new Float32Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.length / 4); const n = f.length / 2; const b = stereo(n); for (let i = 0; i < n; i++) { b[0][i] = f[2 * i]; b[1][i] = f[2 * i + 1]; } return b; }

// ---------- the hall layer (existing ElevenLabs recording, private) ----------
let HALL; // decoded only in PoC mode
const hallSource = () => (HALL ??= decode(join(root, 'local-data/elevenlabs/sfx-archive/ambient_warm.mp3')));
/** Re-pitched (rate < 1 lowers pitch, as the game does today), low-passed, and folded into a loop with a 4 s equal-power crossfade. */
function hallLayer(rate, lp) {
  const F = 4 * SR; const need = N + F; const b = stereo(need);
  for (let ch = 0; ch < 2; ch++) { const s = hallSource()[ch]; for (let j = 0; j < need; j++) { const p = j * rate, i = Math.floor(p), fr = p - i; b[ch][j] = (s[i] ?? 0) * (1 - fr) + (s[i + 1] ?? 0) * fr; } biquad(b[ch], { type: 'lp', f: lp }); biquad(b[ch], { type: 'lp', f: lp }); }
  const o = stereo();
  for (let ch = 0; ch < 2; ch++) for (let i = 0; i < N; i++) { if (i < F) { const x = i / F; o[ch][i] = b[ch][N + i] * Math.cos((x * Math.PI) / 2) + b[ch][i] * Math.sin((x * Math.PI) / 2); } else o[ch][i] = b[ch][i]; }
  return o;
}

// ---------- the four compositions ----------
// The mask motif, in D: warm D5 F#5 E5 A4 (a welcome), uneasy D5 F5 E5 A4 (minor, a waltz), corrupt D5 F5 Eb5 Ab4
// (flattened to a tritone, sagging in pitch), dark only D5 to Eb5 (the motif cannot finish).
const STATES = [
  {
    id: 'warm', title: 'The Manor Awakens', hall: { rate: 1, lp: 11000, rel: -8 }, wet: 0.22, heartBpm: 0, lufs: FILE_LUFS,
    purpose: 'Four or more candles: welcome, safety, a hall full of guests. No heartbeat.',
    compose(m) {
      const chords = [[38, [50, 57, 61, 66]], [35, [47, 54, 57, 62]], [43, [47, 50, 54, 57]], [40, [50, 55, 59, 66]], [43, [47, 50, 54, 62]], [45, [50, 55, 57, 64]]];
      chords.forEach(([bass, ns], i) => {
        const t = i * 8;
        if (i === 5) { pad(m, ns, t, 4, 0.05, { att: 2.5, rel: 1.5 }); pad(m, [49, 52, 57, 64], t + 4, 4, 0.05, { att: 0.8, rel: 3 }); }
        else pad(m, ns, t, 8, 0.05, { att: 2.5, rel: 3 });
        strings(m, bass, t, 8, 0.07);
        ns.forEach((n, j) => celesta(m, n + 12, t + 4 + j * 0.5, 0.018, { pan: j % 2 ? 0.5 : -0.5, decay: 0.9 })); // a soft music-box arpeggio
      });
      const mel = [[1, 74], [2, 78], [3, 76], [4.5, 69], [9, 78], [10, 76], [11, 74], [12.5, 71], [17, 74], [18, 71], [19.5, 69], [33, 74], [34, 78], [35, 76], [36.5, 69], [41, 76], [42, 74], [43, 73], [45, 69]];
      for (const [t, n] of mel) celesta(m, n, t, 0.07, { pan: -0.15 });
    },
  },
  {
    id: 'uneasy', title: 'Something Behind the Mask', hall: { rate: 0.92, lp: 7000, rel: -8 }, wet: 0.28, heartBpm: 60, heartGain: 0.18, lufs: FILE_LUFS,
    purpose: 'Three candles: the first mistake. The welcome turns into a masquerade waltz in D minor; a distant heartbeat.',
    compose(m, r) {
      const chords = [[38, [50, 53, 57]], [36, [50, 53, 57]], [34, [50, 53, 58]], [33, [49, 52, 55]], [43, [50, 55, 58]], [38, [50, 53, 57]], [39, [51, 55, 58]], [33, [49, 52, 55]], [38, [50, 53, 57]], [34, [50, 53, 58]], [43, [50, 55, 58]], [33, [49, 52, 55]]];
      const beat = 2 / 3;
      chords.forEach(([bass, ns], i) => {
        const t = i * 4; pad(m, ns, t, 4, 0.022, { att: 1.2, rel: 1.5, bright: 1.8 });
        for (let bar = 0; bar < 2; bar++) { const t0 = t + bar * 2; pizz(m, bass, t0, 0.16); for (const bt of [1, 2]) pad(m, ns.map((n) => n + 12), t0 + bt * beat, 0.25, 0.018, { att: 0.02, rel: 0.35, bright: 3 }); }
      });
      const mel = [[0, 74], [0.67, 77], [1.33, 76], [2, 69], [8, 74], [8.67, 77], [9.33, 79], [10, 77], [12, 76], [12.67, 73], [13.33, 69], [16, 79], [16.67, 77], [17.33, 74], [18, 70], [24, 75], [24.67, 74], [25.33, 70], [26, 67], [28, 73], [28.67, 76], [29.33, 79], [30, 76], [32, 74], [32.67, 77], [33.33, 76], [34, 69], [40, 70], [40.67, 74], [41.33, 79], [42, 77], [44, 76], [44.67, 73], [45.33, 76], [46, 69]];
      for (const [t, n] of mel) celesta(m, n, t, 0.06, { pan: 0.2, cents: (r() - 0.5) * 24 }); // a music box slightly out of tune
      wind(m, 0.012, 300, 1200, 2, 11);
    },
  },
  {
    id: 'corrupt', title: 'The Manor Knows', hall: { rate: 0.8, lp: 4000, rel: -8 }, wet: 0.33, heartBpm: 75, heartGain: 0.26, lufs: FILE_LUFS - 0.5,
    purpose: 'One or two candles: the Manor is learning your mistakes. The waltz breaks over a chromatic lament bass; reversed swells, a tremolo, a quicker heartbeat.',
    compose(m, r) {
      const bass = [38, 37, 36, 35, 34, 33, 32, 33, 34, 33, 32, 33]; const beat = 2 / 3;
      drone(m, mtof(38), 0.035, saw(6, 1.5), { tremHz: 7, trem: 0.6, pan: -0.3 });
      drone(m, mtof(44), 0.025, saw(6, 1.5), { tremHz: 6.5, trem: 0.6, pan: 0.3 });
      bass.forEach((b, i) => {
        const t = i * 4; pad(m, [b + 12, b + 15, b + 18, b + 21], t, 4, 0.02, { att: 1, rel: 1.5, bright: 1.5 });
        for (let bar = 0; bar < 2; bar++) { const t0 = t + bar * 2; if (r() > 0.2) pizz(m, b, t0, 0.15); if (r() > 0.5) pad(m, [b + 24, b + 27, b + 30], t0 + beat, 0.22, 0.016, { att: 0.02, rel: 0.3, bright: 3 }); }
      });
      for (const t0 of [0, 12, 24, 36]) {
        for (const n of [62, 68]) note(m, { f: mtof(n), t: t0 - 1.6, dur: 1.6, gain: 0.04, partials: saw(8, 2), env: 'swell', pan: n === 62 ? -0.3 : 0.3 }); // reversed swell into each statement
        [[0, 74], [0.67, 77], [1.33, 75], [2, 68]].forEach(([dt, n]) => celesta(m, n, t0 + dt, 0.065, { drift: -30, cents: (r() - 0.5) * 30, pan: -0.2 }));
      }
      wind(m, 0.016, 500, 2200, 3, 21);
    },
  },
  {
    id: 'dark', title: 'The Last Candle', hall: { rate: 0.68, lp: 2200, rel: -7 }, wet: 0.45, heartBpm: 90, heartGain: 0.34, lufs: FILE_LUFS - 1.5,
    purpose: 'No candles: the last knock. Harmony collapses to a D/Eb cluster over a sub drone; a bell tolls; the motif cannot finish; the heartbeat is close and fast.',
    compose(m) {
      drone(m, mtof(26), 0.09, [[1, 1], [2, 0.3]]);
      drone(m, mtof(38), 0.03, saw(6, 1.2), { pan: -0.2 });
      drone(m, mtof(39), 0.022, saw(6, 1.2), { pan: 0.2, swellCycles: 2, swellDepth: 0.9 });
      for (const t of [0, 12, 24, 36]) bell(m, 62, t, 0.09, 8);
      for (const [t, n] of [[6, 74], [8, 75], [30, 74], [32.5, 75]]) celesta(m, n, t, 0.05, { decay: 2.4, drift: -20 });
      wind(m, 0.03, 250, 900, 2, 31);
    },
  },
];

// ---------- analysis helpers ----------
function seam(b) {
  let jump = 0, ref = []; for (const c of b) { jump = Math.max(jump, Math.abs(c[0] - 2 * c[N - 1] + c[N - 2])); for (let i = 2; i < N; i += 97) ref.push(Math.abs(c[i] - 2 * c[i - 1] + c[i - 2])); }
  ref.sort((a, b2) => a - b2); const p999 = ref[Math.floor(ref.length * 0.999)];
  const rms = (c, a, z) => { let s = 0; for (let i = a; i < z; i++) s += c[i] * c[i]; return Math.sqrt(s / (z - a)); };
  const w = Math.floor(0.25 * SR); const endDb = 20 * Math.log10(rms(b[0], N - w, N) + 1e-9), startDb = 20 * Math.log10(rms(b[0], 0, w) + 1e-9);
  return { seamCurvature: +jump.toExponential(2), p999Curvature: +p999.toExponential(2), seamOk: jump <= p999, rmsLast250msDb: +endDb.toFixed(1), rmsFirst250msDb: +startDb.toFixed(1) };
}
function band(file, lo, hi) { const r = ff(['-i', file, '-af', `highpass=f=${lo},highpass=f=${lo},lowpass=f=${hi},lowpass=f=${hi},ebur128`, '-f', 'null', '-']); const t = String(r.stderr); return Number((t.slice(t.lastIndexOf('Summary:')).match(/I:\s+(-?[\d.]+) LUFS/) || [])[1]); }
// Encoded loops carry 1 s of wrap-around padding on each side. Players loop the interior with Web Audio
// loopStart = PAD and loopEnd = PAD + LOOP, so codec priming and resampler edge effects fall outside the loop.
const PAD = 1;
function padded(b) { const P = PAD * SR; return b.map((c) => { const o = new Float32Array(N + 2 * P); o.set(c.subarray(N - P), 0); o.set(c, P); o.set(c.subarray(0, P), N + P); return o; }); }
function seamAt(b, sr) { // curvature across loopEnd -> loopStart, against the 99.9th percentile inside the loop
  const s = Math.round(PAD * sr), e = Math.round((PAD + LOOP) * sr); let worst = 0, ref = [];
  for (const c of b) { const seq = [c[e - 2], c[e - 1], c[s], c[s + 1]]; worst = Math.max(worst, Math.abs(seq[2] - 2 * seq[1] + seq[0]), Math.abs(seq[3] - 2 * seq[2] + seq[1])); for (let i = s + 2; i < e; i += 97) ref.push(Math.abs(c[i] - 2 * c[i - 1] + c[i - 2])); }
  ref.sort((x, y) => x - y); const p999 = ref[Math.floor(ref.length * 0.999)]; return { decodedSeam: +worst.toExponential(2), decodedP999: +p999.toExponential(2), decodedSeamOk: worst <= p999 };
}
const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
function encode(b, base, dir = join(OUT, 'loops')) {
  const raw = tmp(base + '.f32'); writeFileSync(raw, interleave(padded(b)));
  const mp3 = join(dir, base + '.mp3'), ogg = join(dir, base + '.ogg');
  // -bitexact and no metadata keep the files reproducible from this script
  ff([...RAW, '-i', raw, '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-c:a', 'libmp3lame', '-b:a', '128k', mp3]);
  ff([...RAW, '-i', raw, '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-c:a', 'libopus', '-b:a', '96k', ogg]);
  const dec = decode(mp3), dec48 = decode(ogg, 48000);
  return { mp3Bytes: statSync(mp3).size, oggBytes: statSync(ogg).size, mp3Sha256: sha(mp3), oggSha256: sha(ogg), mp3DecodedSamples: dec[0].length, expectedSamples: N + 2 * PAD * SR,
    mp3Seam: seamAt(dec, SR), oggSeamAt48k: seamAt(dec48, 48000) };
}
const flac = (b, name) => { const raw = tmp(name + '.f32'); writeFileSync(raw, interleave(b)); ff([...RAW, '-i', raw, '-c:a', 'flac', join(OUT, 'stems', name + '.flac')]); };

// ---------- render ----------
const report = { date: new Date().toISOString(), loopSeconds: LOOP, padSeconds: PAD, loopStart: PAD, loopEnd: PAD + LOOP, fileLufsTarget: FILE_LUFS, states: [], cue: null, speech: null };
const t0 = Date.now();
for (const st of STATES) {
  const r = rng(st.id.length * 7919); const music = stereo(); st.compose(music, r);
  for (let ch = 0; ch < 2; ch++) music[ch] = cyclic(music[ch], (d) => biquad(d, { type: 'peak', f: 2500, q: 0.7, db: -4 })); // room for speech
  reverb(music, st.wet);
  const heartS = stereo(); if (st.heartBpm) { const beats = (LOOP * st.heartBpm) / 60, gap = st.heartBpm >= 85 ? 0.24 : 0.3; for (let i = 0; i < beats; i++) heart(heartS, (i * 60) / st.heartBpm, st.heartGain, gap); }
  const composed = stereo(); mixInto(composed, music); mixInto(composed, heartS);
  if (RELEASE) { // the fully original loop: music and heartbeat only, normalized; no hall layer, no ElevenLabs input
    scale(composed, 10 ** ((st.lufs - loudness(composed).lufs) / 20));
    const L = loudness(composed), enc = encode(composed, `manor_${st.id}`, RELEASE_DIR);
    report.states.push({ id: st.id, file: `public/assets/music/manor_${st.id}.{ogg,mp3}`, title: st.title, purpose: st.purpose, heartBpm: st.heartBpm, ...L, ...enc, ...seam(composed) });
    console.log(`${st.id}: ${L.lufs} LUFS, TP ${L.truePeak} dBTP; ${enc.oggBytes} B ogg / ${enc.mp3Bytes} B mp3`);
    continue;
  }
  const cL = loudness(composed);
  const hall = hallLayer(st.hall.rate, st.hall.lp); const hL = loudness(hall);
  const hallGain = 10 ** ((cL.lufs + st.hall.rel - hL.lufs) / 20); scale(hall, hallGain);
  const mix = stereo(); mixInto(mix, composed); mixInto(mix, hall);
  const g = 10 ** ((st.lufs - loudness(mix).lufs) / 20); scale(mix, g); scale(music, g); scale(heartS, g); scale(hall, g); scale(composed, g);
  const gOnly = 10 ** ((st.lufs - loudness(composed).lufs) / 20); const only = scale(stereo().map((c, ch) => Float32Array.from(composed[ch])), gOnly);
  const L = loudness(mix), Lo = loudness(only), Lh = loudness(hall), Lm = loudness(music);
  flac(music, `${st.id}_music`); flac(heartS, `${st.id}_heartbeat`); flac(hall, `${st.id}_hall`);
  const encMix = encode(mix, st.id), encOnly = encode(only, `${st.id}_original`);
  report.states.push({ id: st.id, title: st.title, purpose: st.purpose, heartBpm: st.heartBpm, hallRate: st.hall.rate, hallLowpassHz: st.hall.lp,
    composite: { ...L, ...encMix, ...seam(mix), hallShareLU: +(Lh.lufs - L.lufs).toFixed(1), musicLufs: Lm.lufs },
    originalOnly: { ...Lo, ...encOnly, ...seam(only) } });
  console.log(`${st.id}: composite ${L.lufs} LUFS, TP ${L.truePeak} dBTP, hall ${(Lh.lufs - L.lufs).toFixed(1)} LU below the mix; ${encMix.mp3Bytes} B mp3 / ${encMix.oggBytes} B ogg`);
}

// ---------- act-transition cue: can the act bell become part of a genuine cue? (PoC only) ----------
if (!RELEASE) {
  const CN = 16 * SR, KEEP = 9 * SR; const music = stereo(CN); // the helpers wrap at the buffer end, so render long and keep the start
  pad(music, [50, 57, 62, 66], 0.6, 4, 0.05, { att: 1.2, rel: 2.5 }); strings(music, 38, 0.6, 4, 0.07, { att: 1, rel: 2.5 });
  [[0.9, 62], [1.4, 69], [1.9, 74], [2.6, 78], [3.2, 76], [3.9, 69]].forEach(([t, n]) => celesta(music, n, t, 0.07));
  const bellSrc = decode(join(root, 'local-data/elevenlabs/sfx-archive/bell_act.mp3')); const bellB = stereo(CN);
  for (let ch = 0; ch < 2; ch++) for (let i = 0; i < Math.min(CN, bellSrc[ch].length); i++) bellB[ch][i] = bellSrc[ch][i] * 0.6;
  const mix = stereo(CN); mixInto(mix, music); mixInto(mix, bellB);
  for (const b of [mix, bellB, music]) for (let ch = 0; ch < 2; ch++) { b[ch] = b[ch].slice(0, KEEP); for (let i = KEEP - 1.5 * SR; i < KEEP; i++) b[ch][i] *= (KEEP - i) / (1.5 * SR); }
  const lm = loudness(mix), lb = loudness(bellB); const g = 10 ** ((-20 - lm.lufs) / 20); scale(mix, g); scale(bellB, g);
  const raw = tmp('cue.f32'); writeFileSync(raw, interleave(mix)); ff([...RAW, '-i', raw, '-c:a', 'libmp3lame', '-b:a', '128k', join(OUT, 'loops', 'cue_act.mp3')]);
  report.cue = { id: 'cue_act', seconds: 9, musicOnlyLufs: loudness(music).lufs, lufs: loudness(mix).lufs, bellShareLU: +(lb.lufs - lm.lufs).toFixed(1), mp3Bytes: statSync(join(OUT, 'loops', 'cue_act.mp3')).size };
}

// ---------- speech intelligibility at game levels (PoC only: compares with the private hall recording) ----------
if (!RELEASE) {
  const voice = join(root, 'public/assets/voice/narrator/act.midnight.mp3');
  const GAME_VOL = 0.18, CURRENT_VOL = 0.16; const dB = (v) => 20 * Math.log10(v);
  const vFull = loudness(decode(voice)).lufs, vBand = band(voice, 1000, 4000);
  const rows = [];
  const cur = { warm: [1, 0.16], uneasy: [0.92, 0.15], corrupt: [0.8, 0.14], dark: [0.68, 0.1] };
  for (const st of report.states) {
    const f = join(OUT, 'loops', st.id + '.mp3'), o = join(OUT, 'loops', st.id + '_original.mp3');
    const [rate, vol] = cur[st.id]; const curFile = tmp(`current_${st.id}.wav`);
    ff(['-i', join(root, 'local-data/elevenlabs/sfx-archive/ambient_warm.mp3'), '-af', `asetrate=${SR * rate},aresample=${SR}`, curFile]);
    const curFull = loudness(decode(curFile)).lufs + dB(vol), curBand = band(curFile, 1000, 4000) + dB(vol);
    const compFull = st.composite.lufs + dB(GAME_VOL), compBand = band(f, 1000, 4000) + dB(GAME_VOL), origBand = band(o, 1000, 4000) + dB(GAME_VOL);
    rows.push({ state: st.id, currentInGameLufs: +curFull.toFixed(1), soundtrackInGameLufs: +compFull.toFixed(1), speechMinusCurrentLU: +(vFull - curFull).toFixed(1), speechMinusSoundtrackLU: +(vFull - compFull).toFixed(1), speechBand1to4kMinusSoundtrackLU: +(vBand - compBand).toFixed(1), speechBand1to4kMinusOriginalOnlyLU: +(vBand - origBand).toFixed(1), speechBand1to4kMinusCurrentLU: +(vBand - curBand).toFixed(1) });
  }
  report.speech = { voiceFile: 'narrator/act.midnight.mp3', voiceLufs: vFull, voiceBand1to4kLufs: vBand, soundtrackElementVolume: GAME_VOL, rows };
}
report.renderSeconds = Math.round((Date.now() - t0) / 1000);
if (RELEASE) { delete report.cue; delete report.speech; report.source = 'scripts/render-soundtrack.mjs --release (original composition; no third-party audio)'; }
const reportFile = RELEASE ? join(root, 'verification', 'soundtrack-report.json') : join(OUT, 'report.json');
writeFileSync(reportFile, JSON.stringify(report, null, 2) + '\n');
rmSync(join(OUT, 'tmp'), { recursive: true, force: true });
console.log(`report: ${reportFile} (${report.renderSeconds} s)`);
