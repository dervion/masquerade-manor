// SPDX-License-Identifier: AGPL-3.0-only
// Vercel build (vercel.json "buildCommand"). Writes Vercel's Build Output API v3 to .vercel/output/:
//   static/                      the built game (dist/)
//   functions/api/index.func/    one Node function for /api/intent, /readyz and /healthz (bundled with esbuild)
//   config.json                  routes and security headers
// Refuses to build unless it runs on the clean public release (the AGPL publication candidate, not the private
// development repository), with the asset gate passing, the production interpreter mode, and no restricted file.
//   Local check of the private repository only: MM_VERCEL_LOCAL_VERIFY=1 node scripts/vercel-build.mjs (never on Vercel)
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = process.cwd();
const env = process.env;
const fail = (m) => { console.error(`vercel-build: ${m}`); process.exit(1); };
const run = (cmd, args, extra = {}) => { const r = spawnSync(cmd, args, { stdio: 'inherit', env: { ...env, ...extra } }); if (r.status !== 0) fail(`${cmd} ${args.join(' ')} failed`); };

// 1. The production interpreter mode: never the development mock, never a steerable demo seed in production.
if (env.VITE_INTENT_MODE && env.VITE_INTENT_MODE !== 'proxy') fail(`VITE_INTENT_MODE=${env.VITE_INTENT_MODE}: production must use the default proxy mode (moves only when no key)`);
if (env.VITE_DEMO_SEED === '1' && env.VERCEL) fail('VITE_DEMO_SEED=1 is for local demo builds, not for any Vercel deployment (previews are public too)');

// 2. Only the clean release candidate.
const pj = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
// The candidate is built from an allowlist (scripts/build-publication-candidate.mjs), so private folders never reach it.
// Its PUBLICATION_CANDIDATE.json marker is written only by that builder.
const candidate = existsSync(join(root, 'PUBLICATION_CANDIDATE.json')) && pj.license === 'AGPL-3.0-only' && !existsSync(join(root, 'local-data'));
const localVerify = env.MM_VERCEL_LOCAL_VERIFY === '1';
if (localVerify && env.VERCEL) fail('MM_VERCEL_LOCAL_VERIFY is for local checks only and is refused on Vercel');
if (!candidate && !localVerify) fail('not the public release candidate (PUBLICATION_CANDIDATE.json, licence AGPL-3.0-only, no local-data/). Deploy from dervion/masquerade-manor, created from npm run publication:candidate.');

// 3. The asset publication gate (approvals and redistribution), as in the candidate builder.
if (candidate) run('npm', ['run', '-s', 'assets:check', '--', '--public']);
else console.warn('vercel-build: LOCAL VERIFY of the private repository: the public asset gate is skipped. Never deploy this output.');

// 4. Build the game and refuse any restricted file in it.
run('npm', ['run', 'build'], { VITE_INTENT_MODE: '' });
run(process.execPath, ['scripts/check-static.mjs', 'dist']);

// 5. Build Output API v3.
const out = join(root, '.vercel', 'output');
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'functions', 'api', 'index.func'), { recursive: true });
cpSync(join(root, 'dist'), join(out, 'static'), { recursive: true });
const fn = join(out, 'functions', 'api', 'index.func');
await build({ entryPoints: ['server/vercelEntry.ts'], bundle: true, platform: 'node', target: 'node22', format: 'esm', outfile: join(fn, 'index.mjs'), logLevel: 'warning', banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" } });
writeFileSync(join(fn, '.vc-config.json'), JSON.stringify({ runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, maxDuration: 10 }, null, 2) + '\n');

const tmp = join(out, '..', 'headers.mjs');
await build({ entryPoints: ['server/securityHeaders.ts'], bundle: true, platform: 'node', format: 'esm', outfile: tmp, logLevel: 'warning' });
const { SECURITY_HEADERS } = await import(pathToFileURL(tmp).href); rmSync(tmp);
const config = {
  version: 3,
  routes: [
    { src: '^/assets/index-[^/]+\\.(js|css)$', headers: { 'cache-control': 'public, max-age=31536000, immutable' }, continue: true },
    { src: '^/(.*)$', headers: SECURITY_HEADERS, continue: true },
    { src: '^/api/intent$', dest: '/api/index?route=intent' },
    { src: '^/readyz$', dest: '/api/index?route=readyz' },
    { src: '^/healthz$', dest: '/api/index?route=healthz' },
    { handle: 'filesystem' },
  ],
};
writeFileSync(join(out, 'config.json'), JSON.stringify(config, null, 2) + '\n');
console.log(`vercel-build: wrote .vercel/output (static ${candidate ? 'from the release candidate' : 'LOCAL VERIFY ONLY'}, function api/index, ${config.routes.length} routes)`);
