// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { allScenarios } from '../src/content';
import { App } from '../src/ui/app';
import { Assets, parseManifest } from '../src/assets/assets';
import { Sound } from '../src/ui/audio';
import type { Storage } from '../src/domain/progress';

const scenarios = allScenarios();
let root: HTMLElement; let mem: Map<string, string>; let store: Storage; let spoken: string[]; let played: string[];

class FakeSound extends Sound {
  calls: string[] = [];
  override setSfx(on: boolean) { this.calls.push(`sfx:${on}`); this.sfxOn = on; }
  override setMusic(on: boolean) { this.calls.push(`music:${on}`); this.musicOn = on; }
  override setTension(t: number) { this.calls.push(`tension:${t.toFixed(2)}`); }
  override knock() { this.calls.push('knock'); }
  override crack() { this.calls.push('crack'); }
}

beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>';
  root = document.getElementById('app')!;
  mem = new Map(); store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v), removeItem: (k) => void mem.delete(k) };
  window.scrollTo = vi.fn() as any; (window as any).matchMedia = () => ({ matches: false });
  spoken = []; played = [];
  (globalThis as any).SpeechSynthesisUtterance = class { onend?: () => void; constructor(public text: string) {} };
  (globalThis as any).speechSynthesis = { cancel: vi.fn(), speak: (u: any) => { spoken.push(u.text); u.onend?.(); } };
  (globalThis as any).Audio = class { preload = ''; private h: Record<string, () => void> = {}; constructor(public src: string) {} addEventListener(e: string, f: () => void) { this.h[e] = f; } play() { played.push(this.src); setTimeout(() => this.h.ended?.(), 0); return Promise.resolve(); } pause() {} };
});

const mk = (sound: FakeSound, assets?: Assets) => { const a = new App({ root, scenarios, intent: null, mode: 'buttons', store, sound, assets, nightLength: 3 }); a.start(); return a; };
const chip = (label: string) => [...root.querySelectorAll<HTMLButtonElement>('.chip')].find((b) => b.textContent === label)!;
const open = () => (root.querySelector('.title-actions .primary') as HTMLElement).click();

describe('audio controls', () => {
  it('sound, music and narration are off by default and independent', () => {
    const s = new FakeSound(); mk(s);
    for (const l of ['Sound', 'Music', 'Narration']) expect(chip(l).getAttribute('aria-pressed')).toBe('false');
    chip('Sound').click();
    expect(s.calls).toContain('sfx:true');
    expect(s.calls.some((c) => c.startsWith('music:'))).toBe(false);
    chip('Music').click();
    expect(s.calls).toContain('music:true');
    expect(chip('Sound').getAttribute('aria-pressed')).toBe('true');
    chip('Sound').click();
    expect(s.calls).toContain('sfx:false');
    expect(chip('Music').getAttribute('aria-pressed')).toBe('true');
  });

  it('remembers sound and narration choices between visits', () => {
    const s = new FakeSound(); mk(s);
    chip('Narration').click(); chip('Sound').click();
    const s2 = new FakeSound(); mk(s2);
    expect(chip('Narration').getAttribute('aria-pressed')).toBe('true');
    expect(chip('Sound').getAttribute('aria-pressed')).toBe('true');
    expect(s2.sfxOn).toBe(true);
  });

  it('raises the musical tension as the night goes on', () => {
    const s = new FakeSound(); mk(s); open();
    (root.querySelector('[data-decision="bar"]') as HTMLElement).click();
    (root.querySelector('.reveal-panel .primary') as HTMLElement).click();
    const t = s.calls.filter((c) => c.startsWith('tension:')).map((c) => Number(c.split(':')[1]));
    expect(Math.max(...t)).toBeGreaterThan(0);
  });
});

describe('recorded sound effects and ambience', () => {
  class Clip extends EventTarget {
    static instances: Clip[] = [];
    loop = false;
    volume = 1;
    play = vi.fn().mockResolvedValue(undefined);
    pause = vi.fn();
    constructor(readonly src: string) { super(); Clip.instances.push(this); }
  }

  beforeEach(() => {
    Clip.instances = [];
    globalThis.Audio = Clip as unknown as typeof Audio;
  });

  it('uses manifest effects only with Sound on and stops active clips on mute', () => {
    const assets = new Assets();
    assets.use(parseManifest({ version: 1, sfx: { knock_door: '/assets/sfx/knock_door.mp3' } }));
    const app = new App({ root, scenarios, intent: null, mode: 'buttons', store, assets, nightLength: 3 });
    app.start();
    chip('Sound').click();
    open();
    expect(Clip.instances.map((clip) => clip.src)).toEqual(['/assets/sfx/knock_door.mp3']);
    chip('Sound').click();
    expect(Clip.instances[0].pause).toHaveBeenCalledOnce();
  });

  it('falls back once for a failed effect and uses the synth when no file exists', async () => {
    const s = new Sound((id) => id === 'clue_found' ? '/assets/sfx/clue_found.mp3' : undefined);
    const tone = vi.spyOn(s as unknown as { tone: () => void }, 'tone').mockImplementation(() => {});
    s.clue();
    expect(Clip.instances).toHaveLength(0);
    s.setSfx(true);
    s.clue();
    const [clue] = Clip.instances;
    expect(tone).not.toHaveBeenCalled();
    clue.dispatchEvent(new Event('error'));
    clue.dispatchEvent(new Event('error'));
    await Promise.resolve();
    expect(tone).toHaveBeenCalledTimes(2);
    s.good();
    expect(tone).toHaveBeenCalledTimes(5);
  });

  it('keeps the tension heartbeat with Music on and Sound off', () => {
    vi.useFakeTimers();
    try {
      const s = new Sound(() => undefined);
      const tone = vi.spyOn(s as unknown as { tone: () => void }, 'tone').mockImplementation(() => {});
      vi.spyOn(s as unknown as { startMusic: () => void }, 'startMusic').mockImplementation(() => {});
      s.setMusic(true);
      s.setTension(0.9, 'ambient_corrupt');
      vi.advanceTimersByTime(1000);
      expect(s.sfxOn).toBe(false);
      expect(tone).toHaveBeenCalled();
      s.setMusic(false);
      tone.mockClear();
      vi.advanceTimersByTime(3000);
      expect(tone).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });

  it('loops warm ambience with Music alone and keeps the hall, detuned, as the manor darkens', () => {
    const s = new Sound((id) => id === 'ambient_warm' ? '/assets/sfx/ambient_warm.mp3' : undefined);
    const drone = vi.spyOn(s as unknown as { startMusic: () => void }, 'startMusic').mockImplementation(() => {});
    s.setTension(0, 'ambient_warm');
    s.setMusic(true);
    const [warm] = Clip.instances as unknown as (Clip & { playbackRate: number; preservesPitch: boolean })[];
    expect(warm.loop).toBe(true);
    expect(warm.play).toHaveBeenCalledOnce();
    expect(warm.playbackRate).toBe(1);
    s.setTension(0.3, 'ambient_uneasy');
    s.setTension(0.6, 'ambient_corrupt');
    s.setTension(0.9, 'ambient_dark');
    // Same clip, never restarted: slower, lower and quieter instead of switching to the drone.
    expect(Clip.instances).toHaveLength(1);
    expect(warm.play).toHaveBeenCalledOnce();
    expect(warm.pause).not.toHaveBeenCalled();
    expect(warm.playbackRate).toBe(0.68);
    expect(warm.preservesPitch).toBe(false);
    expect(warm.volume).toBeLessThan(0.16);
    expect(drone).not.toHaveBeenCalled();
    s.setTension(0, 'ambient_warm');
    expect(warm.playbackRate).toBe(1);
    s.setMusic(false);
    expect(warm.pause).toHaveBeenCalledOnce();
    expect(s.sfxOn).toBe(false);
  });

  it('prefers a state\'s own recording and uses the synthesized drone only when there is none', () => {
    const own = new Sound((id) => ({ ambient_warm: '/w.mp3', ambient_dark: '/d.mp3' } as Record<string, string>)[id]);
    own.setTension(1, 'ambient_dark'); own.setMusic(true);
    expect(Clip.instances.at(-1)!.src).toBe('/d.mp3');
    const none = new Sound(() => undefined);
    const drone = vi.spyOn(none as unknown as { startMusic: () => void }, 'startMusic').mockImplementation(() => {});
    none.setTension(0.3, 'ambient_uneasy'); none.setMusic(true);
    expect(drone).toHaveBeenCalledOnce();
  });
});

describe('narration', () => {
  it('never speaks when narration is off, but the text is always on screen', () => {
    mk(new FakeSound()); open();
    expect(spoken).toEqual([]);
    expect(root.querySelector('.log .line.guest')!.textContent!.length).toBeGreaterThan(20);
  });

  it('speaks the act intro then the arrival with the browser voice when on, and stops when turned off', () => {
    vi.useFakeTimers();
    try {
    mk(new FakeSound()); chip('Narration').click(); open();
    expect(spoken[0]).toMatch(/^Dusk\./);
    vi.advanceTimersByTime(2200); // the guest speaks once the figure has stepped into view
    expect(spoken[1]).toBe(root.querySelectorAll('.log .line.guest')[0].textContent!.replace(root.querySelector('.log .line.guest .who')!.textContent!, ''));
    const n = spoken.length;
    chip('Narration').click();
    (root.querySelector('.move[data-intent="ask_purpose"]') as HTMLElement).click();
    expect(spoken.length).toBe(n);
    } finally { vi.useRealTimers(); }
  });

  it('holds the guest\'s first line until the figure is mostly visible, and not at all in Calm motion', () => {
    vi.useFakeTimers();
    try {
      const sc = scenarios.find((s) => s.id === 'urgency-warden-veyra')!;
      const run = (calm: boolean) => {
        played = []; document.body.innerHTML = '<div id="app"></div>'; root = document.getElementById('app')!;
        const assets = new Assets();
        assets.use(parseManifest({ version: 1, voice: { 'narrator.act.dusk': '/assets/voice/narrator/act.dusk.mp3', [`${sc.id}.arrival`]: `/assets/voice/${sc.id}/arrival.mp3` } }));
        const app = new App({ root, scenarios: [sc], intent: null, mode: 'buttons', store: { getItem: () => null, setItem: () => {}, removeItem: () => {} }, sound: new FakeSound(), assets, nightLength: 1 }); app.start();
        if (calm) chip('Calm motion').click();
        chip('Narration').click(); open();
      };
      const arrival = `/assets/voice/${sc.id}/arrival.mp3`;
      run(false);
      vi.advanceTimersByTime(50);
      expect(played).toEqual(['/assets/voice/narrator/act.dusk.mp3']); // the act narration is not held
      vi.advanceTimersByTime(2000); // 2.05 s: the figure is still fading in
      expect(played).not.toContain(arrival);
      vi.advanceTimersByTime(300); // 2.35 s: past 1.4 s + 0.8 s
      expect(played.at(-1)).toBe(arrival);
      run(true);
      vi.advanceTimersByTime(50);
      expect(played).toEqual(['/assets/voice/narrator/act.dusk.mp3', arrival]); // Calm motion: the figure is already there
    } finally { vi.useRealTimers(); }
  });

  it('plays supplied voice files when present, in order, and falls back to the browser voice for missing lines', async () => {
    const sc = scenarios.find((s) => s.id === 'urgency-warden-veyra')!;
    const assets = new Assets();
    assets.use(parseManifest({ version: 1, voice: { 'narrator.act.dusk': '/assets/voice/narrator/act.dusk.mp3', [`${sc.id}.arrival`]: `/assets/voice/${sc.id}/arrival.mp3` } }));
    const app = new App({ root, scenarios: [sc], intent: null, mode: 'buttons', store, sound: new FakeSound(), assets, nightLength: 1 }); app.start();
    chip('Narration').click(); open();
    await new Promise((r) => setTimeout(r, 10));
    expect(played).toEqual(['/assets/voice/narrator/act.dusk.mp3']); // the guest waits for the figure
    await new Promise((r) => setTimeout(r, 2300));
    expect(played).toEqual(['/assets/voice/narrator/act.dusk.mp3', `/assets/voice/${sc.id}/arrival.mp3`]);
    (root.querySelector('.move[data-intent="verify_identity"]') as HTMLElement).click();
    expect(spoken.at(-1)).toBe(sc.responses.verify_identity.lines[0]);
  });

  it('does not speak a cancelled voice clip through the browser voice, and falls back at most once', async () => {
    const sc = scenarios.find((s) => s.id === 'urgency-warden-veyra')!;
    const rejects: ((e: Error) => void)[] = []; const errors: (() => void)[] = [];
    (globalThis as any).Audio = class { preload = ''; constructor(public src: string) {} addEventListener(e: string, f: () => void) { if (e === 'error') errors.push(f); } play() { return new Promise<void>((_, j) => rejects.push(j)); } pause() {} };
    const assets = new Assets();
    assets.use(parseManifest({ version: 1, voice: { [`${sc.id}.arrival`]: `/assets/voice/${sc.id}/arrival.mp3`, [`${sc.id}.verify_identity-1`]: `/assets/voice/${sc.id}/verify_identity-1.mp3` } }));
    const app = new App({ root, scenarios: [sc], intent: null, mode: 'buttons', store, sound: new FakeSound(), assets, nightLength: 1 }); app.start();
    chip('Narration').click(); open();
    await new Promise((r) => setTimeout(r, 2300)); // the arrival line starts once the figure is in view
    const before = spoken.length;
    const arrivalReject = rejects.at(-1)!;
    (root.querySelector('.move[data-intent="verify_identity"]') as HTMLElement).click();
    arrivalReject(new Error('AbortError')); // the superseded arrival clip's play() rejects after pause
    await Promise.resolve(); await Promise.resolve();
    expect(spoken.length).toBe(before);
    errors.at(-1)!(); rejects.at(-1)!(new Error('NotSupportedError'));
    await Promise.resolve(); await Promise.resolve();
    expect(spoken.slice(before)).toEqual([sc.responses.verify_identity.lines[0]]);
  });
});
