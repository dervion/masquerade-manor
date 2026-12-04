// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import { INTENT_THRESHOLDS, type IntentId } from './intents';

export interface IntentResult {
  intent: IntentId | null;
  confidence: number;
  abstained: boolean;
  source: 'mock' | 'provider';
}

export type Route =
  | { action: 'act'; intent: IntentId }
  | { action: 'confirm'; intent: IntentId }
  | { action: 'buttons' };

export function routeIntent(r: IntentResult): Route {
  if (r.abstained || r.intent === null || !Number.isFinite(r.confidence)) return { action: 'buttons' };
  if (r.confidence >= INTENT_THRESHOLDS.act) return { action: 'act', intent: r.intent };
  if (r.confidence >= INTENT_THRESHOLDS.confirm) return { action: 'confirm', intent: r.intent };
  return { action: 'buttons' };
}
