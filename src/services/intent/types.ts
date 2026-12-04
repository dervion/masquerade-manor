// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import type { Channel } from '../../domain/scenario';
import type { IntentResult } from '../../domain/intentPolicy';

export type { IntentResult };

export interface IntentService {
  /** 'mock' results must always be labeled as such in the UI. */
  readonly kind: 'mock' | 'provider';
  interpret(text: string, ctx: { channel: Channel }): Promise<IntentResult>;
}

export class IntentServiceError extends Error {
  constructor(message: string, readonly reason: 'timeout' | 'network' | 'http' | 'malformed' | 'rate_limited' | 'not_configured') {
    super(message);
    this.name = 'IntentServiceError';
  }
}
