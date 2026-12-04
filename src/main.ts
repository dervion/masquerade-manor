// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import './styles/manor.css';
import { Assets } from './assets/assets';
import { demoSeed, intentMode, sourceUrl } from './config';
import { allScenarios } from './content';
import { createIntentService, proxyReady } from './services/intent';
import { App } from './ui/app';

const root = document.getElementById('app');
if (!root) throw new Error('Missing #app');
const mode = intentMode();
let store: Storage | undefined;
try { store = window.localStorage; } catch { store = undefined; }

// Optional generated art and voice: a missing manifest or file never blocks the game.
const assets = new Assets();
const started = Promise.race([assets.load(), new Promise<void>((r) => setTimeout(r, 1500))]);
const typed = mode === 'proxy' ? proxyReady() : Promise.resolve(true);
void Promise.all([started, typed]).then(([, ready]) => new App({ root, scenarios: allScenarios(), intent: ready ? createIntentService(mode) : null, mode: ready ? mode : 'buttons', store, assets, sourceUrl: sourceUrl(), demoSeed: demoSeed() }).start());
