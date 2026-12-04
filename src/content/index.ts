// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import { loadScenarios, type Scenario } from '../domain/scenario';

const modules = import.meta.glob('./scenarios/*.json', { eager: true, import: 'default' }) as Record<string, unknown>;

/** All authored scenarios, validated at load. Throws with a readable message if any is invalid. */
export function allScenarios(): Scenario[] {
  return loadScenarios(Object.keys(modules).sort().map((k) => modules[k]));
}
