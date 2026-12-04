// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import { INTENT_IDS, INTENT_INFO } from './intents';
import type { Scenario } from './scenario';

const clip = (s: string, n = 48) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };

/** Where a clue could have been found: the message, a question, or both. Used to make a wrong judgment teach something. */
export function whereToFind(sc: Scenario, clueId: string): string {
  const segs = [sc.message.from, ...(sc.message.subject ? [sc.message.subject] : []), ...sc.message.body].filter((s) => s.clue === clueId);
  const asks = INTENT_IDS.filter((i) => sc.responses[i].reveals === clueId).map((i) => `"${INTENT_INFO[i].label}"`);
  const parts: string[] = [];
  if (segs.length) parts.push(`in the missive: "${clip(segs[0].t)}"`);
  if (asks.length) parts.push(`by choosing ${asks.slice(0, 2).join(' or ')}`);
  return parts.length ? `It could be found ${parts.join(', or ')}.` : '';
}
