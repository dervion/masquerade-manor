// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-only
// The original soundtrack player in src/ui/audio.ts, against a fake Web Audio context (no real audio in jsdom).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { SOUNDTRACK, Sound } from '../src/ui/audio';
import type { MusicSource } from '../src/assets/assets';

class Param { value = 0; events: [string, number, number][] = []; setValueAtTime(v: number, t: number) { this.value = v; this.events.push(['set', v, t]); } linearRampToValueAtTime(v: number, t: number) { this.value = v; this.events.push(['ramp', v, t]); } exponentialRampToValueAtTime(v: number, t: number) { this.events.push(['exp', v, t]); } cancelScheduledValues() {} }
class Node0 { connected: unknown[] = []; disconnected = false; connect(n: unknown) { this.connected.push(n); return n; } disconnect() { this.disconnected = true; } }
class FakeSource extends Node0 { buffer: { duration: number } | null = null; loop = false; loopStart = 0; loopEnd = 0; started?: [number, number]; stopAt?: number; onended: (() => void) | null = null; constructor(readonly context: FakeCtx) { super(); } start(t: number, off: number) { this.started = [t, off]; } stop(t: number) { this.stopAt = t; } }
class FakeOsc extends Node0 { type = 'sine'; frequency = new Param(); start = vi.fn(); stop = vi.fn(); }
class FakeCtx {
  static last: FakeCtx;
  currentTime = 10; state = 'running'; destination = new Node0(); sources: FakeSource[] = []; oscs: FakeOsc[] = []; gains: { gain: Param }[] = [];
  decodes: string[] = []; failDecode = new Set<string>(); decodedDuration = 50;
  constructor() { FakeCtx.last = this; }
  resume() { return Promise.resolve(); }
  createGain() { const g = Object.assign(new Node0(), { gain: new Param() }); this.gains.push(g); return g; }
  createBufferSource() { const s = new FakeSource(this); this.sources.push(s); return s; }
  createOscillator() { const o = new FakeOsc(); this.oscs.push(o); return o; }
  createBiquadFilter() { return Object.assign(new Node0(), { type: '', frequency: new Param() }); }
  createBuffer(_c: number, n: number) { return { getChannelData: () => new Float32Array(n) }; }
  decodeAudioData(data: ArrayBuffer) { const tag = new TextDecoder().decode(new Uint8Array(data)); this.decodes.push(tag); return this.failDecode.has(tag) ? Promise.reject(new Error('unsupported')) : Promise.resolve({ duration: this.decodedDuration }); }
}

const sources = (id: string): MusicSource[] => [{ url: `/assets/music/${id}.ogg`, type: 'audio/ogg; codecs=opus' }, { url: `/assets/music/${id}.mp3`, type: 'audio/mpeg' }];
let fetched: string[]; let missing: Set<string>;
const flush = async () => { for (let i = 0; i < 60; i++) await Promise.resolve(); };
const live = (c: FakeCtx) => c.sources.filter((s) => s.started && s.stopAt === undefined);
const mk = () => { const s = new Sound(() => undefined, sources); vi.spyOn(s as unknown as { canPlay: () => boolean }, 'canPlay').mockReturnValue(true); return s; };

beforeEach(() => {
  fetched = []; missing = new Set();
  (globalThis as any).AudioContext = FakeCtx;
  (globalThis as any).fetch = vi.fn(async (url: string) => { fetched.push(url); return missing.has(url) ? { ok: false, status: 404 } : { ok: true, arrayBuffer: async () => new TextEncoder().encode(url).buffer }; });
});
afterEach(() => { delete (globalThis as any).AudioContext; vi.useRealTimers(); });

describe('original soundtrack', () => {
  it('plays the state loop with its verified loop points and fades in over 3 s, Opus first', async () => {
    const s = mk(); s.setTension(0, 'ambient_warm'); s.setMusic(true); await flush();
    const c = FakeCtx.last; const [src] = c.sources;
    expect(fetched[0]).toBe('/assets/music/manor_warm.ogg');
    expect(src.loop).toBe(true);
    expect([src.loopStart, src.loopEnd]).toEqual([SOUNDTRACK.loopStart, SOUNDTRACK.loopEnd]);
    expect(src.started).toEqual([10, SOUNDTRACK.loopStart]); // starts inside the loop, never in the padding
    const gain = src.connected[0] as { gain: Param; connected: unknown[] };
    expect(gain.gain.events).toEqual([['set', 0, 10], ['ramp', SOUNDTRACK.level, 13]]);
    expect(gain.connected[0]).toBe(c.destination);
    expect(c.oscs).toHaveLength(0); // no synthesized drone under the soundtrack
  });

  it('crossfades between Manor states, never restarts the same loop and keeps at most two loops alive', async () => {
    const s = mk(); s.setTension(0, 'ambient_warm'); s.setMusic(true); await flush();
    const c = FakeCtx.last;
    s.setTension(0.1, 'ambient_warm'); s.setTension(0.2, 'ambient_warm'); await flush();
    expect(c.sources).toHaveLength(1);
    for (const [i, st] of ['uneasy', 'corrupt', 'dark', 'corrupt', 'warm'].entries()) {
      c.currentTime = 20 + i * 10;
      s.setTension(0.5, `ambient_${st}`); await flush();
      const prior = c.sources.at(-2)!; const now = c.sources.at(-1)!;
      expect((now.buffer as unknown) && now.started?.[1]).toBe(SOUNDTRACK.loopStart);
      expect(prior.stopAt).toBeCloseTo(c.currentTime + SOUNDTRACK.crossfade + 0.05);
      expect(live(c)).toHaveLength(1);
      prior.onended?.(); expect(prior.disconnected).toBe(true);
    }
    expect(c.sources).toHaveLength(6);
  });

  it('a quick change of state supersedes a load in flight, so only the latest state plays', async () => {
    const s = mk(); s.setTension(0, 'ambient_warm'); s.setMusic(true);
    s.setTension(0.5, 'ambient_uneasy'); s.setTension(0.6, 'ambient_corrupt'); await flush();
    const c = FakeCtx.last;
    expect(c.sources.filter((x) => x.started)).toHaveLength(1);
    expect(fetched.some((u) => u.includes('manor_corrupt'))).toBe(true);
  });

  it('Music off stops the loop within a short fade and cancels a pending load; Music on starts again', async () => {
    const s = mk(); s.setTension(0, 'ambient_warm'); s.setMusic(true); await flush();
    const c = FakeCtx.last; const [first] = c.sources;
    s.setMusic(false);
    expect(first.stopAt).toBeCloseTo(c.currentTime + SOUNDTRACK.stopFade + 0.05);
    s.setMusic(true); s.setMusic(false); await flush();
    expect(live(c)).toHaveLength(0);
    s.setMusic(true); await flush();
    expect(live(c)).toHaveLength(1);
  });

  it('falls back from an unsupported Opus file to MP3, and to the hall or drone when neither plays', async () => {
    missing.add('/assets/music/manor_uneasy.ogg'); missing.add('/assets/music/manor_uneasy.mp3');
    const s = mk(); s.setTension(0, 'ambient_warm'); s.setMusic(true);
    const c = FakeCtx.last; c.failDecode.add('/assets/music/manor_warm.ogg'); await flush();
    expect(c.decodes).toEqual(['/assets/music/manor_warm.ogg', '/assets/music/manor_warm.mp3']);
    expect(c.sources).toHaveLength(1);
    const drone = vi.spyOn(s as unknown as { startMusic: () => void }, 'startMusic').mockImplementation(() => {});
    s.setTension(0.5, 'ambient_uneasy'); await flush();
    expect(drone).toHaveBeenCalledOnce(); // public build without a hall file: the drone
    expect(live(c)).toHaveLength(0);
  });

  it('rejects a file too short for its loop points instead of looping the padding', async () => {
    const s = mk(); s.setTension(0, 'ambient_warm'); s.setMusic(true);
    FakeCtx.last.decodedDuration = 30;
    const drone = vi.spyOn(s as unknown as { startMusic: () => void }, 'startMusic').mockImplementation(() => {});
    await flush();
    expect(FakeCtx.last.sources).toHaveLength(0);
    expect(drone).toHaveBeenCalledOnce();
  });

  it('keeps at most two decoded loops and prefetches only the next state', async () => {
    const s = mk(); s.setTension(0, 'ambient_warm'); s.setMusic(true); await flush();
    expect(fetched).toEqual(['/assets/music/manor_warm.ogg', '/assets/music/manor_uneasy.ogg']);
    for (const st of ['uneasy', 'corrupt', 'dark']) { s.setTension(0.5, `ambient_${st}`); await flush(); }
    expect((s as unknown as { decoded: Map<string, unknown> }).decoded.size).toBeLessThanOrEqual(SOUNDTRACK.keepDecoded);
    expect(new Set(fetched).size).toBe(4); // each state's file once
  });

  it('every soundtrack file in the manifest has the loop points the player uses', () => {
    const spec = JSON.parse(readFileSync('docs/assets/asset-spec.json', 'utf8')) as { music: { file: string; loopStart: number; loopEnd: number; durationSeconds: number }[] };
    expect(spec.music).toHaveLength(8);
    for (const m of spec.music) expect([m.loopStart, m.loopEnd, m.durationSeconds]).toEqual([SOUNDTRACK.loopStart, SOUNDTRACK.loopEnd, 50]);
  });
});

describe('heartbeat (belongs to Music)', () => {
  const heartOscs = (c: FakeCtx) => c.oscs.filter((o) => o.frequency.events.some(([k, v]) => k === 'set' && (v === 62 || v === 58)));
  it('sounds with Music on and Sound off when the fallback plays (the pre-existing bug)', () => {
    vi.useFakeTimers();
    const s = new Sound(() => undefined); // no soundtrack files: fallback drone
    s.setMusic(true); s.setTension(0.9, 'ambient_corrupt');
    vi.advanceTimersByTime(2000);
    expect(s.sfxOn).toBe(false);
    expect(heartOscs(FakeCtx.last).length).toBeGreaterThan(0);
  });

  it('never sounds with Music off, even with Sound on', () => {
    vi.useFakeTimers();
    const s = new Sound(() => undefined); s.setSfx(true); s.setTension(0.9, 'ambient_corrupt');
    vi.advanceTimersByTime(3000);
    expect(heartOscs(FakeCtx.last)).toHaveLength(0);
  });

  it('is not doubled: the procedural heartbeat stays silent while a soundtrack loop plays or loads', async () => {
    vi.useFakeTimers();
    const s = mk(); s.setSfx(true); s.setMusic(true); s.setTension(0.9, 'ambient_dark');
    await flush(); vi.advanceTimersByTime(3000);
    const c = FakeCtx.last;
    expect(live(c)).toHaveLength(1);
    expect(heartOscs(c)).toHaveLength(0);
  });

  it('every Music and Sound combination: soundtrack iff Music, effects iff Sound, heartbeat never doubled', async () => {
    for (const music of [false, true]) for (const sound of [false, true]) {
      vi.useFakeTimers();
      const s = mk(); s.setSfx(sound); s.setMusic(music); s.setTension(0.9, 'ambient_dark'); await flush();
      s.good(); vi.advanceTimersByTime(3000);
      const c = FakeCtx.last as FakeCtx | undefined; const fresh = c && (s as unknown as { ctx?: unknown }).ctx === c;
      const loops = fresh ? live(c!).length : 0;
      const effectOscs = fresh ? c!.oscs.filter((o) => o.frequency.events.some(([k, v]) => k === 'set' && [523, 659, 784].includes(v))).length : 0;
      const beats = fresh ? heartOscs(c!).length : 0;
      expect({ music, sound, loops, effects: effectOscs > 0, beats }).toEqual({ music, sound, loops: music ? 1 : 0, effects: sound, beats: 0 });
      s.setMusic(false); s.setSfx(false); vi.useRealTimers();
    }
  });
});
