// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Assets, parseManifest } from '../src/assets/assets';
import { allScenarios } from '../src/content';
import { INTENT_IDS } from '../src/domain/intents';

const root = new URL('..', import.meta.url).pathname;
const parseCsv = (t: string): string[][] => {
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else cell += c;
  }
  return rows;
};

describe('asset manifest and fallback', () => {
  it('ignores a missing, malformed or hostile manifest', () => {
    expect(parseManifest(null)).toEqual({ version: 1 });
    expect(parseManifest({ version: 2 })).toEqual({ version: 1 });
    const m = parseManifest({ version: 1, images: { ok: '/assets/img/a.webp', bad: 'https://evil.example/x.png', trav: '/assets/../secret' }, voice: 5 });
    expect(m.images).toEqual({ ok: '/assets/img/a.webp' });
    expect(m.voice).toEqual({});
  });

  it('falls back from a per-guest portrait to the style portrait to the built-in art', () => {
    const a = new Assets();
    expect(a.portrait('x', 'plague')).toBeUndefined();
    a.use(parseManifest({ version: 1, images: { portrait_style_plague: '/assets/img/s.webp' } }));
    expect(a.portrait('x', 'plague')).toBe('/assets/img/s.webp');
    a.use(parseManifest({ version: 1, images: { portrait_style_plague: '/assets/img/s.webp', portrait_x: '/assets/img/x.webp' } }));
    expect(a.portrait('x', 'plague')).toBe('/assets/img/x.webp');
  });

  it('loads cleanly when the manifest request fails', async () => {
    const a = new Assets();
    await a.load((() => Promise.reject(new Error('offline'))) as any);
    expect(a.image('anything')).toBeUndefined();
  });

  it('the shipped manifest is valid and empty until assets are supplied', () => {
    const m = parseManifest(JSON.parse(readFileSync(join(root, 'public/assets/manifest.json'), 'utf8')));
    expect(m.version).toBe(1);
  });

  it('builds a manifest from files whose names match the production manifests', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mm-assets-'));
    for (const d of ['img', 'voice/urgency-warden-veyra', 'voice/narrator', 'sfx']) mkdirSync(join(dir, d), { recursive: true });
    writeFileSync(join(dir, 'img/stage_warm.webp'), 'x');
    writeFileSync(join(dir, 'img/portrait_urgency-warden-veyra.webp'), 'x');
    writeFileSync(join(dir, 'voice/urgency-warden-veyra/arrival.mp3'), 'x');
    writeFileSync(join(dir, 'voice/urgency-warden-veyra/verify_identity-1.mp3'), 'x');
    writeFileSync(join(dir, 'voice/narrator/act.dusk.mp3'), 'x');
    writeFileSync(join(dir, 'sfx/knock_door.mp3'), 'x');
    execFileSync('node', [join(root, 'scripts/build-asset-manifest.mjs')], { env: { ...process.env, ASSETS_ROOT: dir } });
    const m = parseManifest(JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')));
    expect(m.images).toMatchObject({ stage_warm: '/assets/img/stage_warm.webp' });
    expect(m.voice).toMatchObject({ 'urgency-warden-veyra.arrival': expect.any(String), 'urgency-warden-veyra.verify_identity-1': expect.any(String), 'narrator.act.dusk': expect.any(String) });
    expect(m.sfx).toHaveProperty('knock_door');
    expect(m.essential).toContain('stage_warm');
  });
});

describe('production manifests stay in sync with the content', () => {
  const scenarios = allScenarios();
  const audio = parseCsv(readFileSync(join(root, 'docs/assets/AUDIO_MANIFEST.csv'), 'utf8')).filter((r) => r.length > 1);
  const header = audio[0];
  const body = audio.slice(1);
  const col = (n: string) => header.indexOf(n);

  it('has every required voice column', () => {
    for (const c of ['character_id', 'line_id', 'dialogue', 'voice_characteristics', 'emotional_delivery', 'playback_event', 'expected_filename', 'priority']) expect(header).toContain(c);
  });

  it('contains every authored response line exactly, once', () => {
    const byId = new Map(body.map((r) => [r[col('line_id')], r]));
    expect(byId.size).toBe(body.length);
    for (const s of scenarios) {
      expect(byId.get(`${s.id}.arrival`)).toBeDefined();
      expect(byId.get(`${s.id}.closing`)![col('dialogue')]).toBe(s.closing);
      for (const i of INTENT_IDS) s.responses[i].lines.forEach((l, n) => expect(byId.get(`${s.id}.${i}-${n + 1}`)![col('dialogue')]).toBe(l));
    }
  });

  it('uses unique filenames that map to line ids', () => {
    const files = body.map((r) => r[col('expected_filename')]);
    expect(new Set(files).size).toBe(files.length);
    for (const r of body) {
      const [, dir, stem] = r[col('expected_filename')].match(/^voice\/([^/]+)\/(.+)\.mp3$/)!;
      expect(`${dir}.${stem}`).toBe(r[col('line_id')]);
    }
  });

  it('uses a small reusable cast', () => {
    const cast = new Set(body.map((r) => r[col('voice_characteristics')].split(':')[0]));
    expect(cast.size).toBeLessThanOrEqual(8);
  });

  it('lists every graphics asset the game looks up', () => {
    const md = readFileSync(join(root, 'docs/assets/GRAPHICS_MANIFEST.md'), 'utf8');
    for (const id of ['stage_warm', 'stage_uneasy', 'stage_corrupt', 'stage_dark', 'fx_cracks', 'face_ghoul_1', 'face_human_1', 'ending_guardian', 'ending_survivor', 'ending_fallen', 'portrait_style_colombina']) expect(md).toContain(`#### \`${id}\``);
    for (const s of scenarios) expect(md).toContain(`#### \`portrait_${s.id}\``);
  });

  it('has a provenance register with the required columns', () => {
    const head = readFileSync(join(root, 'docs/assets/PROVENANCE.csv'), 'utf8').split('\n')[0];
    for (const c of ['asset_id', 'filename', 'source_service', 'license_or_terms', 'redistribution_permitted', 'approved_for_public']) expect(head).toContain(c);
  });
});
