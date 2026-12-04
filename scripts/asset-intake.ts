// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
// Checks supplied art, voice and sound against the manifests before they are committed.
//   npm run assets:check                 header-level checks (fast, no browser)
//   npm run assets:check -- --deep       also decode every image in Chrome to confirm real transparency
//   npm run assets:check -- --public     treat "not approved for public release" as an error
//   npm run assets:check -- --strict     exit non-zero on warnings too
//   ASSET_INTAKE_ROOT=/local/staging npm run assets:check -- --deep
import { readFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readImage, runIntake, type Spec } from '../src/tools/intake';

const repository = join(dirname(fileURLToPath(import.meta.url)), '..');
const root = resolve(process.env.ASSET_INTAKE_ROOT ?? repository);
const args = new Set(process.argv.slice(2));
const spec = JSON.parse(readFileSync(join(repository, 'docs/assets/asset-spec.json'), 'utf8')) as Spec;

let deepImage: Record<string, { transparentPixels: boolean; opaque: boolean }> | undefined;
if (args.has('--deep')) {
  const { chromium } = await import('playwright-core');
  const files = spec.graphics.filter((g) => { try { return readImage(readFileSync(join(root, g.file))).format !== 'unknown'; } catch { return false; } });
  if (files.length) {
    const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
    const page = await browser.newPage();
    deepImage = {};
    for (const g of files) {
      const b64 = readFileSync(join(root, g.file)).toString('base64');
      const mime = g.file.endsWith('.webp') ? 'image/webp' : 'image/png';
      deepImage[g.file] = await page.evaluate(async ({ b64, mime }) => {
        const img = new Image(); img.src = `data:${mime};base64,${b64}`; await img.decode();
        const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
        const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(img, 0, 0);
        const d = x.getImageData(0, 0, c.width, c.height).data; let t = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i] < 250) t++;
        const corners = [0, (c.width - 1), c.width * (c.height - 1), c.width * c.height - 1].map((p) => d[p * 4 + 3]);
        return { transparentPixels: t > 0 && corners.some((a) => a < 250), opaque: t === 0 };
      }, { b64, mime }).catch(() => ({ transparentPixels: false, opaque: false }));
    }
    await browser.close();
  }
}

const r = runIntake({ root, spec, publicRelease: args.has('--public'), deepImage });
const errors = r.findings.filter((f) => f.level === 'error'), warnings = r.findings.filter((f) => f.level === 'warning');
const pct = (x: { have: number; total: number }) => `${x.have}/${x.total}`;
console.log(`Asset intake: ${r.checked} file(s) found under public/assets\n`);
console.log(`Ready (present with no errors):  P1 graphics ${pct(r.readiness.p1Graphics)}   P1 voice ${pct(r.readiness.p1Voice)}   P1 sfx ${pct(r.readiness.p1Sfx)}`);
console.log(`                                 all graphics ${pct(r.readiness.allGraphics)}   all voice ${pct(r.readiness.allVoice)}   all sfx ${pct(r.readiness.allSfx)}\n`);
for (const f of [...errors, ...warnings]) console.log(`${f.level === 'error' ? 'ERROR  ' : 'warning'} [${f.check}] ${f.file}\n        ${f.message}`);
const p1Missing = [...r.missing.graphics, ...r.missing.voice, ...r.missing.sfx].filter((m) => m.startsWith('P1'));
if (p1Missing.length) console.log(`\nMissing P1 (${p1Missing.length}): ${p1Missing.slice(0, 12).join(', ')}${p1Missing.length > 12 ? ', ...' : ''}`);
console.log(`\n${errors.length} error(s), ${warnings.length} warning(s). Missing assets are not errors: the game falls back to its built-in art and sound.`);
process.exit(errors.length || (args.has('--strict') && warnings.length) ? 1 : 0);
