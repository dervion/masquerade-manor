// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
// Public-release sound set: the restricted ElevenLabs effects never ship; openly licensed replacements do.
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, mkdirSync, copyFileSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Assets, parseManifest } from '../src/assets/assets';

const sha = (f: string) => createHash('sha256').update(readFileSync(f)).digest('hex');
const restricted = JSON.parse(readFileSync('deploy/restricted-assets.json', 'utf8')) as { files: { file: string; sha256: string }[] };
const csv = readFileSync('docs/assets/PROVENANCE.csv', 'utf8');
/** In the AGPL publication candidate some assets may be absent until approved. */
const packaged = JSON.parse(readFileSync('package.json', 'utf8')).license === 'AGPL-3.0-only';
const ARCHIVE = 'local-data/elevenlabs/sfx-archive/';
const publicSfx = 'public/assets/sfx';

describe('restricted assets (ElevenLabs Exhibit 4): archived, never in the repository', () => {
  it('the 12 ElevenLabs effects are registered at the private archive, and none is under public/', () => {
    const rows = csv.split('\n').filter((l) => /^[^,]+,[^,]+,sfx,"?ElevenLabs\b/.test(l));
    expect(restricted.files).toHaveLength(12);
    for (const f of restricted.files) expect(f.file.startsWith(ARCHIVE), f.file).toBe(true);
    // In this repository the rows point at the archive; the publication candidate drops them entirely.
    expect(rows.every((r) => r.split(',')[1].startsWith(ARCHIVE))).toBe(true);
    for (const f of restricted.files) if (existsSync(f.file)) expect(sha(f.file), f.file).toBe(f.sha256);
  });

  it('nothing under public/ matches a restricted hash, and check-static still catches a renamed copy', () => {
    expect(spawnSync(process.execPath, ['scripts/check-static.mjs', 'public/assets']).status).toBe(0);
    // Self-contained (the archive is local only): a generated file on a temporary list is caught under another name.
    const d = mkdtempSync(join(tmpdir(), 'mm-static-'));
    mkdirSync(join(d, 'deep'), { recursive: true });
    writeFileSync(join(d, 'original.mp3'), 'not really audio, but restricted for this test');
    const list = join(d, 'list.json');
    writeFileSync(list, JSON.stringify({ reason: 'test', files: [{ file: 'original.mp3', sha256: sha(join(d, 'original.mp3')) }] }));
    copyFileSync(join(d, 'original.mp3'), join(d, 'deep', 'renamed.bin'));
    const scan = mkdtempSync(join(tmpdir(), 'mm-scan-')); copyFileSync(join(d, 'deep', 'renamed.bin'), join(scan, 'renamed.bin'));
    expect(spawnSync(process.execPath, ['scripts/check-static.mjs', scan], { env: { ...process.env, RESTRICTED_LIST: list } }).status).toBe(1);
    expect(spawnSync(process.execPath, ['scripts/check-static.mjs', 'public/assets'], { env: { ...process.env, RESTRICTED_LIST: list } }).status).toBe(0);
    // And every archived file that is present locally still matches its recorded hash.
    const any = restricted.files.find((f) => existsSync(f.file));
    if (any) { copyFileSync(any.file, join(scan, 'x.bin')); expect(spawnSync(process.execPath, ['scripts/check-static.mjs', scan]).status).toBe(1); }
  });

  it('the game\'s effects are the openly licensed set, recorded with hashes, and none is a restricted file', () => {
    const files = existsSync(publicSfx) ? readdirSync(publicSfx).filter((f) => f.endsWith('.mp3')) : [];
    const allowed = ['bell_act.mp3', 'door_creak.mp3', 'knock_door.mp3', 'mask_crack.mp3', 'mask_fall.mp3'];
    if (packaged) for (const f of files) expect(allowed).toContain(f); // a release may omit unapproved effects
    else expect(files.sort()).toEqual(allowed);
    const banned = new Set(restricted.files.map((f) => f.sha256));
    for (const f of files) {
      const p = join(publicSfx, f);
      const row = csv.split('\n').find((l) => l.split(',')[1].replace(/^"|"$/g, '') === p)!;
      expect(row, p).toMatch(/CC0 1\.0|Original/);
      expect(row, p).toContain(sha(p));
      expect(banned.has(sha(p))).toBe(false);
    }
    expect(existsSync('public/assets/sfx-public')).toBe(false);
  });
});

describe('effects lookup', () => {
  it('uses the effects in the manifest, and synthesis (undefined) where there is no file', () => {
    const a = new Assets(); a.use(parseManifest({ version: 1, sfx: { knock_door: '/assets/sfx/knock_door.mp3' } }));
    expect(a.sfx('knock_door')).toBe('/assets/sfx/knock_door.mp3');
    expect(a.sfx('clue_found')).toBeUndefined();
  });
});

describe('original soundtrack (public candidate)', () => {
  const all = JSON.parse(readFileSync('deploy/restricted-assets.json', 'utf8')) as { files: { sha256: string }[]; derived?: { files: { file: string; sha256: string }[] } };
  const banned = new Set([...all.files, ...(all.derived?.files ?? [])].map((f) => f.sha256));
  const musicDir = 'public/assets/music';
  const files = existsSync(musicDir) ? readdirSync(musicDir) : [];
  it('checks original loops and their provenance when present', () => {
    const allowed = ['corrupt', 'dark', 'uneasy', 'warm'].flatMap((s) => [`manor_${s}.mp3`, `manor_${s}.ogg`]).sort();
    if (!packaged) expect(files.sort()).toEqual(allowed);
    for (const name of files) {
      expect(allowed).toContain(name);
      const f = join(musicDir, name);
      expect(banned.has(sha(f)), f).toBe(false);
      const row = csv.split('\n').find((l) => l.includes(sha(f)));
      expect(row, `${f} hash in PROVENANCE.csv`).toBeTruthy();
      expect(row).toMatch(/"yes \(original work; no third-party audio\)","(no|yes)"/);
    }
  });
  it('the composite versions and the ending films are blocked by hash wherever they are', () => {
    expect(all.derived?.files.length).toBeGreaterThanOrEqual(9);
    const present = all.derived!.files.filter((f) => existsSync(f.file));
    for (const f of present) expect(sha(f.file), f.file).toBe(f.sha256);
    if (present.length) {
      const d = mkdtempSync(join(tmpdir(), 'mm-derived-')); copyFileSync(present[0].file, join(d, 'soundtrack.ogg'));
      expect(spawnSync('node', ['scripts/check-static.mjs', d]).status).toBe(1);
    }
    if (existsSync(musicDir)) expect(spawnSync('node', ['scripts/check-static.mjs', musicDir]).status).toBe(0);
  });
  it('the manifest lists the available soundtrack formats, Opus first', () => {
    const a = new Assets(); a.use(parseManifest(JSON.parse(readFileSync('public/assets/manifest.json', 'utf8'))));
    const formats = [{ url: '/assets/music/manor_dark.ogg', type: 'audio/ogg; codecs=opus' }, { url: '/assets/music/manor_dark.mp3', type: 'audio/mpeg' }];
    expect(a.music('manor_dark')).toEqual(formats.filter(({ url }) => existsSync(`public${url}`)));
  });
});
