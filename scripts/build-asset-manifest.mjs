// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
// Scans public/assets/{img,voice,sfx,sfx-public,music} and writes public/assets/manifest.json. Run: npm run assets:manifest
// sfx-public holds openly licensed replacements used by the public release (and by ?audio=public in development).
import { readdirSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.argv[2] ?? process.env.ASSETS_ROOT ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'assets');
const IMG = new Set(['.webp', '.png', '.jpg', '.jpeg', '.avif']);
const AUD = new Set(['.mp3', '.ogg', '.wav', '.m4a']);
const VID = new Set(['.mp4', '.webm']);
const list = (d) => (existsSync(d) ? readdirSync(d).filter((f) => !f.startsWith('.')) : []);

const images = {}; const voice = {}; const sfx = {}; const sfxPublic = {}; const music = {}; const video = {};
for (const f of list(join(root, 'img'))) if (IMG.has(extname(f))) images[basename(f, extname(f))] = `/assets/img/${f}`;
for (const d of list(join(root, 'voice'))) {
  const p = join(root, 'voice', d);
  if (!statSync(p).isDirectory()) continue;
  for (const f of list(p)) if (AUD.has(extname(f))) voice[`${d}.${basename(f, extname(f))}`] = `/assets/voice/${d}/${f}`;
}
for (const f of list(join(root, 'sfx'))) if (AUD.has(extname(f))) sfx[basename(f, extname(f))] = `/assets/sfx/${f}`;
// music: the original soundtrack, keyed by file name with its format (manor_warm.ogg, manor_warm.mp3)
for (const f of list(join(root, 'music'))) if (AUD.has(extname(f))) music[f] = `/assets/music/${f}`;
for (const f of list(join(root, 'sfx-public'))) if (AUD.has(extname(f))) sfxPublic[basename(f, extname(f))] = `/assets/sfx-public/${f}`;
for (const f of list(join(root, 'video'))) if (VID.has(extname(f))) video[basename(f, extname(f))] = `/assets/video/${f}`;

const essential = Object.keys(images).filter((id) => id === 'stage_warm');
writeFileSync(join(root, 'manifest.json'), JSON.stringify({ version: 1, essential, images, voice, sfx, ...(Object.keys(sfxPublic).length ? { sfxPublic } : {}), ...(Object.keys(music).length ? { music } : {}), ...(Object.keys(video).length ? { video } : {}) }, null, 2) + '\n');
console.log(`manifest: ${Object.keys(images).length} images, ${Object.keys(voice).length} voice lines, ${Object.keys(sfx).length} sfx, ${Object.keys(sfxPublic).length} public-release sfx, ${Object.keys(music).length} soundtrack files, ${Object.keys(video).length} videos`);
