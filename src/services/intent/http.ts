// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import { MAX_TEXT_LENGTH, REQUEST_TIMEOUT_MS } from '../../domain/intents';
import type { Channel } from '../../domain/scenario';
import { parseIntentResponse } from './parse';
import { IntentServiceError, type IntentResult, type IntentService } from './types';

export interface HttpIntentOptions { endpoint?: string; timeoutMs?: number; fetchImpl?: typeof fetch }

/** Calls the application's own rate-limited proxy (never the provider directly, so no credentials in the browser). */
export class HttpIntentService implements IntentService {
  readonly kind = 'provider' as const;
  private endpoint: string;
  private timeoutMs: number;
  private fetchImpl: typeof fetch;

  constructor(opts: HttpIntentOptions = {}) {
    this.endpoint = opts.endpoint ?? '/api/intent';
    this.timeoutMs = opts.timeoutMs ?? REQUEST_TIMEOUT_MS;
    this.fetchImpl = opts.fetchImpl ?? ((...a) => fetch(...a));
  }

  async interpret(text: string, ctx: { channel: Channel }): Promise<IntentResult> {
    const body = JSON.stringify({ text: text.trim().slice(0, MAX_TEXT_LENGTH), locale: 'en', context: { channel: ctx.channel } });
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    let res: Response;
    try {
      res = await this.fetchImpl(this.endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body, signal: ctrl.signal });
    } catch (e) {
      throw new IntentServiceError('Intent service unreachable', ctrl.signal.aborted ? 'timeout' : 'network');
    } finally {
      clearTimeout(timer);
    }
    if (res.status === 429) throw new IntentServiceError('Rate limited', 'rate_limited');
    if (res.status === 503) throw new IntentServiceError('Not configured', 'not_configured');
    if (!res.ok) throw new IntentServiceError(`HTTP ${res.status}`, 'http');
    let json: unknown;
    try { json = await res.json(); } catch { throw new IntentServiceError('Malformed response', 'malformed'); }
    const parsed = parseIntentResponse(json);
    if (!parsed) throw new IntentServiceError('Malformed response', 'malformed');
    return { ...parsed, source: 'provider' };
  }
}
