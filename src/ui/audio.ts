// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import type { MusicSource } from '../assets/assets';

/**
 * Optional recorded effects, the original soundtrack, and synthesized Web Audio fallbacks.
 * Sound effects and music are independent and both off by default. Narration is handled separately.
 *
 * Music: the soundtrack loop for the Manor state (manor_<state>), which carries its own heartbeat from Uneasy on.
 * If no soundtrack file plays, the fallback is the hall recording (detuned per state), then the synthesized drone,
 * and the procedural tension heartbeat accompanies the fallback. The heartbeat always belongs to Music.
 * Sound: one-shot effects (recorded, else synthesized). Neither setting starts or stops the other.
 */

/**
 * Soundtrack files come from `node scripts/render-soundtrack.mjs --release`: 50 s each, a 48 s loop between 1 s and
 * 49 s, with 1 s of wrap-around padding each side so codec priming and resampler edges never reach the loop.
 * `level` keeps narration about 22 LU above the music (verification/soundtrack-report.json, feasibility doc).
 */
export const SOUNDTRACK = { loopStart: 1, loopEnd: 49, crossfade: 3, stopFade: 0.25, level: 0.18, keepDecoded: 2 } as const;
const NEXT_STATE: Record<string, string> = { manor_warm: 'manor_uneasy', manor_uneasy: 'manor_corrupt', manor_corrupt: 'manor_dark' };
interface Track { id: string; src: AudioBufferSourceNode; gain: GainNode }

/** Playback rate and volume for manor states that reuse the warm hall recording. */
const DETUNED: Record<string, { rate: number; volume: number }> = {
  ambient_uneasy: { rate: 0.92, volume: 0.15 },
  ambient_corrupt: { rate: 0.8, volume: 0.14 },
  ambient_dark: { rate: 0.68, volume: 0.1 },
};
function shade(clip: HTMLAudioElement, v: { rate: number; volume: number }): void {
  clip.volume = v.volume;
  // Lower the pitch with the speed, like a slowed tape, rather than time-stretching.
  (clip as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = false;
  clip.playbackRate = v.rate;
}

export class Sound {
  sfxOn = false;
  musicOn = false;
  private ctx?: AudioContext;
  private master?: GainNode;
  private music?: { stop(): void; setTension(t: number): void };
  private beat?: number;
  private tension = 0;
  private effects = new Set<HTMLAudioElement>();
  private ambienceId?: string;
  private ambience?: { clip: HTMLAudioElement; url: string };
  private failedAmbience = new Set<string>();
  private track?: Track;
  private pendingTrack?: string;
  private trackToken = 0;
  private failedTracks = new Set<string>();
  /** Decoded loops, least recently used first; at most SOUNDTRACK.keepDecoded (about 19 MB each at 48 kHz). */
  private decoded = new Map<string, AudioBuffer>();
  /** Fetched but not yet decoded files (the current load and the prefetched next state). */
  private bytes = new Map<string, Promise<ArrayBuffer>>();
  private playable = new Map<string, boolean>();

  constructor(
    private readonly sfxUrl: (id: string) => string | undefined = () => undefined,
    private readonly musicSources: (id: string) => MusicSource[] = () => [],
  ) {}

  private ensure(): AudioContext | undefined {
    if (!this.sfxOn && !this.musicOn) return undefined;
    const AC = (globalThis as any).AudioContext ?? (globalThis as any).webkitAudioContext;
    if (!AC) return undefined;
    if (!this.ctx) { this.ctx = new AC(); this.master = this.ctx!.createGain(); this.master!.gain.value = 0.5; this.master!.connect(this.ctx!.destination); }
    if (this.ctx!.state === 'suspended') void this.ctx!.resume().catch(() => {});
    return this.ctx;
  }

  setSfx(on: boolean): void {
    this.sfxOn = on;
    if (on) this.ensure();
    else {
      for (const clip of this.effects) clip.pause();
      this.effects.clear();
    }
  }

  setMusic(on: boolean): void {
    this.musicOn = on;
    if (on) this.updateMusic();
    else { this.stopTrack(); this.stopAmbience(); this.stopMusic(); }
    this.scheduleBeat();
  }

  /** 0 (calm) to 1 (the last knock). Deepens the drone and speeds a faint heartbeat. */
  setTension(t: number, ambienceId = this.ambienceId): void {
    this.tension = Math.max(0, Math.min(1, t));
    this.ambienceId = ambienceId;
    if (this.musicOn) this.updateMusic();
    this.scheduleBeat();
  }

  private effect(id: string, fallback?: () => void): void {
    if (!this.sfxOn) return;
    const url = this.sfxUrl(id);
    if (!url || typeof Audio === 'undefined') { fallback?.(); return; }

    const clip = new Audio(url);
    clip.volume = 0.4;
    this.effects.add(clip);
    const failed = () => {
      if (this.effects.delete(clip) && this.sfxOn) fallback?.();
    };
    clip.addEventListener('ended', () => this.effects.delete(clip), { once: true });
    clip.addEventListener('error', failed, { once: true });
    void clip.play().catch(failed);
  }

  /**
   * The ambience for the current manor state. A state without its own recording reuses the warm hall, slowed and
   * lowered in pitch ("the same hall, slightly detuned"), so the room keeps its sound as the candles go out.
   * Only when no recording exists at all does the synthesized drone play.
   */
  private ambienceFor(id: string | undefined): { url: string; rate: number; volume: number } | undefined {
    if (!id) return undefined;
    const own = this.sfxUrl(id);
    if (own && !this.failedAmbience.has(own)) return { url: own, rate: 1, volume: 0.16 };
    const warm = this.sfxUrl('ambient_warm');
    const shade = DETUNED[id];
    if (warm && shade && !this.failedAmbience.has(warm)) return { url: warm, ...shade };
    return undefined;
  }

  private updateMusic(): void {
    const id = this.ambienceId?.replace(/^ambient_/, 'manor_');
    if (id && this.soundtrackSources(id).length) {
      const c = this.ensure();
      if (c) { this.playTrack(c, id); return; }
    }
    this.stopTrack();
    const want = this.ambienceFor(this.ambienceId);
    if (want && this.ambience && this.ambience.url === want.url) { shade(this.ambience.clip, want); return; }
    this.stopAmbience();
    if (!want || typeof Audio === 'undefined') {
      if (this.music) this.music.setTension(this.tension);
      else this.startMusic();
      return;
    }

    this.stopMusic();
    const { url } = want;
    const clip = new Audio(url);
    clip.loop = true;
    shade(clip, want);
    this.ambience = { clip, url };
    const failed = () => {
      if (this.ambience?.clip !== clip) return;
      this.failedAmbience.add(url);
      this.stopAmbience();
      if (this.musicOn) this.updateMusic();
    };
    clip.addEventListener('error', failed, { once: true });
    void clip.play().catch(failed);
  }

  private stopAmbience(): void {
    const prior = this.ambience;
    this.ambience = undefined;
    prior?.clip.pause();
  }

  // ---------- soundtrack ----------
  /** Whether the browser can play a type. Uses a detached element, so no playback object is created. */
  protected canPlay(type: string): boolean {
    let ok = this.playable.get(type);
    if (ok === undefined) {
      ok = typeof document !== 'undefined' && document.createElement('audio').canPlayType(type) !== '';
      this.playable.set(type, ok);
    }
    return ok;
  }

  private soundtrackSources(id: string): MusicSource[] {
    const g = globalThis as { AudioContext?: unknown; webkitAudioContext?: unknown };
    if (this.failedTracks.has(id) || !(g.AudioContext ?? g.webkitAudioContext) || typeof fetch === 'undefined') return [];
    return this.musicSources(id).filter((s) => this.canPlay(s.type));
  }

  private fetchBytes(url: string): Promise<ArrayBuffer> {
    let p = this.bytes.get(url);
    if (!p) {
      p = fetch(url).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); });
      this.bytes.set(url, p);
      p.catch(() => this.bytes.delete(url));
    }
    return p;
  }

  private decode(c: AudioContext, data: ArrayBuffer): Promise<AudioBuffer> {
    // Callback form for older Safari; the promise form everywhere else. decodeAudioData detaches its input, so copy.
    return new Promise((resolve, reject) => {
      const p = c.decodeAudioData(data.slice(0), resolve, (e) => reject(e ?? new Error('decode failed')));
      if (p && typeof p.then === 'function') p.then(resolve, reject);
    });
  }

  private async loadTrack(c: AudioContext, id: string): Promise<AudioBuffer> {
    const hit = this.decoded.get(id);
    if (hit) { this.decoded.delete(id); this.decoded.set(id, hit); return hit; }
    let last: unknown = new Error('no playable soundtrack file');
    for (const s of this.soundtrackSources(id)) { // Opus first, then MP3
      try {
        const buf = await this.decode(c, await this.fetchBytes(s.url));
        this.bytes.delete(s.url);
        if (buf.duration < SOUNDTRACK.loopEnd) throw new Error(`${s.url} is shorter than its loop points`);
        this.decoded.set(id, buf);
        for (const k of [...this.decoded.keys()]) {
          if (this.decoded.size <= SOUNDTRACK.keepDecoded) break;
          if (k !== id && k !== this.track?.id) this.decoded.delete(k);
        }
        return buf;
      } catch (e) { last = e; this.bytes.delete(s.url); }
    }
    throw last;
  }

  private playTrack(c: AudioContext, id: string): void {
    if (this.pendingTrack === id || (this.track?.id === id && !this.pendingTrack)) return; // never restart the same loop
    const token = ++this.trackToken;
    this.pendingTrack = id;
    this.loadTrack(c, id).then((buf) => {
      if (token !== this.trackToken || !this.musicOn) return; // superseded or Music turned off while loading
      this.pendingTrack = undefined;
      if (this.track?.id === id) return;
      const gain = c.createGain();
      gain.connect(c.destination);
      const src = c.createBufferSource();
      src.buffer = buf; src.loop = true; src.loopStart = SOUNDTRACK.loopStart; src.loopEnd = SOUNDTRACK.loopEnd;
      src.connect(gain);
      const t = c.currentTime;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(SOUNDTRACK.level, t + SOUNDTRACK.crossfade);
      src.start(t, SOUNDTRACK.loopStart);
      const prior = this.track;
      this.track = { id, src, gain };
      if (prior) this.releaseTrack(prior, SOUNDTRACK.crossfade);
      this.stopAmbience(); this.stopMusic(); // the fallback layers give way
      this.scheduleBeat();
      const next = NEXT_STATE[id];
      if (next && !this.decoded.has(next)) { const s = this.soundtrackSources(next)[0]; if (s) this.fetchBytes(s.url).catch(() => {}); }
    }).catch(() => {
      if (token !== this.trackToken) return;
      this.pendingTrack = undefined;
      this.failedTracks.add(id);
      if (this.musicOn) this.updateMusic();
      this.scheduleBeat();
    });
  }

  /** Fade a loop out and stop it; its nodes are disconnected when it ends, so nothing keeps playing or leaks. */
  private releaseTrack(t: Track, seconds: number): void {
    const now = t.src.context.currentTime, g = t.gain.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(0, now + seconds);
    t.src.onended = () => { t.src.disconnect(); t.gain.disconnect(); };
    t.src.stop(now + seconds + 0.05);
  }

  private stopTrack(): void {
    this.trackToken++;
    this.pendingTrack = undefined;
    if (this.track) { this.releaseTrack(this.track, SOUNDTRACK.stopFade); this.track = undefined; }
  }

  private scheduleBeat(): void {
    if (this.beat !== undefined) window.clearInterval(this.beat);
    // The soundtrack carries its own heartbeat, so the procedural one only accompanies the fallback layers.
    this.beat = this.musicOn && this.tension >= 0.55 && !this.track && !this.pendingTrack
      ? window.setInterval(() => this.thump(), 1500 - this.tension * 700)
      : undefined;
  }

  private tone(freq: number, dur: number, type: OscillatorType, gain: number, when = 0, slideTo?: number, channel: 'sfx' | 'music' = 'sfx'): void {
    if (channel === 'sfx' ? !this.sfxOn : !this.musicOn) return;
    const c = this.ensure(); if (!c || !this.master) return;
    const t = c.currentTime + when;
    const o = c.createOscillator(); const g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }

  private noise(dur: number, gain: number, when = 0, hp = 200): void {
    if (!this.sfxOn) return;
    const c = this.ensure(); if (!c || !this.master) return;
    const t = c.currentTime + when;
    const buf = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * dur)), c.sampleRate);
    const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const s = c.createBufferSource(); s.buffer = buf;
    const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp;
    const g = c.createGain(); g.gain.value = gain;
    s.connect(f).connect(g).connect(this.master); s.start(t);
  }

  knock(): void {
    this.effect('knock_door', () => {
      for (const when of [0, 0.22, 0.44]) {
        this.tone(95, 0.18, 'sine', 0.7, when, 55);
        this.noise(0.08, 0.25, when, 120);
      }
    });
  }
  creak(): void {
    this.effect('door_creak', () => {
      this.tone(140, 0.9, 'sawtooth', 0.08, 0.5, 220);
      this.tone(150, 0.9, 'sawtooth', 0.06, 0.5, 235);
    });
  }
  crack(): void {
    this.effect('mask_crack', () => {
      this.noise(0.35, 0.5, 0, 1800);
      this.tone(220, 0.4, 'square', 0.12, 0, 60);
    });
  }
  maskFall(): void { this.effect('mask_fall'); }
  reveal(impostor: boolean): void { this.effect(impostor ? 'reveal_ghoul_sting' : 'reveal_human_sigh'); }
  good(): void {
    this.effect('judgment_good', () => {
      [523, 659, 784].forEach((f, i) => this.tone(f, 0.5, 'triangle', 0.18, i * 0.12));
    });
  }
  bad(): void {
    this.effect('judgment_bad', () => {
      this.tone(130, 0.9, 'sawtooth', 0.16, 0, 70);
      this.tone(138, 0.9, 'sawtooth', 0.12, 0, 66);
    });
  }
  clue(): void {
    this.effect('clue_found', () => {
      this.tone(880, 0.25, 'sine', 0.12);
      this.tone(1320, 0.3, 'sine', 0.08, 0.08);
    });
  }
  /** A candle going out: a breath of noise and a falling tone. */
  snuff(): void {
    this.effect('candle_snuff', () => {
      this.noise(0.25, 0.3, 0, 2500);
      this.tone(600, 0.35, 'sine', 0.06, 0, 200);
    });
  }
  /** A distant bell, for a new act. */
  bell(): void {
    this.effect('bell_act', () => [392, 784, 1176].forEach((f, i) => this.tone(f, 3, 'sine', 0.1 / (i + 1))));
  }
  /**
   * The procedural tension heartbeat (fallback layers only). It belongs to Music: it sounds with Music on whatever
   * Sound is set to, and never with Music off. (Before 2026-12-02 it went through the Sound-only path and was silent
   * with Sound off.)
   */
  thump(): void {
    this.tone(62, 0.16, 'sine', 0.35, 0, 38, 'music');
    this.tone(58, 0.2, 'sine', 0.25, 0.17, 36, 'music');
  }

  private startMusic(): void {
    const c = this.ensure(); if (!c || !this.master || this.music) return;
    const g = c.createGain(); g.gain.value = 0.045; g.connect(this.master);
    const oscs = [55, 82.4, 110, 130.8].map((f, i) => { const o = c.createOscillator(); o.type = i % 2 ? 'triangle' : 'sine'; o.frequency.value = f; o.connect(g); o.start(); return o; });
    const dissonant = c.createOscillator(); dissonant.type = 'sine'; dissonant.frequency.value = 77.8;
    const dg = c.createGain(); dg.gain.value = 0; dissonant.connect(dg).connect(g); dissonant.start();
    const lfo = c.createOscillator(); lfo.frequency.value = 0.12;
    const lg = c.createGain(); lg.gain.value = 0.02; lfo.connect(lg).connect(g.gain); lfo.start();
    this.music = {
      stop: () => { oscs.forEach((o) => o.stop()); dissonant.stop(); lfo.stop(); g.disconnect(); },
      setTension: (t) => { dg.gain.value = Math.max(0, t - 0.3) * 0.9; g.gain.value = 0.045 + t * 0.03; },
    };
    this.music.setTension(this.tension);
  }

  private stopMusic(): void { this.music?.stop(); this.music = undefined; }
}

/** Optional narration through the browser's built-in speech synthesis. Not an external service. Text is always shown too. */
export function narrate(text: string, on: boolean, onend?: () => void): void {
  if (!on || typeof speechSynthesis === 'undefined') { onend?.(); return; }
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.rate = 0.92; u.pitch = 0.8; if (onend) { u.onend = onend; u.onerror = onend; } speechSynthesis.speak(u); } catch { onend?.(); }
}
