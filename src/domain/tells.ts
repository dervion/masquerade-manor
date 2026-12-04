// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
export type Theme = 'urgency' | 'authority' | 'reward' | 'familiarity' | 'spoof' | 'honest';
export type MaskTheme = Exclude<Theme, 'honest'>;

export interface TellInfo {
  id: string;
  name: string;
  theme: MaskTheme | 'general';
  rule: string;
}

export const TELLS = {
  urgent_deadline: { id: 'urgent_deadline', name: 'Manufactured deadline', theme: 'urgency', rule: 'Real problems rarely expire within hours. Pressure to act now is a sign to slow down.' },
  threat_of_loss: { id: 'threat_of_loss', name: 'Threat of loss', theme: 'urgency', rule: 'Threats of closed accounts or penalties are designed to make you skip checking.' },
  authority_claim: { id: 'authority_claim', name: 'Borrowed authority', theme: 'authority', rule: 'A title or uniform proves nothing. Verify through a channel you already trust.' },
  mismatched_sender: { id: 'mismatched_sender', name: 'Sender does not match', theme: 'spoof', rule: 'Read the sender address character by character. The display name is easy to fake.' },
  lookalike_domain: { id: 'lookalike_domain', name: 'Look-alike address', theme: 'spoof', rule: 'A familiar name inside a different address is a different address.' },
  hidden_link: { id: 'hidden_link', name: 'Link that hides its destination', theme: 'spoof', rule: 'Do not trust link text. Go to the service yourself by the address you already know.' },
  payment_giftcards: { id: 'payment_giftcards', name: 'Payment in gift cards', theme: 'reward', rule: 'No genuine organisation demands gift cards, crypto or wire transfers for fees or fines.' },
  secrecy_request: { id: 'secrecy_request', name: 'Request for secrecy', theme: 'authority', rule: 'Anyone who asks you not to tell family, staff or the bank is isolating you from help.' },
  too_good_to_be_true: { id: 'too_good_to_be_true', name: 'Too good to be true', theme: 'reward', rule: 'A prize you never entered for is not a prize.' },
  request_for_code: { id: 'request_for_code', name: 'Asks for a one-time code', theme: 'authority', rule: 'One-time codes and passwords are never requested by genuine staff.' },
  familiar_but_off: { id: 'familiar_but_off', name: 'Familiar voice, strange request', theme: 'familiarity', rule: 'If a friend asks for something unusual, confirm with them on a different channel.' },
  emotional_pressure: { id: 'emotional_pressure', name: 'Emotional pressure', theme: 'familiarity', rule: 'Panic, guilt and pity are levers. A genuine emergency survives a one-minute check.' },
  generic_greeting: { id: 'generic_greeting', name: 'Generic greeting', theme: 'spoof', rule: 'Organisations that hold your account usually address you by name.' },
  payment_unusual: { id: 'payment_unusual', name: 'Unusual way to pay', theme: 'authority', rule: 'Transfers to a personal account, crypto or a so-called safe account are how stolen money travels. Real organisations do not ask for them.' },
  request_for_credentials: { id: 'request_for_credentials', name: 'Asks for passwords or card details', theme: 'spoof', rule: 'Passwords, PINs and full card numbers are never needed to receive a prize, a refund or a job.' },
  unexpected_attachment: { id: 'unexpected_attachment', name: 'Unexpected attachment', theme: 'spoof', rule: 'An attachment you did not expect is a reason to ask the sender on a channel you already trust.' },
  remote_access: { id: 'remote_access', name: 'Wants control of your device', theme: 'authority', rule: 'Nobody who truly helps you needs you to install a tool for a stranger on an unsolicited call.' },
  new_contact_details: { id: 'new_contact_details', name: 'New number or new bank details', theme: 'familiarity', rule: 'A changed number or changed bank details is something to confirm with the person on the old, known channel.' },
  refuses_verification: { id: 'refuses_verification', name: 'Dodges verification', theme: 'general', rule: 'Real senders welcome checks. Dodging a callback or proof of identity is the strongest tell of all.' },
  false_alarm: { id: 'false_alarm', name: 'False alarm', theme: 'general', rule: 'Suspicion is a tool, not a verdict. Check first; honest guests exist and welcome checks.' },
} as const satisfies Record<string, TellInfo>;

export type TellId = keyof typeof TELLS;

export function isTellId(v: unknown): v is TellId {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(TELLS, v);
}

export const THEME_NAMES: Record<Theme, string> = {
  urgency: 'the Hurried Mask',
  authority: 'the Official Mask',
  reward: 'the Gilded Mask',
  familiarity: 'the Familiar Mask',
  spoof: 'the Mirror Mask',
  honest: 'the Honest Face',
};
