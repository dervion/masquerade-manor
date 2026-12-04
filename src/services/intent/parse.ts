// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import { isIntentId, type IntentId } from '../../domain/intents';

export interface ParsedIntent { intent: IntentId | null; confidence: number; abstained: boolean }

/** Strictly validates a provider response (see docs/service/INTENT_RECOGNITION_REQUIREMENTS.md). Returns null if malformed. */
export function parseIntentResponse(json: unknown): ParsedIntent | null {
  if (typeof json !== 'object' || json === null) return null;
  const o = json as Record<string, unknown>;
  const conf = o.confidence;
  if (typeof conf !== 'number' || !Number.isFinite(conf) || conf < 0 || conf > 1) return null;
  const abstained = o.abstained === true;
  if (o.intent === null || o.intent === undefined) {
    if (!abstained) return null;
    return { intent: null, confidence: conf, abstained: true };
  }
  if (!isIntentId(o.intent)) return null;
  return { intent: o.intent, confidence: conf, abstained };
}
