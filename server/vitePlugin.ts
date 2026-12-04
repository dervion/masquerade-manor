// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import type { Plugin } from 'vite';
import { loadEnv } from 'vite';
import { nodeIntentMiddleware } from './nodeAdapter';
import { upstreamFromEnv } from './upstream';

/** Mounts /api/intent in `vite dev` and `vite preview`. Credentials are read from the environment, never bundled. */
export function intentProxyPlugin(): Plugin {
  let mw: ReturnType<typeof nodeIntentMiddleware> | undefined;
  const mount = (server: { middlewares: { use: (path: string, fn: any) => void } }, mode: string) => {
    const env = loadEnv(mode, process.cwd(), '');
    const max = Number(env.INTENT_RATE_LIMIT_MAX);
    const windowMs = Number(env.INTENT_RATE_LIMIT_WINDOW_MS);
    const choice = upstreamFromEnv(env);
    if (choice.problem) console.warn(`[intent proxy] ${choice.problem}`);
    mw = nodeIntentMiddleware({
      upstream: choice.upstream,
      tokenBudget: choice.tokenBudget,
      rateLimit: { max: Number.isFinite(max) && max > 0 ? max : 30, windowMs: Number.isFinite(windowMs) && windowMs > 0 ? windowMs : 60_000 },
    });
    server.middlewares.use('/api/intent', (req: any, res: any) => mw!(req, res));
  };
  let mode = 'development';
  return {
    name: 'masquerade-intent-proxy',
    configResolved(c) { mode = c.mode; },
    configureServer(server) { mount(server, mode); },
    configurePreviewServer(server) { mount(server, mode); },
  };
}
