// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import type { IntentMode } from '../../config';
import { HttpIntentService } from './http';
import { MockIntentService } from './mock';
import type { IntentService } from './types';

export * from './types';

/** Returns null in 'buttons' mode: typed interpretation is disabled and move buttons are the only input. */
export function createIntentService(mode: IntentMode): IntentService | null {
  if (mode === 'mock') return new MockIntentService();
  if (mode === 'proxy') return new HttpIntentService();
  return null;
}

/**
 * Proxy mode only: asks this game's own server whether an interpreter is configured before typed questions are
 * offered. With no provider, or no proxy at all (a static host), the game starts with the moves only, so it never
 * shows "Interpreter ready" for a service that cannot answer. Contacts no provider.
 */
export async function proxyReady(fetchImpl: typeof fetch = fetch, timeoutMs = 1500): Promise<boolean> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl('/readyz', { signal: ctrl.signal, headers: { accept: 'application/json' } });
    if (!res.ok) return false;
    const body = (await res.json()) as { upstreamConfigured?: unknown; provider?: { modelAvailable?: unknown } };
    return body?.upstreamConfigured === true && body.provider?.modelAvailable !== false;
  } catch {
    return false;
  } finally {
    clearTimeout(t);
  }
}
