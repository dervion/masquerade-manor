// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
// Freezes the evaluation fixtures by recording their SHA-256. Refuses to overwrite an existing freeze.
// Run once: node scripts/freeze-fixtures.mjs     Verify any time: npm test (tests/fixtures.test.ts)
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'tests', 'fixtures');
const file = join(dir, 'intent-fixtures.v1.json');
const out = join(dir, 'intent-fixtures.v1.sha256');
if (existsSync(out)) { console.error('Already frozen. Create intent-fixtures.v2.json for a new set; v1 must never change.'); process.exit(1); }
const hash = createHash('sha256').update(readFileSync(file)).digest('hex');
writeFileSync(out, `${hash}  intent-fixtures.v1.json\n`);
console.log(`frozen intent-fixtures.v1.json sha256=${hash}`);
