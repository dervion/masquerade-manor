// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
export const INTENT_IDS = [
  'verify_identity',
  'callback_official',
  'question_urgency',
  'ask_link_destination',
  'ask_purpose',
  'ask_payment_method',
  'refuse_and_report',
  'comply',
  'smalltalk_other',
] as const;

export type IntentId = (typeof INTENT_IDS)[number];

export const INTENT_INFO: Record<IntentId, { label: string; example: string }> = {
  verify_identity: { label: 'Demand proof of who they are', example: 'Who are you really? Prove it.' },
  callback_official: { label: 'Offer to call back on the official number', example: "I'll ring the company on its public number." },
  question_urgency: { label: 'Ask why it must be now', example: 'Why does this have to happen right now?' },
  ask_link_destination: { label: 'Ask where the link leads', example: 'Where does that link actually go?' },
  ask_purpose: { label: 'Ask what they want from you', example: 'What exactly do you want from me?' },
  ask_payment_method: { label: 'Ask about payment', example: 'Why do I need to pay like that?' },
  refuse_and_report: { label: 'Refuse and threaten to report', example: "I'm reporting you." },
  comply: { label: 'Go along with it', example: 'Fine, what do you need from me?' },
  smalltalk_other: { label: 'Make small talk', example: 'Lovely evening for it.' },
};

export function isIntentId(value: unknown): value is IntentId {
  return typeof value === 'string' && (INTENT_IDS as readonly string[]).includes(value);
}

/** Confidence policy (see docs/service/INTENT_RECOGNITION_REQUIREMENTS.md). */
export const INTENT_THRESHOLDS = { act: 0.7, confirm: 0.4 } as const;
export const MAX_TEXT_LENGTH = 200;
export const REQUEST_TIMEOUT_MS = 2500;
