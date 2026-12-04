// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createIntentHandler, type ProxyConfig } from './intentProxy';

const MAX_BODY = 2048;

/** Connects the framework-free handler to Node's http (used by the Vite plugin and any standalone server). */
export function nodeIntentMiddleware(cfg: ProxyConfig) {
  const handle = createIntentHandler(cfg);
  return async (req: IncomingMessage, res: ServerResponse) => {
    const send = (status: number, body: unknown) => {
      res.statusCode = status;
      res.setHeader('content-type', 'application/json');
      res.setHeader('cache-control', 'no-store');
      res.end(JSON.stringify(body));
    };
    let size = 0;
    const chunks: Buffer[] = [];
    try {
      for await (const chunk of req) {
        size += (chunk as Buffer).length;
        if (size > MAX_BODY) return send(413, { error: 'bad_request' });
        chunks.push(chunk as Buffer);
      }
    } catch { return send(400, { error: 'bad_request' }); }
    let body: unknown = null;
    try { body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null; } catch { return send(400, { error: 'bad_request' }); }
    const clientId = req.socket.remoteAddress ?? 'unknown';
    const out = await handle({ method: req.method ?? 'GET', clientId, body });
    send(out.status, out.body);
  };
}
