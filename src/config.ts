// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
export type IntentMode = 'mock' | 'proxy' | 'buttons';

/** Mode comes from VITE_INTENT_MODE. Default: mock in development, proxy in production builds. */
export function intentMode(): IntentMode {
  const v = import.meta.env.VITE_INTENT_MODE as string | undefined;
  if (v === 'mock' || v === 'proxy' || v === 'buttons') return v;
  return import.meta.env.DEV ? 'mock' : 'proxy';
}

/** Public source repository, shown in the app as required by AGPL-3.0 section 13. Override with VITE_SOURCE_URL. */
export const DEFAULT_SOURCE_URL = 'https://github.com/dervion/masquerade-manor';
export function sourceUrl(): string {
  const v = import.meta.env.VITE_SOURCE_URL as string | undefined;
  return v && /^https:\/\//.test(v) ? v : DEFAULT_SOURCE_URL;
}

/**
 * Reproducible first night for recording the demo video: `?seed=<n>` picks the same guests as `npm run demo:memory -- --seed <n>`.
 * Read only in development or a separate demo build (VITE_DEMO_SEED=1). Ignored by the normal production build,
 * so the deployed game cannot be steered. It changes which night is drawn, never how the game plays.
 */
export function demoSeed(search: string = typeof location !== 'undefined' ? location.search : ''): number | undefined {
  const allowed = import.meta.env.DEV || import.meta.env.VITE_DEMO_SEED === '1';
  if (!allowed) return undefined;
  const v = new URLSearchParams(search).get('seed');
  return v !== null && /^\d{1,10}$/.test(v) ? Number(v) >>> 0 : undefined;
}

