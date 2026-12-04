// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
// Spec: .kiro/specs/competition-excellence (R1 to R5).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { allScenarios } from '../src/content';
import { Night } from '../src/domain/night';
import type { Scenario } from '../src/domain/scenario';
import { emptyProgress, recordGuest, type Progress, type Storage } from '../src/domain/progress';
import { HAUNTINGS, haunting, memoryReveal, tellStatus } from '../src/domain/memory';
import { App } from '../src/ui/app';

const all = allScenarios();
const byId = (id: string): Scenario => all.find((s) => s.id === id)!;
const KEY = 'masquerade-manor:v1';

let root: HTMLElement; let mem: Map<string, string>; let store: Storage;
beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>';
  root = document.getElementById('app')!;
  mem = new Map(); store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v), removeItem: (k) => void mem.delete(k) };
  window.scrollTo = vi.fn() as any; (window as any).matchMedia = () => ({ matches: false });
});
afterEach(() => vi.restoreAllMocks());

const click = (sel: string) => (root.querySelector(sel) as HTMLElement).click();
const app = (length = 10) => { const a = new App({ root, scenarios: all, intent: null, mode: 'buttons', store, nightLength: length }); a.start(); return a; };
const nightOf = (a: App) => (a as unknown as { night: Night }).night;
/** The right call, made with evidence where the scenario offers it in the missive. */
const judgeCorrectly = (n: Night) => {
  const sc = n.current.scenario;
  if (sc.truth === 'genuine') { click('[data-decision="admit"]'); return; }
  const clue = sc.clues.find((c) => c.tell && root.querySelector(`[data-clue="${c.id}"]`));
  if (clue) click(`[data-clue="${clue.id}"]`);
  click(clue ? '[data-decision="unmask"]' : '[data-decision="bar"]');
};

describe('R1: the Manor never gives the verdict away before the decision', () => {
  it('shows no guest-specific memory on any door, for a player with a long history of mistakes', () => {
    const p: Progress = { ...emptyProgress(), nights: 2, tellStats: { false_alarm: { seen: 3, missed: 3 } } };
    for (const s of all) for (const t of s.tells) p.tellStats[t] = { seen: 2, missed: 2 };
    mem.set(KEY, JSON.stringify(p));
    vi.spyOn(Date, 'now').mockReturnValue(424242); vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const a = app(); click('.title-actions .primary');
    const n = nightOf(a);
    const reminders: string[] = [];
    for (let i = 0; i < n.total; i++) {
      expect(n.current.memory, 'the history shaped this night').toBeDefined();
      const r = root.querySelector('.talk .remember');
      if (i === 0) reminders.push(r?.textContent ?? '');
      else expect(r, `door ${i + 1} must not show the Manor's memory`).toBeNull();
      if (i > 0) expect(root.querySelector('.talk')!.textContent!).not.toMatch(/honest guest|sends one to test|slipped past you/i);
      judgeCorrectly(n);
      click('.reveal-panel .primary');
      if (n.over && i < n.total - 1) break;
    }
    // The single reminder on the first door is about the player's record, not about that guest.
    expect(reminders[0]).toMatch(/The Manor remembers/);
  });
});

describe('R2: the Manor answers tonight', () => {
  it('links a later guest who carries the admitted tell, by another channel when possible, and explains it after the decision', () => {
    for (let seed = 1; seed < 400; seed++) {
      const n = new Night({ scenarios: all, length: 10, seed });
      const first = n.guests.findIndex((g) => g.truth === 'impostor');
      if (first !== 0) continue;
      const from = n.current.scenario;
      n.decide('admit');
      expect(n.echoes).toHaveLength(1);
      const e = n.echoes[0];
      expect(e.slot).toBeGreaterThan(0);
      expect(from.tells).toContain(e.tell);
      expect(n.guests[e.slot].tells).toContain(e.tell);
      while (n.index < e.slot) { n.next(); if (n.index < e.slot) n.decide(n.current.scenario.truth === 'genuine' ? 'admit' : 'bar'); }
      expect(n.current.memory).toMatchObject({ source: 'tonight', tell: e.tell, fromName: from.guest.name });
      return;
    }
    throw new Error('no seed opened with an impostor');
  });

  it('swaps in an unused carrier only when no later guest carries the tell, and keeps the honest count and length', () => {
    let checked = 0;
    for (let seed = 1; seed < 3000 && checked < 5; seed++) {
      const n = new Night({ scenarios: all, length: 6, seed });
      const sc = n.current.scenario;
      if (sc.truth !== 'impostor') continue;
      const later = n.guests.slice(1);
      if (sc.tells.some((t) => later.some((g) => g.tells.includes(t)))) continue;
      const honest = n.guests.filter((g) => g.truth === 'genuine').length;
      const before = n.guests.map((g) => g.id);
      n.decide('admit');
      if (n.echoes.length === 0) continue; // no unused carrier for any of its tells
      const e = n.echoes[0];
      expect(e.swapped).toBe(true);
      expect(n.guests).toHaveLength(6);
      expect(n.guests.filter((g) => g.truth === 'genuine').length).toBe(honest);
      expect(before[e.slot]).not.toBe(n.guests[e.slot].id);
      expect(before.filter((_, i) => i !== e.slot)).toEqual(n.guests.map((g) => g.id).filter((_, i) => i !== e.slot));
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('answers a false alarm by linking a later honest guest without swapping anyone', () => {
    for (let seed = 1; seed < 400; seed++) {
      const n = new Night({ scenarios: all, length: 10, seed });
      if (n.current.scenario.truth !== 'genuine') continue;
      const ids = n.guests.map((g) => g.id);
      n.decide('bar');
      expect(n.echoes[0]).toMatchObject({ tell: 'false_alarm', swapped: false });
      expect(n.guests[n.echoes[0].slot].truth).toBe('genuine');
      expect(n.guests.map((g) => g.id)).toEqual(ids);
      return;
    }
  });

  it('makes no change when the player judges correctly', () => {
    const n = new Night({ scenarios: all, length: 10, seed: 7 });
    const ids = n.guests.map((g) => g.id);
    do n.decide(n.current.scenario.truth === 'genuine' ? 'admit' : 'bar'); while (n.next());
    expect(n.echoes).toEqual([]);
    expect(n.guests.map((g) => g.id)).toEqual(ids);
  });

  it('shows the link on the reveal in the real UI, naming the earlier guest', () => {
    vi.spyOn(Date, 'now').mockReturnValue(9001); vi.spyOn(Math, 'random').mockReturnValue(0.25);
    const a = app(); click('.title-actions .primary');
    const n = nightOf(a);
    let admitted: string | null = null;
    for (let i = 0; i < n.total; i++) {
      const sc = n.current.scenario;
      const linked = n.current.memory?.source === 'tonight';
      if (!admitted && sc.truth === 'impostor') { click('[data-decision="admit"]'); admitted = sc.guest.name; }
      else judgeCorrectly(n);
      if (linked) {
        const box = root.querySelector('.memory-reveal')!;
        expect(box.textContent).toContain(`Earlier tonight ${admitted}`);
        expect(box.textContent).toMatch(/This time you found it|did not find that clue/);
        return;
      }
      click('.reveal-panel .primary');
    }
    throw new Error('the Manor never answered the admitted impostor');
  });
});

describe('R2/R4: reveal wording', () => {
  const raven = byId('authority-agent-raven');
  it('names both channels and the result', () => {
    const n = new Night({ scenarios: [raven], length: 1, seed: 1 });
    const o = n.decide('admit');
    const text = memoryReveal({ source: 'tonight', tell: 'urgent_deadline', fromName: 'Warden Veyra', fromChannel: 'email', channel: 'call' }, raven, o, []);
    expect(text).toBe('Earlier tonight Warden Veyra slipped "manufactured deadline" past you by raven post. Agent Raven wore the same trick, by phantom voice this time. It slipped past you again.');
    expect(memoryReveal({ source: 'tonight', tell: 'urgent_deadline', fromName: 'Warden Veyra', fromChannel: 'email', channel: 'call', sent: true }, raven, o, ['urgent_deadline']))
      .toMatch(/The Manor sent Agent Raven in answer, wearing the same trick, by phantom voice this time\. It slipped past you again\./);
  });
});

describe('R3: personal haunting', () => {
  const enc = (scenarioId: string, correct = false) => ({ night: 1, scenarioId, name: byId(scenarioId).guest.name, truth: byId(scenarioId).truth,
    decision: 'admit' as const, correct, foundClues: [], missedClues: [] });
  it('needs two separate wrong decisions against one mask family, and uses the authored line', () => {
    // Inspector Morrow carries several Official-mask tells, but one meeting is one meeting.
    expect(haunting({ encounters: [enc('authority-inspector-morrow')] }, all)).toBeNull();
    expect(haunting({ encounters: [enc('authority-inspector-morrow'), enc('authority-magister-lumen', true)] }, all)).toBeNull();
    const h = haunting({ encounters: [enc('authority-inspector-morrow'), enc('refund-doctor')] }, all);
    expect(h).toMatchObject({ family: 'authority', misses: 2, line: HAUNTINGS.authority });
    expect(haunting({ encounters: [enc('honest-mrs-gable'), enc('honest-clerk-marrow')] }, all)!.line).toMatch(/honest guests/);
  });

  it('is shown on the title screen for a returning player, and nowhere on the door', () => {
    mem.set(KEY, JSON.stringify({ ...emptyProgress(), nights: 1, encounters: [enc('authority-inspector-morrow'), enc('refund-doctor')] }));
    app();
    expect(root.querySelector('.remember.haunting')!.textContent).toBe(HAUNTINGS.authority);
    click('.title-actions .primary');
    expect(root.querySelector('.talk .haunting')).toBeNull();
  });
});

describe('R4: explainable progression', () => {
  it('distinguishes recognition from too little evidence, and old saves load', () => {
    expect(tellStatus(undefined)).toBe('unmet');
    expect(tellStatus({ seen: 3, missed: 0 })).toBe('unproven'); // old save, no evidence recorded
    expect(tellStatus({ seen: 1, missed: 0, found: 1, last: 'found' })).toBe('unproven');
    expect(tellStatus({ seen: 3, missed: 0, found: 2, last: 'found' })).toBe('recognised');
    expect(tellStatus({ seen: 3, missed: 1, found: 2, last: 'missed' })).toBe('practice');
  });

  it('records found and last per tell from real decisions', () => {
    const sc = byId('urgency-warden-veyra');
    let p = emptyProgress();
    for (const d of ['unmask', 'unmask', 'admit'] as const) {
      const n = new Night({ scenarios: [sc], length: 1, seed: 1 });
      if (d === 'unmask') n.inspect('c_code');
      p = recordGuest(p, sc, n.decide(d), n.current);
    }
    expect(p.tellStats.request_for_code).toEqual({ seen: 3, missed: 1, found: 2, last: 'missed' });
  });

  it('shows statuses, channels and return likelihood on Grimoire pages, and the memory in the history', () => {
    const p: Progress = { ...emptyProgress(), nights: 1, learned: ['urgent_deadline', 'request_for_code'],
      tellStats: { urgent_deadline: { seen: 2, missed: 1, found: 1, last: 'missed' }, request_for_code: { seen: 2, missed: 0, found: 2, last: 'found' } },
      encounters: [{ night: 1, scenarioId: 'urgency-warden-veyra', name: 'Warden Veyra', truth: 'impostor', decision: 'admit', correct: false, foundClues: [], missedClues: [] },
        { night: 1, scenarioId: 'authority-agent-raven', name: 'Agent Raven', truth: 'impostor', decision: 'unmask', correct: true, foundClues: [], missedClues: [], memory: 'Earlier tonight Warden Veyra slipped it past you.' }] };
    mem.set(KEY, JSON.stringify(p));
    app();
    [...root.querySelectorAll<HTMLElement>('.title-actions .seal')].find((b) => /Grimoire/.test(b.textContent!))!.click();
    const page = root.querySelector('.page[data-status="practice"]')!;
    expect(page.textContent).toMatch(/Needs practice/);
    expect(page.querySelector('.channels')!.textContent).toBe('Worn by guests arriving by raven post, phantom voice.');
    expect(page.textContent).toMatch(/about 2\.3x as likely to knock/);
    expect(root.querySelector('.page[data-status="recognised"]')!.textContent).toMatch(/Recognised/);
    expect(root.textContent).not.toMatch(/\d+% (mastery|skill)/i);
    (root.querySelectorAll('.g-section')[3] as HTMLDetailsElement).open = true;
    expect(root.querySelector('.history .sent-by')!.textContent).toMatch(/The Manor remembered: Earlier tonight Warden Veyra/);
  });
});

describe('R5: the first minute', () => {
  it('keeps the verdict next to the portrait and guides only the first-ever guest', () => {
    app(); click('.title-actions .primary');
    const col = root.querySelector('.stage-col')!;
    expect(col.querySelector('.stage')).not.toBeNull();
    expect(col.querySelector('.verdict [data-decision="unmask"]')).not.toBeNull();
    const steps = () => [...root.querySelectorAll('.guide li')].map((li) => li.classList.contains('done'));
    expect(steps()).toEqual([false, false, false]);
    click('.clue');
    expect(steps()).toEqual([true, false, false]);
    click('.move[data-intent="ask_purpose"]');
    expect(steps()).toEqual([true, true, false]);
    click('[data-decision="bar"]'); click('.reveal-panel .primary');
    expect(root.querySelector('.guide')).toBeNull();
  });
});

describe('reliability: impatient clicks', () => {
  it('a double-click on "Next guest" advances one guest and never ends the night early', () => {
    app(); click('.title-actions .primary');
    click('[data-decision="bar"]');
    const next = root.querySelector('.reveal-panel .primary') as HTMLElement;
    next.click(); next.click(); next.click();
    expect(root.querySelector('.end-screen')).toBeNull();
    expect(root.querySelector('.counter')!.textContent).toBe('Guest 2 of 10');
  });

  it('repeated decision presses decide once', () => {
    const a = app(); click('.title-actions .primary');
    const seal = root.querySelector('[data-decision="bar"]') as HTMLElement;
    seal.click(); seal.click();
    expect(nightOf(a).history).toHaveLength(1);
  });
});


describe('demo seed (recording the video)', () => {
  it('reproduces the night printed by npm run demo:memory, for the first night only', async () => {
    const { demoSeed } = await import('../src/config');
    expect(demoSeed('?seed=1')).toBe(1);
    expect(demoSeed('?seed=abc')).toBeUndefined();
    expect(demoSeed('')).toBeUndefined();
    const a = new App({ root, scenarios: all, intent: null, mode: 'buttons', store, nightLength: 10, demoSeed: 1 }); a.start();
    click('.title-actions .primary');
    expect(nightOf(a).guests.map((g) => g.id)).toEqual(new Night({ scenarios: all, length: 10, seed: 1 }).guests.map((g) => g.id));
    expect(nightOf(a).current.scenario.guest.name).toBe('Sexton Graves');
  });
});
