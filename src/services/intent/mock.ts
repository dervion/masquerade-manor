// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import type { IntentId } from '../../domain/intents';
import type { IntentService, IntentResult } from './types';

/**
 * DEVELOPMENT MOCK. Keyword matching only. This is NOT an intelligence service and its
 * output must never be presented as a real service result. The UI shows a "MOCK" badge.
 */
const RULES: { intent: IntentId; strong: RegExp; weak?: RegExp }[] = [
  { intent: 'callback_official', strong: /\b(call|ring|phone|contact)\b.*\b(back|myself|official|bank|number|directly|public)\b|\bcall (the|my) (bank|company|office)\b|official number/i, weak: /\bcall\b/i },
  { intent: 'verify_identity', strong: /\bwho (are|is) you\b|\bprove\b|\bidentity\b|\bwho are you really\b|\bshow (me )?(your )?(badge|id|proof)\b|\bcredential/i, weak: /\bwho\b/i },
  { intent: 'ask_link_destination', strong: /\b(link|url|address|website|site)\b.*\b(go|lead|take|where)\b|\bwhere (does|will) (that|the|this) (link|url)\b|\bwhere.*link\b/i, weak: /\blink\b/i },
  { intent: 'ask_payment_method', strong: /\b(pay\w*|fees?|gift ?cards?|money|costs?|crypto|wire)\b/i },
  { intent: 'question_urgency', strong: /\bwhy.*(now|rush|hurry|urgent|quick|tonight|midnight|deadline)\b|\b(urgent|hurry|rush|deadline)\b/i, weak: /\bnow\b/i },
  { intent: 'refuse_and_report', strong: /\b(report|police|refuse|no way|go away|scam|fraud|leave)\b/i },
  { intent: 'comply', strong: /\b(fine|okay|ok|sure|alright|here (is|you go)|my (code|password)|go ahead)\b/i },
  { intent: 'ask_purpose', strong: /\bwhat (do|did) you want\b|\bwhat.*(want|need)\b|\bwhy are you (here|writing|messaging|contacting)\b|\bwhat is this about\b|\bpurpose\b/i },
  { intent: 'smalltalk_other', strong: /\b(hello|hi|hey|evening|weather|nice|lovely|good (evening|night)|how are you)\b/i },
];

export class MockIntentService implements IntentService {
  readonly kind = 'mock' as const;

  async interpret(text: string): Promise<IntentResult> {
    const t = text.trim();
    for (const r of RULES) {
      if (r.strong.test(t)) return { intent: r.intent, confidence: 0.85, abstained: false, source: 'mock' };
    }
    for (const r of RULES) {
      if (r.weak?.test(t)) return { intent: r.intent, confidence: 0.55, abstained: false, source: 'mock' };
    }
    return { intent: null, confidence: 0.1, abstained: true, source: 'mock' };
  }
}
