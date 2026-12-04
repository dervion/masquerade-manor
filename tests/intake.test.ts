// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { readImage, readMp3, runIntake, type Spec } from '../src/tools/intake';

// ---- synthetic assets ----
const png = (w: number, h: number, alpha: 'none' | 'opaque' | 'transparent'): Buffer => {
  const bpp = alpha === 'none' ? 3 : 4;
  const raw = Buffer.alloc(h * (w * bpp + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * bpp + 1) + 1 + x * bpp; raw[o] = 120; raw[o + 1] = 60; raw[o + 2] = 30; if (bpp === 4) raw[o + 3] = alpha === 'transparent' && x < w / 2 ? 0 : 255; }
  const chunk = (t: string, d: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); return Buffer.concat([l, Buffer.from(t), d, Buffer.alloc(4)]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = bpp === 4 ? 6 : 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
};
const webp = (w: number, h: number, alpha: boolean): Buffer => {
  const b = Buffer.alloc(30); b.write('RIFF', 0); b.writeUInt32LE(22, 4); b.write('WEBPVP8X', 8); b.writeUInt32LE(10, 16);
  b[20] = alpha ? 0x10 : 0; b.writeUIntLE(w - 1, 24, 3); b.writeUIntLE(h - 1, 27, 3); return b;
};
const mp3 = (seconds: number): Buffer => { const n = Math.round(seconds / (1152 / 44100)); return Buffer.concat(Array.from({ length: n }, () => { const f = Buffer.alloc(417); f.set([0xff, 0xfb, 0x90, 0x00]); return f; })); };

const spec: Spec = {
  graphics: [
    { id: 'stage_warm', file: 'public/assets/img/stage_warm.webp', width: 64, height: 48, transparent: false, priority: 1 },
    { id: 'face_ghoul_1', file: 'public/assets/img/face_ghoul_1.webp', width: 60, height: 80, transparent: true, priority: 1 },
    { id: 'logo', file: 'public/assets/img/logo.webp', width: 40, height: 10, transparent: true, priority: 3 },
  ],
  voice: [{ lineId: 'g.arrival', file: 'public/assets/voice/g/arrival.mp3', text: 'Good evening, doorkeeper, may I come in out of the cold tonight?', priority: 1 }],
  sfx: [{ id: 'knock_door', file: 'public/assets/sfx/knock_door.mp3', durationSeconds: 2, loop: false, priority: 1 }],
};
const PROV = 'asset_id,filename,type,source_service,generation_date,prompt_or_input_ref,license_or_terms,redistribution_permitted,approved_for_public,approved_by,notes\n';
const setup = (files: Record<string, Buffer>, prov = '', manifest?: object) => {
  const root = mkdtempSync(join(tmpdir(), 'mm-intake-'));
  for (const [p, b] of Object.entries(files)) { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), b); }
  mkdirSync(join(root, 'docs/assets'), { recursive: true }); writeFileSync(join(root, 'docs/assets/PROVENANCE.csv'), PROV + prov);
  mkdirSync(join(root, 'public/assets'), { recursive: true });
  if (manifest) writeFileSync(join(root, 'public/assets/manifest.json'), JSON.stringify(manifest));
  return root;
};
const provRow = (file: string, over: Partial<Record<string, string>> = {}) => `"x","${file}","image","ElevenLabs","2026-11-29","ref","commercial licence, redistribution allowed","${over.red ?? 'yes'}","${over.pub ?? 'yes'}","maintainer",""\n`;
const good = {
  'public/assets/img/stage_warm.webp': webp(64, 48, false),
  'public/assets/img/face_ghoul_1.webp': webp(60, 80, true),
  'public/assets/voice/g/arrival.mp3': mp3(3.6),
  'public/assets/sfx/knock_door.mp3': mp3(2),
};
const goodManifest = { version: 1, images: { stage_warm: '/assets/img/stage_warm.webp', face_ghoul_1: '/assets/img/face_ghoul_1.webp' }, voice: { 'g.arrival': '/assets/voice/g/arrival.mp3' }, sfx: { knock_door: '/assets/sfx/knock_door.mp3' } };
const goodProv = provRow('public/assets/img/*') + provRow('public/assets/voice/**') + provRow('public/assets/sfx/*');
const errs = (r: ReturnType<typeof runIntake>, check?: string) => r.findings.filter((f) => f.level === 'error' && (!check || f.check === check));

describe('header parsers', () => {
  it('reads PNG dimensions, alpha channel and real transparent pixels', () => {
    expect(readImage(png(7, 5, 'none'))).toMatchObject({ format: 'png', width: 7, height: 5, hasAlpha: false });
    expect(readImage(png(7, 5, 'opaque'))).toMatchObject({ hasAlpha: true, transparentPixels: false });
    expect(readImage(png(7, 5, 'transparent'))).toMatchObject({ hasAlpha: true, transparentPixels: true });
  });
  it('reads WebP dimensions and alpha flag', () => {
    expect(readImage(webp(1600, 1200, false))).toMatchObject({ format: 'webp', width: 1600, height: 1200, hasAlpha: false });
    expect(readImage(webp(900, 1200, true))).toMatchObject({ width: 900, height: 1200, hasAlpha: true });
  });
  it('measures MP3 duration, including behind an ID3 tag, and rejects junk', () => {
    expect(readMp3(mp3(2))!.durationSeconds).toBeCloseTo(2, 1);
    const tagged = Buffer.concat([Buffer.from('ID3\x03\x00\x00\x00\x00\x00\x0a'), Buffer.alloc(10), mp3(1)]);
    expect(readMp3(tagged)!.durationSeconds).toBeCloseTo(1, 1);
    expect(readMp3(Buffer.from('not audio at all'.repeat(400)))).toBeNull();
  });
});

describe('intake checks', () => {
  it('passes a correct set and reports readiness', () => {
    const r = runIntake({ root: setup(good, goodProv, goodManifest), spec });
    expect(errs(r)).toEqual([]);
    expect(r.readiness.p1Graphics).toEqual({ have: 2, total: 2 });
    expect(r.readiness.p1Voice).toEqual({ have: 1, total: 1 });
    expect(r.missing.graphics).toEqual(['P3 logo']);
  });

  it('treats a missing asset as readiness, not an error', () => {
    const r = runIntake({ root: setup({}, '', undefined), spec });
    expect(errs(r)).toEqual([]);
    expect(r.readiness.p1Graphics.have).toBe(0);
  });

  it('flags wrong dimensions, and warns for a scaled image with the right aspect ratio', () => {
    const files = { ...good, 'public/assets/img/stage_warm.webp': webp(64, 40, false), 'public/assets/img/face_ghoul_1.webp': webp(30, 40, true) };
    const r = runIntake({ root: setup(files, goodProv, goodManifest), spec });
    expect(errs(r, 'dimensions').map((f) => f.file)).toEqual(['public/assets/img/stage_warm.webp']);
    expect(r.findings.some((f) => f.level === 'warning' && f.check === 'dimensions' && f.file.includes('face_ghoul_1'))).toBe(true);
  });

  it('rejects an opaque image where transparency is required, and a PNG saved with a webp name', () => {
    const files = { ...good, 'public/assets/img/face_ghoul_1.webp': webp(60, 80, false), 'public/assets/img/stage_warm.webp': png(64, 48, 'none') };
    const r = runIntake({ root: setup(files, goodProv, goodManifest), spec });
    expect(errs(r, 'transparency')).toHaveLength(1);
    expect(errs(r, 'format').some((f) => f.message.includes('png'))).toBe(true);
  });

  it('catches an alpha channel that is fully opaque (PNG) when the filename is .png-like content', () => {
    const s2: Spec = { ...spec, graphics: [{ id: 'a', file: 'public/assets/img/a.png', width: 8, height: 8, transparent: true, priority: 1 }], voice: [], sfx: [] };
    const bad = runIntake({ root: setup({ 'public/assets/img/a.png': png(8, 8, 'opaque') }, provRow('public/assets/img/*'), { version: 1, images: { a: '/assets/img/a.png' } }), spec: s2 });
    expect(errs(bad, 'transparency')).toHaveLength(1);
    const ok = runIntake({ root: setup({ 'public/assets/img/a.png': png(8, 8, 'transparent') }, provRow('public/assets/img/*'), { version: 1, images: { a: '/assets/img/a.png' } }), spec: s2 });
    expect(errs(ok)).toEqual([]);
  });

  it('requires exact filenames and flags unexpected files', () => {
    const files = { ...good, 'public/assets/img/stage_warm.png': webp(64, 48, false), 'public/assets/img/surprise.webp': webp(8, 8, false), 'public/assets/voice/g/arrival.wav': Buffer.alloc(10) };
    const r = runIntake({ root: setup(files, goodProv, goodManifest), spec });
    expect(r.unexpected.sort()).toEqual(['public/assets/img/stage_warm.png', 'public/assets/img/surprise.webp', 'public/assets/voice/g/arrival.wav']);
    expect(errs(r, 'filename').find((f) => f.file.endsWith('stage_warm.png'))!.message).toContain('stage_warm.webp');
  });

  it('checks audio duration and size', () => {
    const files = { ...good, 'public/assets/voice/g/arrival.mp3': mp3(0.1), 'public/assets/sfx/knock_door.mp3': mp3(9) };
    const r = runIntake({ root: setup(files, goodProv, goodManifest), spec });
    expect(errs(r, 'duration').map((f) => f.file)).toEqual(['public/assets/voice/g/arrival.mp3']);
    expect(r.findings.some((f) => f.level === 'warning' && f.check === 'duration' && f.file.includes('knock_door'))).toBe(true);
    const big = runIntake({ root: setup({ ...good, 'public/assets/voice/g/arrival.mp3': mp3(60) }, goodProv, goodManifest), spec });
    expect(errs(big, 'duration').length + errs(big, 'size').length).toBeGreaterThan(0);
  });

  it('detects a stale or incomplete manifest', () => {
    const r = runIntake({ root: setup(good, goodProv, { version: 1, images: { stage_warm: '/assets/img/stage_warm.webp', gone: '/assets/img/gone.webp' }, voice: {}, sfx: {} }), spec });
    const m = errs(r, 'manifest').map((f) => f.message).join(' ');
    expect(m).toMatch(/present but not listed/);
    expect(m).toMatch(/no longer exist/);
    expect(errs(runIntake({ root: setup(good, goodProv), spec }), 'manifest')).toHaveLength(1);
  });

  it('requires a complete, approved provenance row for every file', () => {
    const none = runIntake({ root: setup(good, '', goodManifest), spec });
    expect(errs(none, 'provenance')).toHaveLength(4);
    const incomplete = runIntake({ root: setup(good, `"x","public/assets/img/*","image","","","ref","","yes","yes","",""\n` + provRow('public/assets/voice/**') + provRow('public/assets/sfx/*'), goodManifest), spec });
    expect(errs(incomplete, 'provenance').some((f) => /incomplete/.test(f.message))).toBe(true);
    const noRedist = runIntake({ root: setup(good, provRow('public/assets/img/*', { red: 'no' }) + provRow('public/assets/voice/**') + provRow('public/assets/sfx/*'), goodManifest), spec });
    expect(errs(noRedist, 'provenance').some((f) => /redistribution/.test(f.message))).toBe(true);
  });

  it('warns about unapproved assets, and fails them for a public release', () => {
    const prov = provRow('public/assets/img/*', { pub: 'pending' }) + provRow('public/assets/voice/**', { red: 'pending' }) + provRow('public/assets/sfx/*');
    const dev = runIntake({ root: setup(good, prov, goodManifest), spec });
    expect(errs(dev, 'provenance')).toHaveLength(0);
    expect(dev.findings.filter((f) => f.check === 'provenance' && f.level === 'warning').length).toBe(2);
    const pub = runIntake({ root: setup(good, prov, goodManifest), spec, publicRelease: true });
    expect(errs(pub, 'provenance')).toHaveLength(3);
  });
});

describe('the real repository today', () => {
  it('has a valid spec mirror and no asset intake errors', () => {
    const root = new URL('..', import.meta.url).pathname;
    const real = JSON.parse(readFileSync(join(root, 'docs/assets/asset-spec.json'), 'utf8')) as Spec;
    expect(real.graphics.filter((g) => g.priority === 1)).toHaveLength(18);
    expect(real.voice.filter((v) => v.priority === 1)).toHaveLength(32);
    expect(real.graphics).toHaveLength(53);
    const r = runIntake({ root, spec: real });
    expect(r.findings.filter((f) => f.level === 'error')).toEqual([]);
  });
});
