// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, extname, join, relative } from 'node:path';
import { inflateSync } from 'node:zlib';

/** Asset intake checks. Pure Node, no dependencies. Used by scripts/asset-intake.ts and tests. */

export interface Spec {
  graphics: { id: string; file: string; width: number; height: number; transparent: boolean; priority: number }[];
  voice: { lineId: string; file: string; text: string; priority: number }[];
  sfx: { id: string; file: string; durationSeconds: number; loop: boolean; priority: number }[];
  /** Original soundtrack files (Opus and MP3), each a padded loop. */
  music?: { id: string; file: string; format: 'ogg' | 'mp3'; durationSeconds: number; loopStart: number; loopEnd: number }[];
}

export interface Finding { level: 'error' | 'warning'; file: string; check: string; message: string }
export interface Readiness { have: number; total: number }
export interface Report {
  findings: Finding[];
  checked: number;
  readiness: { p1Graphics: Readiness; p1Voice: Readiness; p1Sfx: Readiness; allGraphics: Readiness; allVoice: Readiness; allSfx: Readiness };
  missing: { graphics: string[]; voice: string[]; sfx: string[] };
  unexpected: string[];
}

// ---------------- image headers ----------------
export interface ImageInfo { format: 'png' | 'webp' | 'jpeg' | 'unknown'; width: number; height: number; hasAlpha: boolean; /** true/false when pixels were inspected (PNG), undefined when only flags are known */ transparentPixels?: boolean }

export function readImage(buf: Buffer): ImageInfo {
  if (buf.length > 33 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return readPng(buf);
  if (buf.length >= 30 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return readWebp(buf);
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) return { format: 'jpeg', width: 0, height: 0, hasAlpha: false };
  return { format: 'unknown', width: 0, height: 0, hasAlpha: false };
}

function readPng(buf: Buffer): ImageInfo {
  const width = buf.readUInt32BE(16), height = buf.readUInt32BE(20), depth = buf[24], colorType = buf[25], interlace = buf[28];
  let hasTrns = false; const idat: Buffer[] = [];
  for (let p = 8; p + 8 <= buf.length;) {
    const len = buf.readUInt32BE(p), type = buf.toString('ascii', p + 4, p + 8);
    if (type === 'tRNS') hasTrns = true;
    if (type === 'IDAT') idat.push(buf.subarray(p + 8, p + 8 + len));
    if (type === 'IEND') break;
    p += 12 + len;
  }
  const hasAlpha = colorType === 4 || colorType === 6 || hasTrns;
  const info: ImageInfo = { format: 'png', width, height, hasAlpha };
  if ((colorType === 4 || colorType === 6) && depth === 8 && interlace === 0 && idat.length) {
    try {
      const bpp = colorType === 6 ? 4 : 2;
      const raw = inflateSync(Buffer.concat(idat));
      const stride = width * bpp;
      let prev = Buffer.alloc(stride); let any = false;
      for (let y = 0; y < height && !any; y++) {
        const o = y * (stride + 1);
        const ft = raw[o]; const line = Buffer.from(raw.subarray(o + 1, o + 1 + stride));
        for (let i = 0; i < stride; i++) {
          const a = i >= bpp ? line[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
          let add = 0;
          if (ft === 1) add = a; else if (ft === 2) add = b; else if (ft === 3) add = (a + b) >> 1;
          else if (ft === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
          line[i] = (line[i] + add) & 255;
        }
        for (let x = 0; x < width; x++) if (line[x * bpp + bpp - 1] < 255) { any = true; break; }
        prev = line;
      }
      info.transparentPixels = any;
    } catch { /* leave undefined */ }
  }
  return info;
}

function readWebp(buf: Buffer): ImageInfo {
  const kind = buf.toString('ascii', 12, 16);
  if (kind === 'VP8X') return { format: 'webp', width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3), hasAlpha: (buf[20] & 0x10) !== 0 };
  if (kind === 'VP8L') { const b = buf.readUInt32LE(21); return { format: 'webp', width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1, hasAlpha: ((b >> 28) & 1) === 1 }; }
  if (kind === 'VP8 ') return { format: 'webp', width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff, hasAlpha: false };
  return { format: 'webp', width: 0, height: 0, hasAlpha: false };
}

// ---------------- mp3 ----------------
const BR_V1_L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const BR_V2_L3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
const SR = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] } as Record<number, number[]>;

export interface Mp3Info { durationSeconds: number; frames: number; sampleRate: number; bitrateKbps: number }

/** Duration by walking MPEG Layer III frames (works for CBR and VBR). Returns null if no valid frames. */
export function readMp3(buf: Buffer): Mp3Info | null {
  let p = 0;
  if (buf.toString('ascii', 0, 3) === 'ID3' && buf.length > 10) p = 10 + ((buf[6] << 21) | (buf[7] << 14) | (buf[8] << 7) | buf[9]);
  let frames = 0, seconds = 0, sampleRate = 0, kbps = 0, bad = 0;
  while (p + 4 <= buf.length) {
    if (buf[p] === 0xff && (buf[p + 1] & 0xe0) === 0xe0) {
      const ver = (buf[p + 1] >> 3) & 3, layer = (buf[p + 1] >> 1) & 3;
      const bi = (buf[p + 2] >> 4) & 15, si = (buf[p + 2] >> 2) & 3, pad = (buf[p + 2] >> 1) & 1;
      if (ver !== 1 && layer === 1 && bi !== 0 && bi !== 15 && si !== 3) {
        const v1 = ver === 3;
        const br = (v1 ? BR_V1_L3 : BR_V2_L3)[bi], rate = SR[ver][si];
        const len = Math.floor(((v1 ? 144000 : 72000) * br) / rate) + pad;
        if (len >= 4) { frames++; seconds += (v1 ? 1152 : 576) / rate; sampleRate = rate; kbps = br; p += len; continue; }
      }
    }
    if (frames === 0) { p++; if (++bad > 4096) return null; } else if (buf.toString('ascii', p, p + 3) === 'TAG') break; else p++;
  }
  return frames ? { durationSeconds: seconds, frames, sampleRate, bitrateKbps: kbps } : null;
}

// ---------------- csv ----------------
export function parseCsv(t: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

// ---------------- limits ----------------
const KB = 1024;
export const LIMITS = {
  image: { warn: 250 * KB, error: 1024 * KB },
  voice: { warn: 200 * KB, error: 600 * KB },
  sfx: { warn: 300 * KB, error: 1536 * KB },
  loop: { warn: 1536 * KB, error: 4096 * KB },
};

export interface IntakeOptions {
  root: string;               // repository root
  spec: Spec;
  /** Require every present asset to be approved for public release in the provenance register. */
  publicRelease?: boolean;
  /** Optional pixel checks supplied by a browser-based decoder (webp transparency). */
  deepImage?: Record<string, { transparentPixels: boolean; opaque: boolean }>;
}

const walk = (d: string, out: string[] = []): string[] => {
  if (!existsSync(d)) return out;
  for (const f of readdirSync(d)) { if (f.startsWith('.')) continue; const p = join(d, f); statSync(p).isDirectory() ? walk(p, out) : out.push(p); }
  return out;
};

/** What `npm run assets:manifest` would write, derived from the files present. */
export function expectedManifest(root: string): { images: Record<string, string>; voice: Record<string, string>; sfx: Record<string, string>; sfxPublic: Record<string, string>; music: Record<string, string>; video: Record<string, string> } {
  const a = join(root, 'public/assets');
  const m = { images: {} as Record<string, string>, voice: {} as Record<string, string>, sfx: {} as Record<string, string>, sfxPublic: {} as Record<string, string>, music: {} as Record<string, string>, video: {} as Record<string, string> };
  for (const f of walk(join(a, 'img'))) m.images[basename(f, extname(f))] = '/' + relative(join(root, 'public'), f);
  for (const f of walk(join(a, 'voice'))) m.voice[`${basename(join(f, '..'))}.${basename(f, extname(f))}`] = '/' + relative(join(root, 'public'), f);
  const audio = (x: string) => ['.mp3', '.ogg', '.wav', '.m4a'].includes(extname(x));
  for (const f of walk(join(a, 'sfx')).filter(audio)) m.sfx[basename(f, extname(f))] = '/' + relative(join(root, 'public'), f);
  for (const f of walk(join(a, 'sfx-public')).filter(audio)) m.sfxPublic[basename(f, extname(f))] = '/' + relative(join(root, 'public'), f);
  for (const f of walk(join(a, 'music')).filter(audio)) m.music[basename(f)] = '/' + relative(join(root, 'public'), f);
  for (const f of walk(join(a, 'video')).filter((x) => ['.mp4', '.webm'].includes(extname(x)))) m.video[basename(f, extname(f))] = '/' + relative(join(root, 'public'), f);
  return m;
}

const globToRe = (g: string) => new RegExp('^' + g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '.*') + '$');

export function runIntake(o: IntakeOptions): Report {
  const { root, spec } = o;
  const findings: Finding[] = [];
  const add = (level: Finding['level'], file: string, check: string, message: string) => findings.push({ level, file, check, message });
  const rel = (p: string) => relative(root, p).split('\\').join('/');
  const present = walk(join(root, 'public/assets')).map(rel).filter((f) => f !== 'public/assets/manifest.json');
  const presentSet = new Set(present);
  // Public-release replacements (openly licensed) use the same names under sfx-public/, with their licence texts.
  const publicSfx = spec.sfx.map((s) => ({ ...s, file: s.file.replace('public/assets/sfx/', 'public/assets/sfx-public/') }));
  const known = new Set<string>([...spec.graphics.map((g) => g.file), ...spec.voice.map((v) => v.file), ...spec.sfx.map((s) => s.file), ...publicSfx.map((s) => s.file), ...(spec.music ?? []).map((m) => m.file)]);
  for (const f of present) if (/^public\/assets\/sfx(-public)?\/LICENSE-[A-Za-z0-9_-]+\.txt$/.test(f)) known.add(f);
  for (const f of present) if (/^public\/assets\/video\/[a-z0-9_-]+\.(mp4|webm)$/.test(f)) known.add(f);

  // unexpected files (wrong name, wrong place or wrong extension)
  const unexpected = present.filter((f) => !known.has(f));
  for (const f of unexpected) {
    const stem = f.replace(/\.[^./]+$/, '');
    const near = [...known].find((k) => k.replace(/\.[^./]+$/, '') === stem);
    add('error', f, 'filename', near ? `Not an exact filename. Expected "${near}" (the manifest is the source of truth: convert the format or rename).` : 'Unexpected file: not listed in the manifests. Remove it or add it to the content and regenerate the manifests.');
  }

  // images
  for (const g of spec.graphics) {
    if (!presentSet.has(g.file)) continue;
    const buf = readFileSync(join(root, g.file));
    const img = readImage(buf);
    const ext = extname(g.file).slice(1);
    if (img.format !== ext) { add('error', g.file, 'format', `Content is ${img.format}, but the filename says ${ext}.`); continue; }
    if (img.width !== g.width || img.height !== g.height) {
      const same = Math.abs(img.width / img.height - g.width / g.height) < 0.01;
      add(same ? 'warning' : 'error', g.file, 'dimensions', `Is ${img.width}x${img.height}, expected ${g.width}x${g.height}${same ? ' (same aspect ratio; it will be scaled, but figure alignment depends on the exact canvas)' : ''}.`);
    }
    const deep = o.deepImage?.[g.file];
    if (g.transparent) {
      if (!img.hasAlpha) add('error', g.file, 'transparency', 'Needs a transparent background but has no alpha channel.');
      else if (img.transparentPixels === false || (deep && !deep.transparentPixels)) add('error', g.file, 'transparency', 'Has an alpha channel but every pixel is opaque.');
      else if (img.transparentPixels === undefined && !deep) add('warning', g.file, 'transparency', 'Alpha flag is set; pixel transparency not inspected (run with --deep to decode in Chrome).');
    } else if (deep && !deep.opaque) add('warning', g.file, 'transparency', 'Expected an opaque image but it has transparent pixels.');
    else if (img.hasAlpha && !deep) add('warning', g.file, 'transparency', 'Opaque asset carries an alpha channel (harmless, but wastes bytes).');
    const size = buf.length;
    if (size > LIMITS.image.error) add('error', g.file, 'size', `${Math.round(size / KB)} KB is over the ${LIMITS.image.error / KB} KB limit.`);
    else if (size > LIMITS.image.warn) add('warning', g.file, 'size', `${Math.round(size / KB)} KB is over the ${LIMITS.image.warn / KB} KB target.`);
  }

  // voice
  for (const v of spec.voice) {
    if (!presentSet.has(v.file)) continue;
    const buf = readFileSync(join(root, v.file));
    const mp3 = readMp3(buf);
    if (!mp3) { add('error', v.file, 'format', 'Not a readable MPEG Layer III (mp3) file.'); continue; }
    const words = v.text.split(/\s+/).filter(Boolean).length;
    const expected = Math.max(0.8, words / 2.7);
    const d = mp3.durationSeconds;
    if (d < 0.3 || d > 30) add('error', v.file, 'duration', `${d.toFixed(2)} s is outside the usable range (0.3 to 30 s).`);
    else if (d < expected * 0.4 || d > expected * 2.5) add('warning', v.file, 'duration', `${d.toFixed(1)} s for ${words} words (expected about ${expected.toFixed(1)} s). Check it is the right line and not cut off.`);
    if (buf.length > LIMITS.voice.error) add('error', v.file, 'size', `${Math.round(buf.length / KB)} KB is over the ${LIMITS.voice.error / KB} KB limit.`);
    else if (buf.length > LIMITS.voice.warn) add('warning', v.file, 'size', `${Math.round(buf.length / KB)} KB is over the ${LIMITS.voice.warn / KB} KB target.`);
  }

  // sfx
  for (const s of [...spec.sfx, ...publicSfx]) {
    if (!presentSet.has(s.file)) continue;
    const buf = readFileSync(join(root, s.file));
    const mp3 = readMp3(buf);
    if (!mp3) { add('error', s.file, 'format', 'Not a readable MPEG Layer III (mp3) file.'); continue; }
    const d = mp3.durationSeconds;
    if (d < 0.05) add('error', s.file, 'duration', `${d.toFixed(2)} s is too short to be a sound effect.`);
    else if (d < s.durationSeconds * 0.4 || d > s.durationSeconds * 2.5) add('warning', s.file, 'duration', `${d.toFixed(1)} s, the manifest asks for about ${s.durationSeconds} s.`);
    const lim = s.loop ? LIMITS.loop : LIMITS.sfx;
    if (buf.length > lim.error) add('error', s.file, 'size', `${Math.round(buf.length / KB)} KB is over the ${lim.error / KB} KB limit.`);
    else if (buf.length > lim.warn) add('warning', s.file, 'size', `${Math.round(buf.length / KB)} KB is over the ${lim.warn / KB} KB target.`);
  }

  // soundtrack
  for (const m of spec.music ?? []) {
    if (!presentSet.has(m.file)) continue;
    const buf = readFileSync(join(root, m.file));
    if (m.format === 'mp3') {
      const mp3 = readMp3(buf);
      if (!mp3) { add('error', m.file, 'format', 'Not a readable MPEG Layer III (mp3) file.'); continue; }
      if (Math.abs(mp3.durationSeconds - m.durationSeconds) > 0.5) add('error', m.file, 'duration', `${mp3.durationSeconds.toFixed(2)} s; the loop points need ${m.durationSeconds} s (loop ${m.loopStart} to ${m.loopEnd} s). Re-render with scripts/render-soundtrack.mjs --release.`);
    } else if (buf.toString('ascii', 0, 4) !== 'OggS' || !buf.subarray(0, 200).includes(Buffer.from('OpusHead'))) add('error', m.file, 'format', 'Not an Ogg Opus file.');
    if (buf.length > LIMITS.loop.error) add('error', m.file, 'size', `${Math.round(buf.length / KB)} KB is over the ${LIMITS.loop.error / KB} KB limit.`);
  }

  // manifest consistency
  const mp = join(root, 'public/assets/manifest.json');
  const want = expectedManifest(root);
  if (!existsSync(mp)) add(present.length ? 'error' : 'warning', 'public/assets/manifest.json', 'manifest', 'Missing. Run npm run assets:manifest.');
  else {
    let have: any; try { have = JSON.parse(readFileSync(mp, 'utf8')); } catch { add('error', 'public/assets/manifest.json', 'manifest', 'Not valid JSON.'); }
    if (have) for (const [k, mapKey] of [['images', 'images'], ['voice', 'voice'], ['sfx', 'sfx'], ['sfxPublic', 'sfxPublic'], ['music', 'music']] as const) {
      const a = have[mapKey] ?? {}, b = want[k];
      const missingInManifest = Object.keys(b).filter((x) => !(x in a)), stale = Object.keys(a).filter((x) => !(x in b));
      if (missingInManifest.length) add('error', 'public/assets/manifest.json', 'manifest', `${missingInManifest.length} ${k} file(s) are present but not listed (e.g. ${missingInManifest[0]}). Run npm run assets:manifest.`);
      if (stale.length) add('error', 'public/assets/manifest.json', 'manifest', `${stale.length} ${k} entr${stale.length === 1 ? 'y points' : 'ies point'} to files that no longer exist (e.g. ${stale[0]}). Run npm run assets:manifest.`);
    }
  }

  // provenance
  const pp = join(root, 'docs/assets/PROVENANCE.csv');
  const prov: { pattern: RegExp; row: Record<string, string>; raw: string }[] = [];
  if (existsSync(pp)) {
    const [head, ...rows] = parseCsv(readFileSync(pp, 'utf8'));
    for (const r of rows) { const row = Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])); if (row.filename) prov.push({ pattern: globToRe(row.filename), row, raw: row.filename }); }
  } else add('error', 'docs/assets/PROVENANCE.csv', 'provenance', 'Register is missing.');
  const matchedRows = new Set<string>();
  for (const f of present) {
    const hit = prov.find((p) => p.pattern.test(f));
    if (!hit) { add('error', f, 'provenance', 'No row in docs/assets/PROVENANCE.csv covers this file. Add the generating service, date, terms and approval before it is committed.'); continue; }
    matchedRows.add(hit.raw);
    const missing = ['source_service', 'generation_date', 'license_or_terms', 'redistribution_permitted'].filter((k) => !hit.row[k]);
    if (missing.length) add('error', f, 'provenance', `Provenance row is incomplete: ${missing.join(', ')}.`);
    const redistribution = hit.row.redistribution_permitted ?? '';
    if (/^no/i.test(redistribution)) add('error', f, 'provenance', 'Terms do not permit redistribution, so this cannot ship in a public repository.');
    else if (o.publicRelease && !/^yes\b/i.test(redistribution)) add('error', f, 'provenance', 'Redistribution permission must be confirmed for public release.');
    if (!/^yes/i.test(hit.row.approved_for_public ?? '')) add(o.publicRelease ? 'error' : 'warning', f, 'provenance', 'Not yet approved for public release by the maintainer.');
  }
  for (const p of prov) if (/^public\/assets\//.test(p.raw) && !matchedRows.has(p.raw) && !present.some((f) => p.pattern.test(f))) add('warning', p.raw, 'provenance', 'Provenance row refers to a file that is not present.');

  const have = <T extends { file: string; priority: number }>(xs: T[], p?: number): Readiness => { const sel = xs.filter((x) => p === undefined || x.priority === p); return { have: sel.filter((x) => presentSet.has(x.file) && !findings.some((f) => f.file === x.file && f.level === 'error')).length, total: sel.length }; };
  return {
    findings, checked: present.length,
    readiness: { p1Graphics: have(spec.graphics, 1), p1Voice: have(spec.voice, 1), p1Sfx: have(spec.sfx, 1), allGraphics: have(spec.graphics), allVoice: have(spec.voice), allSfx: have(spec.sfx) },
    missing: {
      graphics: spec.graphics.filter((x) => !presentSet.has(x.file)).map((x) => `P${x.priority} ${x.id}`),
      voice: spec.voice.filter((x) => !presentSet.has(x.file)).map((x) => `P${x.priority} ${x.lineId}`),
      sfx: spec.sfx.filter((x) => !presentSet.has(x.file)).map((x) => `P${x.priority} ${x.id}`),
    },
    unexpected,
  };
}
