// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
// Refuses a static build (or any folder) that contains a restricted asset, matched by SHA-256 (not by name, so
// renaming does not get a file through). Restricted list: deploy/restricted-assets.json.
// Usage: node scripts/check-static.mjs [dir ...]   (default: dist). Exit 1 if any restricted file is found.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
// RESTRICTED_LIST: another list with the same shape (used by the tests).
const list = JSON.parse(readFileSync(process.env.RESTRICTED_LIST || join(root, 'deploy', 'restricted-assets.json'), 'utf8'));
// files: the ElevenLabs effects themselves; derived: private renders that contain them (composite soundtrack, ending films)
const banned = new Map([...list.files, ...(list.derived?.files ?? [])].map((f) => [f.sha256, f.file]));
const dirs = process.argv.slice(2).length ? process.argv.slice(2) : ['dist'];
const hits = [];
let checked = 0;
for (const d of dirs) {
  if (!existsSync(d)) { console.error(`check-static: ${d} does not exist`); process.exit(1); }
  (function walk(p) {
    for (const f of readdirSync(p)) {
      const q = join(p, f);
      if (statSync(q).isDirectory()) { if (f !== 'node_modules' && f !== '.git') walk(q); continue; }
      checked++;
      const h = createHash('sha256').update(readFileSync(q)).digest('hex');
      if (banned.has(h)) hits.push(`${relative(process.cwd(), q)} (restricted: ${banned.get(h)})`);
    }
  })(d);
}
if (hits.length) {
  console.error(`check-static: ${hits.length} restricted file(s) found. ${list.reason}${list.derived ? ' ' + list.derived.reason : ''}\n  ${hits.join('\n  ')}`);
  process.exit(1);
}
console.log(`check-static: ${checked} file(s) in ${dirs.join(', ')}, none restricted (${banned.size} hashes checked).`);
