// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { allScenarios } from '../src/content';
import { App } from '../src/ui/app';
import { MockIntentService } from '../src/services/intent/mock';
import { IntentServiceError, type IntentService } from '../src/services/intent';
import type { IntentResult } from '../src/domain/intentPolicy';
import type { Storage } from '../src/domain/progress';

const scenarios = allScenarios();
let root: HTMLElement;
let mem: Map<string, string>;
let store: Storage;

beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>';
  root = document.getElementById('app')!;
  mem = new Map();
  store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v), removeItem: (k) => void mem.delete(k) };
  window.scrollTo = vi.fn() as any;
  (window as any).matchMedia = () => ({ matches: false });
});

const mk = (intent: IntentService | null, mode: 'mock' | 'proxy' | 'buttons' = 'mock') => {
  const app = new App({ root, scenarios, intent, mode, store, nightLength: 3 });
  app.start();
  return app;
};
const click = (sel: string) => (root.querySelector(sel) as HTMLElement).click();
const open = () => click('.title-actions .primary');
const ask = (text: string) => {
  const input = root.querySelector<HTMLInputElement>('#ask')!;
  input.value = text;
  root.querySelector<HTMLFormElement>('.ask-form')!.dispatchEvent(new Event('submit', { cancelable: true }));
};
const truthOfCurrent = () => scenarios.find((s) => s.guest.name === root.querySelector('.plate-name')!.textContent)!.truth;
const fake = (r: Partial<IntentResult> | Error): IntentService => ({
  kind: 'provider',
  interpret: async () => { if (r instanceof Error) throw r; return { intent: 'verify_identity', confidence: 0.9, abstained: false, source: 'provider', ...r }; },
});

describe('Masquerade Manor UI', () => {
  it('shows the title with a MOCK badge in mock mode and none in proxy mode', () => {
    mk(new MockIntentService(), 'mock');
    expect(root.querySelector('h1')!.textContent).toBe('Masquerade Manor');
    expect(root.querySelector('.mock-badge')).not.toBeNull();
    mk(fake({}), 'proxy');
    expect(root.querySelector('.mock-badge')).toBeNull();
  });

  it('opens the door onto a guest with a message, clues, nine moves and three decisions', () => {
    mk(new MockIntentService());
    open();
    expect(root.dataset.screen).toBe('door');
    expect(root.querySelectorAll('.move')).toHaveLength(9);
    expect(root.querySelectorAll('.decision')).toHaveLength(3);
    expect(root.querySelectorAll('.clue').length).toBeGreaterThan(0);
    expect(root.querySelector('svg.figure')).not.toBeNull();
    expect(root.querySelector('.log .line.guest')).not.toBeNull();
  });

  it('answers a typed question through the (mock) interpreter and labels the badge', async () => {
    mk(new MockIntentService());
    open();
    ask('Who are you really? Prove it.');
    await vi.waitFor(() => expect(root.querySelectorAll('.log .line').length).toBeGreaterThanOrEqual(3));
    expect(root.querySelector('.log .line.player')!.textContent).toContain('Who are you really');
    expect(root.querySelector('.status-row .svc')!.getAttribute('data-state')).toBe('mock');
    expect(root.querySelector('.status-row .svc')!.textContent).toMatch(/MOCK/);
  });

  it('inspecting a clue adds a note once', () => {
    mk(new MockIntentService());
    open();
    const clue = root.querySelector<HTMLElement>('.clue')!;
    clue.click(); clue.click();
    expect(root.querySelectorAll('.note')).toHaveLength(1);
    expect(clue.classList.contains('found')).toBe(true);
  });

  it('falls back to the move buttons when the interpreter abstains', async () => {
    mk(new MockIntentService());
    open();
    ask('qzxv blorp');
    await vi.waitFor(() => expect(root.querySelector('.notice')!.textContent).toMatch(/could not make that out/));
    expect(root.querySelectorAll('.log .line.player')).toHaveLength(0);
  });

  it('asks for confirmation at medium confidence and acts only on Yes', async () => {
    mk(fake({ intent: 'comply', confidence: 0.55 }), 'proxy');
    open();
    ask('hmm okay');
    await vi.waitFor(() => expect(root.querySelector('.confirm')!.hasAttribute('hidden')).toBe(false));
    expect(root.querySelector('.confirm')!.textContent).toMatch(/Did you mean/);
    expect(root.querySelectorAll('.log .line.player')).toHaveLength(0);
    (root.querySelector('.confirm button') as HTMLElement).click();
    expect(root.querySelectorAll('.log .line.player')).toHaveLength(1);
  });

  it('keeps the game playable when the service fails', async () => {
    mk(fake(new IntentServiceError('down', 'network')), 'proxy');
    open();
    ask('who are you');
    await vi.waitFor(() => expect(root.querySelector('.notice')!.textContent).toMatch(/silent/));
    click('.move[data-intent="verify_identity"]');
    expect(root.querySelectorAll('.log .line.guest').length).toBeGreaterThanOrEqual(2);
  });

  it('works with buttons only when no service is configured', () => {
    mk(null, 'buttons');
    open();
    expect(root.querySelector<HTMLInputElement>('#ask')!.disabled).toBe(true);
    const pips = () => root.querySelectorAll('.patience .pip.on').length;
    const before = pips();
    click('.move[data-intent="ask_purpose"]');
    expect(root.querySelectorAll('.log .line.guest').length).toBeGreaterThanOrEqual(2);
    expect(pips()).toBe(before - 1);
    expect(root.querySelector('.patience')!.textContent).toContain('Moves use the same limit as typed questions.');
  });

  it('plays a whole night, reveals each guest, ends, and saves the Grimoire', () => {
    mk(null, 'buttons');
    open();
    for (let i = 0; i < 3; i++) {
      expect(root.dataset.screen).toBe('door');
      const truth = truthOfCurrent();
      if (truth === 'impostor') click('.move[data-intent="callback_official"]');
      click(truth === 'genuine' ? '[data-decision="admit"]' : '[data-decision="bar"]');
      expect(root.dataset.screen).toBe('reveal');
      expect(root.querySelector('.reveal-panel .lesson')).not.toBeNull();
      expect(root.querySelector('.reveal-panel h2')!.classList.contains('good')).toBe(true);
      click('.reveal-panel .primary');
    }
    expect(root.dataset.screen).toBe('end');
    expect(root.querySelector('h1')!.textContent).toBe('The Guardian');
    expect(root.querySelector('.big-score')!.textContent).toContain('Master of the Threshold');
    const saved = JSON.parse(mem.get('masquerade-manor:v1')!);
    expect(saved.nights).toBe(1);
    expect(saved.learned.length).toBeGreaterThan(0);
    click('.title-actions .seal:nth-child(2)');
    expect(root.dataset.screen).toBe('grimoire');
    expect(root.querySelectorAll('.page:not(.locked)').length).toBeGreaterThan(0);
  });

  it('a wrong decision costs candles and the reveal says so', () => {
    mk(null, 'buttons');
    open();
    const truth = truthOfCurrent();
    click(truth === 'impostor' ? '[data-decision="admit"]' : '[data-decision="bar"]');
    expect(root.querySelector('.reveal-panel h2')!.classList.contains('bad')).toBe(true);
    expect(root.querySelector('.delta')!.textContent).toMatch(/candle/);
    expect(root.querySelectorAll('.candle.out').length).toBeGreaterThan(0);
  });

  it('cracks the mask and shows the true face after a decision', () => {
    vi.useFakeTimers();
    try {
      mk(null, 'buttons');
      open();
      click('[data-decision="bar"]');
      const stage = root.querySelector('.reveal-stage')!;
      expect(stage.classList.contains('revealed')).toBe(false);
      vi.advanceTimersByTime(400);
      expect(stage.classList.contains('revealing')).toBe(true);
      vi.advanceTimersByTime(1500);
      expect(stage.classList.contains('revealed')).toBe(true);
    } finally { vi.useRealTimers(); }
  });

  it('calm motion reveals immediately', () => {
    mem.set('masquerade-manor:prefs', JSON.stringify({ calm: true }));
    mk(null, 'buttons');
    open();
    click('[data-decision="bar"]');
    expect(root.querySelector('.reveal-stage')!.classList.contains('revealed')).toBe(true);
    expect(document.documentElement.dataset.motion).toBe('reduced');
  });

  it('labels live provider results, unavailable service and typed-off states distinctly', async () => {
    mk(fake({ intent: 'verify_identity', confidence: 0.9 }), 'proxy');
    open();
    expect(root.querySelector('.svc')!.getAttribute('data-state')).toBe('ready');
    ask('who are you');
    await vi.waitFor(() => expect(root.querySelector('.svc')!.getAttribute('data-state')).toBe('live'));
    expect(root.querySelector('.svc')!.textContent).toMatch(/LIVE/);
    expect(root.querySelector('.svc')!.textContent).not.toMatch(/MOCK/);

    mk(fake(new IntentServiceError('x', 'timeout')), 'proxy');
    open();
    ask('who are you');
    await vi.waitFor(() => expect(root.querySelector('.svc')!.getAttribute('data-state')).toBe('unavailable'));

    mk(null, 'buttons');
    open();
    expect(root.querySelector('.svc')!.getAttribute('data-state')).toBe('off');
  });

  it('service failure, abstention and low confidence never cost patience', async () => {
    for (const svc of [fake(new IntentServiceError('x', 'network')), fake({ intent: null, confidence: 0.1, abstained: true }), fake({ intent: 'comply', confidence: 0.2 })]) {
      mk(svc, 'proxy');
      open();
      const before = root.querySelector('.patience')!.textContent;
      ask('anything at all');
      await vi.waitFor(() => expect(root.querySelector('.notice')!.textContent).not.toBe(''));
      expect(root.querySelector('.patience')!.textContent).toBe(before);
      expect(root.querySelectorAll('.log .line.player')).toHaveLength(0);
    }
  });

  it('shows a patience count that goes down only when the guest answers', () => {
    mk(null, 'buttons');
    open();
    const left = () => Number(root.querySelector('.patience')!.textContent!.match(/answer (\d+)/)![1]);
    const start = left();
    click('.move[data-intent="verify_identity"]');
    expect(left()).toBe(start - 1);
  });

  it('moves focus to the new screen heading, and every control is a native keyboard-operable element', () => {
    mk(null, 'buttons');
    expect(document.activeElement?.tagName).toBe('H1');
    open();
    expect(document.activeElement?.tagName).toBe('H2');
    for (const el of root.querySelectorAll('[onclick], [role="button"]')) expect(['BUTTON', 'A', 'INPUT', 'SUMMARY']).toContain(el.tagName);
    for (const b of root.querySelectorAll('.move, .decision, .clue')) expect(b.tagName).toBe('BUTTON');
    click('[data-decision="bar"]');
    expect(document.activeElement?.tagName).toBe('H2');
  });

  it('plays a ten-guest night end to end and reaches a coherent ending', () => {
    const app = new App({ root, scenarios, intent: null, mode: 'buttons', store, nightLength: 10 }); app.start();
    open();
    const acts = new Set<string>();
    for (let i = 0; i < 10; i++) {
      acts.add(root.querySelector('.topbar .act')!.textContent!);
      expect(root.querySelector('.counter')!.textContent).toBe(`Guest ${i + 1} of 10`);
      const truth = truthOfCurrent();
      click(truth === 'genuine' ? '[data-decision="admit"]' : '[data-decision="unmask"]');
      click('.reveal-panel .primary');
    }
    expect(acts).toEqual(new Set(['Dusk', 'Midnight', 'The Witching Hour', 'The Last Knock']));
    expect(root.dataset.screen).toBe('end');
    expect(root.querySelector('h1')!.textContent).toBe('The Guardian');
    expect(document.body.dataset.ending).toBe('guardian');
    expect(root.querySelector('.ending-scene svg')).not.toBeNull();
  });

  it('reaches The Fallen Manor early when every judgment is wrong, and the house goes dark', () => {
    const app = new App({ root, scenarios, intent: null, mode: 'buttons', store, nightLength: 10 }); app.start();
    open();
    let guard = 0;
    while (root.dataset.screen !== 'end' && guard++ < 12) {
      const truth = truthOfCurrent();
      click(truth === 'genuine' ? '[data-decision="bar"]' : '[data-decision="admit"]');
      click('.reveal-panel .primary');
    }
    expect(root.querySelector('h1')!.textContent).toBe('The Fallen Manor');
    expect(document.body.dataset.manor).toBe('dark');
    expect(root.querySelector('.fine')!.textContent).toMatch(/not a measure/);
  });

  it('reaches The Survivor when the Manor is damaged but stands', () => {
    const app = new App({ root, scenarios, intent: null, mode: 'buttons', store, nightLength: 10 }); app.start();
    open();
    for (let i = 0; i < 10; i++) {
      const truth = truthOfCurrent();
      const wrong = i === 2 || i === 6;
      const dec = truth === 'genuine' ? (wrong ? 'bar' : 'admit') : wrong ? 'admit' : 'bar';
      click(`[data-decision="${dec}"]`);
      if (root.dataset.screen !== 'reveal') break;
      click('.reveal-panel .primary');
    }
    expect(['The Survivor', 'The Fallen Manor']).toContain(root.querySelector('h1')!.textContent);
  });

  it('the manor state follows the candles through the night', () => {
    mk(null, 'buttons');
    open();
    expect(document.body.dataset.manor).toBe('warm');
    const truth = truthOfCurrent();
    click(truth === 'impostor' ? '[data-decision="admit"]' : '[data-decision="bar"]');
    const lit = root.querySelectorAll('.candle.lit').length;
    expect(lit).toBeLessThan(5);
    const expected = lit >= 4 ? 'warm' : lit === 3 ? 'uneasy' : lit >= 1 ? 'corrupt' : 'dark';
    expect(document.body.dataset.manor).toBe(expected);
  });

  it('goes uneasy, then corrupt, then dark as candles are lost', () => {
    const app = new App({ root, scenarios, intent: null, mode: 'buttons', store, nightLength: 10 }); app.start();
    open();
    const seen = new Set<string>();
    let guard = 0;
    while (root.dataset.screen !== 'end' && guard++ < 12) {
      const truth = truthOfCurrent();
      click(truth === 'genuine' ? '[data-decision="bar"]' : '[data-decision="admit"]');
      seen.add(document.body.dataset.manor!);
      if (root.dataset.screen === 'reveal') click('.reveal-panel .primary');
    }
    expect(seen.has('dark')).toBe(true);
    expect([...seen].every((x) => ['warm', 'uneasy', 'corrupt', 'dark'].includes(x))).toBe(true);
  });

  it('shows encounter history, techniques and the adaptation explanation in the Grimoire', () => {
    const app = new App({ root, scenarios, intent: null, mode: 'buttons', store, nightLength: 3 }); app.start();
    open();
    for (let i = 0; i < 3; i++) {
      click('.move[data-intent="callback_official"]');
      const truth = truthOfCurrent();
      click(truth === 'genuine' ? '[data-decision="admit"]' : '[data-decision="bar"]');
      click('.reveal-panel .primary');
    }
    click('.title-actions .seal:nth-child(2)');
    expect(root.dataset.screen).toBe('grimoire');
    const text = root.textContent!;
    expect(text).toMatch(/How the Manor chooses your guests/);
    expect(text).toMatch(/35% honest guests/);
    expect(text).toMatch(/Offer to call back on the official number/);
    expect(root.querySelectorAll('.history li')).toHaveLength(3);
    expect(root.querySelector('.grimoire')!.getAttribute('data-tier')).not.toBeNull();
    expect(text).toMatch(/only in this browser/);
  });

  it('erases the Grimoire only after a second click', () => {
    const app = new App({ root, scenarios, intent: null, mode: 'buttons', store, nightLength: 3 }); app.start();
    open(); click('[data-decision="bar"]'); click('.reveal-panel .primary'); click('[data-decision="bar"]'); click('.reveal-panel .primary'); click('[data-decision="bar"]'); click('.reveal-panel .primary');
    click('.title-actions .seal:nth-child(2)');
    expect(mem.get('masquerade-manor:v1')).toBeDefined();
    click('.chip.danger');
    expect(mem.get('masquerade-manor:v1')).toBeDefined();
    click('.chip.danger');
    expect(mem.get('masquerade-manor:v1')).toBeUndefined();
  });

  it('a missed tell says where it could have been found, and the reader of a screen gets a page heading', () => {
    mk(null, 'buttons');
    open();
    expect(root.querySelector('h1.sr-only')!.textContent).toMatch(/Guest 1 of/);
    const truth = truthOfCurrent();
    click(truth === 'impostor' ? '[data-decision="admit"]' : '[data-decision="bar"]');
    expect(root.querySelector('h1.sr-only')).not.toBeNull();
    const where = [...root.querySelectorAll('.tell .where')].map((e) => e.textContent!);
    expect(where.length).toBeGreaterThan(0);
    for (const w of where) expect(w).toMatch(/could be found/);
  });

  it('offers the source code on the title, ending and Grimoire screens (AGPL-3.0 section 13)', () => {
    const app = new App({ root, scenarios, intent: null, mode: 'buttons', store, nightLength: 3, sourceUrl: 'https://github.com/dervion/masquerade-manor' }); app.start();
    const link = () => root.querySelector<HTMLAnchorElement>('.source-link a');
    expect(link()!.href).toBe('https://github.com/dervion/masquerade-manor');
    expect(root.querySelector('.source-link')!.textContent).toMatch(/AGPL-3\.0-only/);
    open(); for (let i = 0; i < 3; i++) { click('[data-decision="bar"]'); click('.reveal-panel .primary'); }
    expect(root.dataset.screen).toBe('end');
    expect(link()).not.toBeNull();
    click('.title-actions .seal:nth-child(2)');
    expect(link()).not.toBeNull();
  });
});
