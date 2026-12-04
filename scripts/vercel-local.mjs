// SPDX-License-Identifier: AGPL-3.0-only
// Runs the built .vercel/output locally (not Vercel itself): applies config.json routes and headers, serves static/
// and calls the bundled function. The function reads its environment from this process, as on Vercel.
//   node scripts/vercel-build.mjs   (or MM_VERCEL_LOCAL_VERIFY=1 ... in the private repository)
//   PORT=5185 [GEMINI_API_KEY=... UPSTASH_REDIS_REST_URL=... UPSTASH_REDIS_REST_TOKEN=... CLIENT_ID_SALT=...] node scripts/vercel-local.mjs
import { createServer } from 'node:http';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const out = resolve('.vercel/output');
const config = JSON.parse(readFileSync(join(out, 'config.json'), 'utf8'));
const vc = JSON.parse(readFileSync(join(out, 'functions/api/index.func/.vc-config.json'), 'utf8'));
const fn = (await import(pathToFileURL(join(out, 'functions/api/index.func', vc.handler)).href)).default;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.mp4': 'video/mp4', '.txt': 'text/plain' };

createServer(async (req, res) => {
  const u = new URL(req.url, 'http://local');
  let path = u.pathname, query = u.search;
  for (const r of config.routes) {
    if (r.handle === 'filesystem') {
      let p = normalize(join(out, 'static', decodeURIComponent(path)));
      if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
      if (!p.startsWith(join(out, 'static')) || !existsSync(p)) { res.statusCode = 404; return res.end('not found'); }
      res.setHeader('content-type', TYPES[extname(p)] ?? 'application/octet-stream');
      return createReadStream(p).pipe(res);
    }
    const m = new RegExp(r.src).exec(path);
    if (!m) continue;
    for (const [k, v] of Object.entries(r.headers ?? {})) res.setHeader(k, v);
    if (r.dest) {
      const d = new URL(r.dest, 'http://local');
      if (d.pathname === '/api/index') {
        req.url = d.pathname + (d.search || query);
        // Vercel sets x-real-ip to the client's address. Here a test may name a client with x-forwarded-for.
        req.headers['x-real-ip'] = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '127.0.0.1').split(',')[0].trim();
        return fn(req, res);
      }
      path = d.pathname; query = d.search;
    }
    if (!r.continue && !r.dest) break;
  }
}).listen(Number(process.env.PORT ?? 5185), () => console.log(`vercel-local on ${process.env.PORT ?? 5185}`));
