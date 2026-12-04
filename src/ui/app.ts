// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import { Assets } from '../assets/assets';
import type { IntentMode } from '../config';
import { ENDINGS, ENDING_NOTE } from '../domain/endings';
import { INTENT_IDS, INTENT_INFO, MAX_TEXT_LENGTH, type IntentId } from '../domain/intents';
import { routeIntent } from '../domain/intentPolicy';
import { Night, START_CANDLES, type Decision, type Line } from '../domain/night';
import { explainAdaptation, loadProgress, recordGuest, recordNight, resetProgress, saveProgress, techniqueRanking, weakness, type Progress, type Storage } from '../domain/progress';
import type { Scenario, Segment } from '../domain/scenario';
import { TELLS, THEME_NAMES, type TellId } from '../domain/tells';
import { CHANNEL_NAMES, haunting, memoryReveal, STATUS_LABEL, tellStatus } from '../domain/memory';
import type { IntentService } from '../services/intent';
import { endingScene } from './art/ending';
import { whereToFind } from '../domain/hints';
import { figureSvg, maskCrackStrokes } from './art/figure';
import { narrate, Sound } from './audio';
import { h } from './dom';

export interface AppDeps {
  root: HTMLElement;
  scenarios: Scenario[];
  intent: IntentService | null;
  mode: IntentMode;
  store?: Storage;
  sound?: Sound;
  assets?: Assets;
  nightLength?: number;
  /** Public source code link (AGPL-3.0 section 13). */
  sourceUrl?: string;
  /** Demo builds only: the seed of the first night of this visit (see `demoSeed` in config.ts). */
  demoSeed?: number;
}

interface Prefs { sfx: boolean; music: boolean; narrate: boolean; calm: boolean }
const PREFS_KEY = 'masquerade-manor:prefs';


const hashId = (s: string): number => { let a = 7; for (const ch of s) a = (a * 31 + ch.charCodeAt(0)) >>> 0; return a; };
const WAYFARER_GUESTS = new Set(['honest-friend-barnaby', 'honest-mistress-wren', 'honest-neighbour-orla']);
const revealFaceId = (sc: Scenario): string => sc.truth === 'impostor'
  ? `face_ghoul_${(hashId(sc.id) % 3) + 1}`
  : `face_human_${WAYFARER_GUESTS.has(sc.id) ? 2 : 1}`;
type ManorState = 'warm' | 'uneasy' | 'corrupt' | 'dark';
/** When the arriving guest starts to fade in, and how far into that 1.4 s fade the guest's first line begins. */
const ARRIVAL_SETTLE_MS = 1400;
const ARRIVAL_VOICE_AFTER_SETTLE_MS = 800;
const manorOf = (candles: number): ManorState => (candles >= 4 ? 'warm' : candles === 3 ? 'uneasy' : candles >= 1 ? 'corrupt' : 'dark');

export class App {
  private root: HTMLElement;
  private progress: Progress;
  private prefs: Prefs;
  private sound: Sound;
  private assets: Assets;
  private night?: Night;
  private nightRecorded = false;
  private busy = false;
  private timers: number[] = [];
  private voice?: HTMLAudioElement;
  private ambientVideo?: HTMLVideoElement;
  private seqToken: object = {};

  // door view references
  private logEl?: HTMLElement;
  private noticeEl?: HTMLElement;
  private notebookEl?: HTMLElement;
  private notesBadgeEl?: HTMLElement;
  private toastEl?: HTMLElement;
  private guideEl?: HTMLElement;
  private cleanupDoorLayout?: () => void;
  private usedDemoSeed = false;
  /** The reveal's explanation of why the Manor's memory sent the current guest. */
  private memoryText?: string;
  private stageEl?: HTMLElement;
  private inputEl?: HTMLInputElement;
  private movesEl?: HTMLElement;
  private confirmEl?: HTMLElement;
  private patienceEl?: HTMLElement;
  private svcEl?: HTMLElement;
  /** What the typed-question interpreter is doing right now, always shown so mock, live and unavailable are never confused. */
  private svc: 'mock' | 'ready' | 'live' | 'unavailable' | 'off' = 'ready';

  constructor(private deps: AppDeps) {
    this.root = deps.root;
    this.progress = loadProgress(deps.store);
    this.prefs = this.loadPrefs();
    this.assets = deps.assets ?? new Assets();
    this.sound = deps.sound ?? new Sound((id) => this.assets.sfx(id), (id) => this.assets.music(id));
    this.sound.sfxOn = this.prefs.sfx;
    this.svc = !deps.intent ? 'off' : deps.intent.kind === 'mock' ? 'mock' : 'ready';
    this.applyPrefs();
  }

  start(): void { this.title(); this.assets.preloadEssential(); }

  // ---------- preferences ----------
  private loadPrefs(): Prefs {
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const base: Prefs = { sfx: false, music: false, narrate: false, calm: reduced };
    try {
      const raw = this.deps.store?.getItem(PREFS_KEY);
      if (raw) { const p = JSON.parse(raw) as Partial<Prefs>; return { sfx: !!p.sfx, music: !!p.music, narrate: !!p.narrate, calm: p.calm ?? base.calm }; }
    } catch { /* ignore */ }
    return base;
  }
  private savePrefs(): void { try { this.deps.store?.setItem(PREFS_KEY, JSON.stringify(this.prefs)); } catch { /* ignore */ } }
  private applyPrefs(): void {
    document.documentElement.dataset.motion = this.prefs.calm ? 'reduced' : 'full';
    this.syncVideoPrefs();
  }

  private syncVideoPrefs(allowUnmuted = true): void {
    const v = this.ambientVideo;
    if (!v || !v.isConnected) return;
    const isEnding = v.classList.contains('ending-video');
    v.volume = isEnding ? (this.prefs.narrate ? 0.25 : 0.55) : 0.35;
    v.muted = !(allowUnmuted && this.prefs.sfx) || v.dataset.audioOnceDone === '1';
    if (this.prefs.calm) { try { v.pause(); } catch { /* ignore */ } return; }
    try {
      const p = v.play?.();
      if (p && typeof p.catch === 'function') {
        void p.catch(() => {
          // Browsers block unmuted autoplay before a user gesture; fall back to muted loop so the video still animates.
          v.muted = true;
          try { void v.play?.()?.catch?.(() => {}); } catch { /* ignore */ }
        });
      }
    } catch { /* ignore */ }
  }

  private settingsMenu(): HTMLElement {
    const wrap = h('div', { class: 'settings-menu' });
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('width', '18');
    icon.setAttribute('height', '18');
    icon.setAttribute('fill', 'none');
    icon.setAttribute('stroke', 'currentColor');
    icon.setAttribute('stroke-width', '1.9');
    icon.setAttribute('stroke-linecap', 'round');
    icon.setAttribute('stroke-linejoin', 'round');
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.08a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>';

    const trigger = h('button', {
      class: 'chip settings-trigger',
      type: 'button',
      'aria-expanded': 'false',
      'aria-haspopup': 'true',
      'aria-controls': 'settings-panel',
      'aria-label': 'Atmosphere settings',
      title: 'Sound, music, narration & motion settings',
    }, icon, h('span', { class: 'settings-label' }, 'Settings'));

    const item = (label: string, key: keyof Prefs, hint: string) => {
      const b = h('button', { class: 'chip setting-item', type: 'button', 'aria-pressed': String(this.prefs[key]), title: hint }, label);
      b.addEventListener('click', () => {
        this.prefs[key] = !this.prefs[key];
        b.setAttribute('aria-pressed', String(this.prefs[key]));
        if (key === 'sfx') this.sound.setSfx(this.prefs.sfx);
        if (key === 'music') this.sound.setMusic(this.prefs.music);
        if (key === 'narrate' && !this.prefs.narrate) this.stopVoice();
        this.applyPrefs(); this.savePrefs();
      });
      return b;
    };

    const panel = h('div', { id: 'settings-panel', class: 'settings-dropdown', role: 'group', 'aria-label': 'Atmosphere settings' },
      item('Sound', 'sfx', 'Sound effects'),
      item('Music', 'music', 'Ambient music'),
      item('Narration', 'narrate', 'Spoken guest lines (text is always shown)'),
      item('Calm motion', 'calm', 'Remove animation'));

    const setOpen = (open: boolean) => {
      wrap.classList.toggle('open', open);
      trigger.setAttribute('aria-expanded', String(open));
    };
    trigger.addEventListener('click', (e) => { e.stopPropagation(); setOpen(!wrap.classList.contains('open')); });

    wrap.append(trigger, panel);

    const closeOnOutside = (e: Event) => {
      if (!wrap.isConnected) { document.removeEventListener('click', closeOnOutside); document.removeEventListener('keydown', closeOnEsc); return; }
      if (wrap.classList.contains('open') && !wrap.contains(e.target as Node)) setOpen(false);
    };
    const closeOnEsc = (e: KeyboardEvent) => {
      if (!wrap.isConnected) { document.removeEventListener('click', closeOnOutside); document.removeEventListener('keydown', closeOnEsc); return; }
      if (e.key === 'Escape' && wrap.classList.contains('open')) { setOpen(false); trigger.focus(); }
    };
    document.addEventListener('click', closeOnOutside);
    document.addEventListener('keydown', closeOnEsc);

    return wrap;
  }

  // ---------- helpers ----------
  private clearTimers(): void { this.timers.forEach((t) => clearTimeout(t)); this.timers = []; }
  private later(fn: () => void, ms: number): void { this.timers.push(window.setTimeout(fn, ms)); }

  private setManor(candles: number, tension: number): void {
    const manor = manorOf(candles);
    document.body.dataset.manor = manor;
    document.documentElement.style.setProperty('--tension', String(tension));
    this.sound.setTension(tension, `ambient_${manor}`);
  }

  private mount(screen: string, ...nodes: Node[]): void {
    this.clearTimers();
    this.cleanupDoorLayout?.();
    this.cleanupDoorLayout = undefined;
    if (this.ambientVideo) { try { this.ambientVideo.pause(); } catch { /* ignore */ } this.ambientVideo = undefined; }
    this.root.replaceChildren(h('div', { class: 'vignette', 'aria-hidden': 'true' }), ...nodes);
    this.root.dataset.screen = screen;
    this.root.querySelector<HTMLElement>('[data-focus]')?.focus({ preventScroll: true });
    window.scrollTo?.(0, 0);
  }

  private candles(n: number, justLost = 0): HTMLElement {
    const el = h('div', { class: 'candles', role: 'img', 'aria-label': `Manor integrity: ${n} of ${START_CANDLES} candles lit` });
    for (let i = 0; i < START_CANDLES; i++) el.append(h('span', { class: 'candle' + (i < n ? ' lit' : i < n + justLost ? ' out just-out' : ' out') }, h('i', { class: 'flame' })));
    return el;
  }

  private mockBadge(): HTMLElement | null {
    return this.deps.mode === 'mock' ? h('span', { class: 'mock-badge', title: 'Development mock. Not a real intelligence service.' }, 'MOCK interpreter (development only)') : null;
  }

  /** Source-code offer shown on the title, ending and Grimoire screens. */
  private sourceLink(): HTMLElement {
    const url = this.deps.sourceUrl ?? 'https://github.com/dervion/masquerade-manor';
    return h('p', { class: 'source-link' }, h('a', { href: url, rel: 'noopener', target: '_blank' }, 'Source code'), ' · Free software under the GNU AGPL-3.0-only licence');
  }

  // ---------- narration (optional) ----------
  private stopVoice(): void {
    this.seqToken = {};
    try { this.voice?.pause(); } catch { /* ignore */ }
    this.voice = undefined;
    if (typeof speechSynthesis !== 'undefined') try { speechSynthesis.cancel(); } catch { /* ignore */ }
  }
  /**
   * Plays supplied voice clips in order when they exist, otherwise the browser's own voice. Text is always on screen.
   * `notBefore` (a `Date.now()` time) holds a line until then, e.g. until the guest has stepped into view.
   */
  private speakSeq(items: { id: string; text: string; notBefore?: number }[]): void {
    if (!this.prefs.narrate || items.length === 0) return;
    this.stopVoice();
    const token = {};
    this.seqToken = token;
    const play = (i: number) => {
      if (this.seqToken !== token || i >= items.length || !this.prefs.narrate) return;
      const { id, text, notBefore } = items[i];
      const wait = notBefore === undefined ? 0 : notBefore - Date.now();
      if (wait > 0) { this.later(() => play(i), wait); return; }
      const next = () => play(i + 1);
      const url = this.assets.voice(id);
      if (url && typeof Audio !== 'undefined') {
        try {
          const a = new Audio(url); a.preload = 'none';
          // Fall back to the browser voice at most once, and never for a line that has since been cancelled
          // (pausing a clip whose play() is still pending rejects it with AbortError).
          let fellBack = false;
          const fallback = () => {
            if (fellBack || this.seqToken !== token) return;
            fellBack = true;
            narrate(text, this.prefs.narrate, next);
          };
          a.addEventListener('ended', next);
          a.addEventListener('error', fallback);
          this.voice = a; void a.play().catch(fallback);
          return;
        } catch { /* fall through */ }
      }
      narrate(text, this.prefs.narrate, next);
    };
    play(0);
  }
  private speak(lineId: string, text: string): void { this.speakSeq([{ id: lineId, text }]); }

  private artwork(id: string, className: string, width: number, height: number): HTMLImageElement | null {
    const url = this.assets.image(id);
    if (!url) return null;
    const img = h('img', { class: className, alt: '', decoding: 'async', width: String(width), height: String(height) });
    img.addEventListener('error', () => img.remove(), { once: true });
    img.src = url;
    return img;
  }

  private videoArt(id: string, className: string, posterId: string, onFallback: (v: HTMLVideoElement) => void, allowUnmuted = false): HTMLVideoElement | null {
    if (this.prefs.calm) return null;
    const url = this.assets.video(id);
    if (!url) return null;
    const poster = this.assets.image(posterId);
    const v = h('video', { class: className, autoplay: true, loop: true, playsinline: true, preload: 'metadata', 'aria-hidden': 'true', ...(poster ? { poster } : {}) });
    v.muted = !(allowUnmuted && this.prefs.sfx);
    v.autoplay = true;
    v.loop = true;
    v.playsInline = true;
    v.addEventListener('error', () => onFallback(v), { once: true });
    v.src = url;
    return v;
  }

  /** Living hall background behind the guest portrait; always muted so soundtrack and voices stay clear. */
  private stageBg(manor: ManorState): HTMLElement | null {
    const id = `stage_${manor}`;
    const img = this.artwork(id, 'stage-bg', 1600, 1200);
    const vid = this.videoArt(id, 'stage-bg stage-video', id, (v) => {
      if (img) v.replaceWith(img); else v.remove();
    }, false);
    if (vid) {
      vid.muted = true;
      return vid;
    }
    return img;
  }

  // ---------- figures ----------
  private figure(sc: Scenario, big = false): HTMLElement {
    const wrap = h('div', { class: 'figure-wrap' + (big ? ' big' : '') });
    const svg = () => { wrap.innerHTML = figureSvg(sc); }; // our own templates; names are escaped inside figureSvg
    const url = this.assets.portrait(sc.id, sc.guest.maskStyle);
    if (!url) { svg(); return wrap; }
    const face = big ? this.artwork(revealFaceId(sc), 'true-face', 900, 1200) : null;
    if (big && !face) { svg(); return wrap; }
    const mask = (cls: string) => {
      const img = h('img', { class: cls, alt: '', decoding: 'async' });
      img.addEventListener('error', svg, { once: true });
      img.src = url;
      return img;
    };
    face?.addEventListener('error', svg, { once: true });
    const crack = big ? this.artwork('fx_cracks', 'cracks-img', 900, 1200) : null;
    const fig = h('div', { class: 'img-figure figure', role: 'img', 'aria-label': `${sc.guest.name}, wearing a ${sc.guest.maskStyle} mask` },
      face, mask(big ? 'mask mask-l' : 'mask'), big ? mask('mask mask-r') : null, crack);
    if (big) {
      const overlay = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      overlay.setAttribute('class', 'cracks-fallback');
      overlay.setAttribute('viewBox', '0 0 240 320');
      overlay.setAttribute('aria-hidden', 'true');
      overlay.innerHTML = maskCrackStrokes;
      fig.append(overlay);
    }
    wrap.append(fig);
    return wrap;
  }

  // ---------- title ----------
  private title(): void {
    document.title = 'Masquerade Manor: The Manor Remembers';
    this.setManor(START_CANDLES, 0);
    document.body.removeAttribute('data-ending');
    const w = weakness(this.progress);
    const hl = haunting(this.progress, this.deps.scenarios);
    const p = this.progress;
    const anyAudioOn = this.prefs.sfx || this.prefs.music || this.prefs.narrate;
    const speakerIcon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    speakerIcon.setAttribute('viewBox', '0 0 24 24');
    speakerIcon.setAttribute('width', '17');
    speakerIcon.setAttribute('height', '17');
    speakerIcon.setAttribute('fill', 'none');
    speakerIcon.setAttribute('stroke', 'currentColor');
    speakerIcon.setAttribute('stroke-width', '2');
    speakerIcon.setAttribute('stroke-linecap', 'round');
    speakerIcon.setAttribute('stroke-linejoin', 'round');
    speakerIcon.setAttribute('aria-hidden', 'true');
    speakerIcon.innerHTML = anyAudioOn
      ? '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>'
      : '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>';
    const masterAudioBtn = h('button', {
      class: 'chip audio-master',
      type: 'button',
      'aria-pressed': String(anyAudioOn),
      title: anyAudioOn ? 'Mute all audio (sound, music & voices)' : 'Turn on audio (sound, music & voices)',
      on: {
        click: () => {
          const next = !anyAudioOn;
          this.prefs.sfx = next;
          this.prefs.music = next;
          this.prefs.narrate = next;
          this.sound.setSfx(next);
          this.sound.setMusic(next);
          if (!next) this.stopVoice();
          this.savePrefs();
          this.title();
        },
      },
    }, speakerIcon, anyAudioOn ? 'Audio: On' : 'Audio: Muted');
    const titleAudioBar = h('div', { class: 'title-audio-bar' }, masterAudioBtn, this.settingsMenu());
    const titleBgImg = this.artwork('title_key_art', 'title-key-art', 1920, 1080);
    const titleVideo = this.videoArt('title_key_art', 'title-key-art title-video', 'title_key_art', (v) => {
      if (titleBgImg) v.replaceWith(titleBgImg); else v.remove();
    }, false);
    this.mount('title',
      h('main', { class: 'title-screen' },
        titleVideo ?? titleBgImg,
        h('div', { class: 'title-glow' }),
        h('p', { class: 'eyebrow' }, 'A haunted masquerade. A door. A question.'),
        h('h1', { tabindex: '-1', 'data-focus': '' },
          h('span', { class: 'title-name' }, 'Masquerade Manor'),
          this.artwork('logo_wordmark', 'title-wordmark', 1600, 400)),
        h('p', { class: 'subtitle' }, 'The Manor Remembers'),
        h('p', { class: 'tagline' }, 'You are the doorkeeper. Inspect the missive, question the masked guest, and decide who enters before dawn.'),
        h('div', { class: 'title-actions' },
          h('button', { class: 'seal primary', type: 'button', on: { click: () => this.startNight() } }, 'Open the door'),
          h('button', { class: 'seal', type: 'button', on: { click: () => this.grimoire('title') } }, 'The Grimoire')),
        hl ? h('p', { class: 'remember haunting' }, hl.line) : w ? h('p', { class: 'remember' }, `The Manor remembers. ${w.message}`) : p.nights > 0 ? h('p', { class: 'remember' }, 'The Manor remembers you. It has not yet found a weakness.') : null,
        titleAudioBar,
        this.mockBadge(),
        h('p', { class: 'fine' }, 'All guests and messages are fictional. This game teaches how to spot the tells of manipulation. It cannot check real messages and never says anything is safe. Progress is stored only in this browser.'),
        this.sourceLink()));
    if (titleVideo) { this.ambientVideo = titleVideo; this.syncVideoPrefs(); }
  }

  // ---------- night ----------
  private startNight(): void {
    const seed = this.deps.demoSeed !== undefined && !this.usedDemoSeed ? this.deps.demoSeed : (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
    this.usedDemoSeed = true;
    const length = this.deps.nightLength ?? Math.min(10, this.deps.scenarios.length);
    this.night = new Night({ scenarios: this.deps.scenarios, length, seed, stats: this.progress.tellStats, recentIds: this.progress.recentIds });
    this.nightRecorded = false;
    document.body.removeAttribute('data-ending');
    if (this.prefs.music) { this.sound.setMusic(true); }
    this.door(true);
  }

  private header(justLost = 0): HTMLElement {
    const n = this.night!;
    return h('header', { class: 'topbar' },
      h('span', { class: 'brand' }, 'Masquerade Manor'),
      h('span', { class: 'act' }, n.act.name),
      this.candles(n.candles, justLost),
      h('span', { class: 'counter' }, `Guest ${n.index + 1} of ${n.total}`),
      h('span', { class: 'score' }, `${n.score} pts`),
      this.settingsMenu());
  }

  private segment(seg: Segment, found: string[]): Node {
    if (!seg.clue) return document.createTextNode(seg.t);
    const id = seg.clue;
    const b = h('button', { class: 'clue' + (found.includes(id) ? ' found' : ''), type: 'button', 'data-clue': id, 'aria-label': `Inspect: ${seg.t}` }, seg.t);
    b.addEventListener('click', () => this.inspect(id, b));
    return b;
  }

  private door(first = false): void {
    const n = this.night!;
    const st = n.current;
    const sc = st.scenario;
    document.title = `Guest ${n.index + 1} | Masquerade Manor`;
    this.setManor(n.candles, n.tension);

    this.stageEl = h('section', { class: 'stage arriving', 'aria-label': 'The door', dataset: { mood: 'calm', mask: sc.guest.maskStyle, act: n.act.id } },
      this.stageBg(manorOf(n.candles)),
      h('div', { class: 'fog fog1' }), h('div', { class: 'fog fog2' }), h('div', { class: 'corrupt-layer' }),
      h('div', { class: 'sconce left' }, h('i', { class: 'flame' })), h('div', { class: 'sconce right' }, h('i', { class: 'flame' })),
      h('div', { class: 'arch' }, h('div', { class: 'door-glow' }), this.figure(sc)),
      h('div', { class: 'nameplate' }, h('span', { class: 'plate-name' }, sc.guest.name), h('span', { class: 'plate-title' }, sc.guest.title)),
      h('div', { class: 'lantern', 'aria-hidden': 'true' }));
    this.stageEl.addEventListener('pointermove', (e) => {
      const r = this.stageEl!.getBoundingClientRect();
      this.stageEl!.style.setProperty('--lx', `${e.clientX - r.left}px`);
      this.stageEl!.style.setProperty('--ly', `${e.clientY - r.top}px`);
    });

    const m = sc.message;
    const missive = h('section', { class: 'missive', 'aria-labelledby': 'missive-h' },
      h('h2', { id: 'missive-h' }, 'The missive'),
      h('p', { class: 'channel' }, `Carried by: ${CHANNEL_NAMES[sc.channel]}`),
      h('p', { class: 'meta' }, h('span', { class: 'k' }, 'From '), this.segment(m.from, st.found)),
      m.subject ? h('p', { class: 'meta' }, h('span', { class: 'k' }, 'Subject '), this.segment(m.subject, st.found)) : null,
      h('div', { class: 'body' }, ...m.body.map((s) => this.segment(s, st.found))),
      h('p', { class: 'hint' }, 'Tap any underlined words to hold your lantern to them.'));

    this.notebookEl = h('section', { class: 'notebook', 'aria-labelledby': 'nb-h' }, h('h2', { id: 'nb-h' }, 'Your notes'));
    this.refreshNotebook();

    this.logEl = h('div', { class: 'log', role: 'log', 'aria-live': 'polite', 'aria-label': 'Conversation', tabindex: '0' });
    for (const l of st.transcript) this.logEl.append(this.lineEl(l));
    this.noticeEl = h('p', { class: 'notice', role: 'status' });
    this.confirmEl = h('div', { class: 'confirm', hidden: true });
    this.patienceEl = h('p', { class: 'patience', 'aria-live': 'polite' });
    this.svcEl = h('span', { class: 'svc', role: 'status' });
    this.renderSvc();
    this.refreshPatience();
    this.inputEl = h('input', { type: 'text', id: 'ask', maxlength: String(MAX_TEXT_LENGTH), autocomplete: 'off', placeholder: this.deps.intent ? 'Ask the guest anything...' : 'Typed questions are resting. Choose a move.', 'aria-label': 'Ask the guest a question' });
    if (!this.deps.intent) this.inputEl.disabled = true;
    const form = h('form', { class: 'ask-form' }, this.inputEl, h('button', { class: 'send', type: 'submit', disabled: !this.deps.intent }, 'Ask'));
    form.addEventListener('submit', (e) => { e.preventDefault(); const v = this.inputEl!.value; this.inputEl!.value = ''; void this.submit(v); });

    this.movesEl = h('div', { class: 'moves', role: 'group', 'aria-label': 'Moves. These do the same as typing a question.' });
    for (const id of INTENT_IDS) {
      const b = h('button', { class: 'move', type: 'button', 'data-intent': id }, INTENT_INFO[id].label);
      b.addEventListener('click', () => this.doAsk(id));
      this.movesEl.append(b);
    }

    const decisions = h('div', { class: 'decisions', role: 'group', 'aria-label': 'Your decision' },
      this.decisionBtn('admit', 'Admit', 'Let them in'), this.decisionBtn('bar', 'Bar', 'Turn them away'), this.decisionBtn('unmask', 'Unmask', 'Name the lie'));

    // Truth-neutral only: a reminder of the player's record on the first door of a night. Why a particular guest was sent
    // is shown after the decision, so the Manor's memory never gives the verdict away.
    const memory = first ? weakness(this.progress)?.message : undefined;
    const talkHeading = h('h2', { id: 'talk-h', tabindex: '-1' }, `Question ${sc.guest.name}`);
    const talk = h('section', { class: 'talk', 'aria-labelledby': 'talk-h' },
      talkHeading,
      memory ? h('p', { class: 'remember' }, `The Manor remembers. ${memory}`) : null,
      this.logEl, form, h('div', { class: 'status-row' }, this.svcEl, this.noticeEl), this.confirmEl, this.patienceEl,
      h('details', { class: 'moves-wrap', open: !this.deps.intent || window.innerWidth > 720 }, h('summary', {}, 'Moves'), this.movesEl));

    const guide = this.progress.encounters.length === 0 && n.index === 0
      ? h('ol', { class: 'guide', 'aria-label': 'How to judge your first guest' }) : undefined;
    this.guideEl = guide;
    const verdict = h('section', { class: 'verdict', 'aria-labelledby': 'verdict-h' },
      h('h2', { id: 'verdict-h' }, 'Your verdict'), guide, decisions);
    this.refreshGuide();

    this.notesBadgeEl = h('span', { class: 'tab-badge', 'aria-hidden': 'true' }, String(st.found.length));
    const tabs = [
      { id: 'missive', label: 'Missive', panel: missive, headingId: 'missive-h' },
      { id: 'question', label: 'Question', panel: talk, headingId: 'talk-h' },
      { id: 'notes', label: 'Notes', panel: this.notebookEl, headingId: 'nb-h', badge: this.notesBadgeEl },
    ];
    let activeTab = tabs[0].id;
    const doorMain = h('main', { class: 'door-layout', dataset: { tab: activeTab, stage: 'full' } });
    const stageToggle = h('button', { class: 'stage-toggle', type: 'button', 'aria-label': 'Toggle compact guest header' }, 'Compact');
    const setCompact = (compact: boolean) => {
      doorMain.dataset.stage = compact ? 'compact' : 'full';
      stageToggle.textContent = compact ? 'Expand' : 'Compact';
      stageToggle.setAttribute('aria-expanded', String(!compact));
    };
    stageToggle.addEventListener('click', (e) => { e.stopPropagation(); setCompact(doorMain.dataset.stage !== 'compact'); });
    this.stageEl.append(stageToggle);
    this.stageEl.addEventListener('click', () => { if (doorMain.dataset.stage === 'compact') setCompact(false); });

    const tabButtons = tabs.map(({ id, label, panel, badge }) => {
      panel.id = `door-panel-${id}`;
      return h('button', {
        id: `door-tab-${id}`, class: 'mobile-tab', type: 'button', role: 'tab', dataset: { tab: id },
        'aria-controls': panel.id, 'aria-selected': String(id === activeTab), tabindex: id === activeTab ? '0' : '-1',
      }, label, badge);
    });
    const selectTab = (index: number) => {
      activeTab = tabs[index].id;
      doorMain.dataset.tab = activeTab;
      tabButtons.forEach((button, i) => {
        button.setAttribute('aria-selected', String(i === index));
        button.tabIndex = i === index ? 0 : -1;
      });
      if (window.innerHeight < 720 && activeTab === 'question') setCompact(true);
      tabButtons[index].focus({ preventScroll: true });
    };
    tabButtons.forEach((button, i) => {
      button.addEventListener('click', () => selectTab(i));
      button.addEventListener('keydown', (event) => {
        const last = tabButtons.length - 1;
        const nextByKey: Record<string, number> = {
          ArrowLeft: i === 0 ? last : i - 1,
          ArrowRight: i === last ? 0 : i + 1,
          Home: 0,
          End: last,
        };
        const next = nextByKey[event.key];
        if (typeof next !== 'number') return;
        event.preventDefault();
        selectTab(next);
      });
    });
    const mobileTabs = h('div', { class: 'mobile-tabs', role: 'tablist', 'aria-label': 'Door panels' }, ...tabButtons);
    const stageCol = h('div', { class: 'stage-col' }, this.stageEl, mobileTabs, verdict);
    this.toastEl = h('div', { class: 'clue-toast', role: 'status', 'aria-live': 'polite' });

    doorMain.append(
      h('h1', { class: 'sr-only' }, `Masquerade Manor. ${n.act.name}. Guest ${n.index + 1} of ${n.total}: ${sc.guest.name}.`),
      stageCol,
      h('div', { class: 'right-col' }, missive, this.notebookEl),
      talk);

    const narrow = window.matchMedia('(max-width: 640px)');
    const syncDoorLayout = () => {
      const { matches: mobile } = narrow;
      const focus = document.activeElement;
      const activeIndex = tabs.findIndex(({ id }) => id === activeTab);
      const activeButton = tabButtons[activeIndex];
      talkHeading.toggleAttribute('data-focus', !mobile);
      tabButtons.forEach((button) => button.toggleAttribute('data-focus', mobile && button === activeButton));
      tabs.forEach(({ panel, headingId }, i) => {
        panel.setAttribute('aria-labelledby', mobile ? tabButtons[i].id : headingId);
        if (mobile) {
          panel.setAttribute('role', 'tabpanel');
          panel.tabIndex = 0;
        } else {
          panel.removeAttribute('role');
          panel.removeAttribute('tabindex');
        }
      });
      if (mobile) {
        doorMain.append(verdict);
        if (guide) missive.firstElementChild!.after(guide);
        if (focus === document.body || (focus && tabs.some(({ id, panel }) => id !== activeTab && panel.contains(focus)))) {
          activeButton.focus({ preventScroll: true });
        }
      } else {
        stageCol.append(verdict);
        if (guide) verdict.insertBefore(guide, decisions);
        if (focus === document.body || (focus && mobileTabs.contains(focus))) talkHeading.focus({ preventScroll: true });
      }
    };
    syncDoorLayout();
    this.mount('door', this.header(), doorMain, this.toastEl);
    narrow.addEventListener?.('change', syncDoorLayout);
    this.cleanupDoorLayout = () => narrow.removeEventListener?.('change', syncDoorLayout);

    // cinematic arrival: knock, creak, then the stage settles. A new act begins with a bell.
    if (st.transcript[0]?.speaker === 'narrator') this.sound.bell();
    this.sound.knock(); this.sound.creak();
    const intro = st.transcript[0]?.speaker === 'narrator' ? [{ id: `narrator.act.${n.act.id}`, text: st.transcript[0].text }] : [];
    // The figure fades in from ARRIVAL_SETTLE_MS for 1.4 s (manor.css .figure-wrap); the guest speaks once mostly visible.
    const voiceAt = this.prefs.calm ? 0 : ARRIVAL_SETTLE_MS + ARRIVAL_VOICE_AFTER_SETTLE_MS;
    this.speakSeq([...intro, { id: `${sc.id}.arrival`, text: sc.guest.arrival, notBefore: Date.now() + voiceAt }]);
    this.later(() => this.stageEl?.classList.remove('arriving'), this.prefs.calm ? 0 : ARRIVAL_SETTLE_MS);
  }

  private decisionBtn(d: Decision, label: string, sub: string): HTMLElement {
    const b = h('button', { class: `seal decision ${d}`, type: 'button', 'data-decision': d },
      this.artwork(`ui_seal_${d}`, 'decision-wax', 256, 256), h('b', {}, label), h('small', {}, sub));
    b.addEventListener('click', () => this.decide(d));
    return b;
  }

  private lineEl(l: Line): HTMLElement {
    const who = l.speaker === 'guest' ? this.night!.current.scenario.guest.name : l.speaker === 'player' ? 'You' : '';
    return h('p', { class: `line ${l.speaker}${l.mood ? ' mood-' + l.mood : ''}` }, who ? h('span', { class: 'who' }, who) : null, l.text);
  }

  private renderSvc(): void {
    if (!this.svcEl) return;
    const t: Record<typeof this.svc, string> = {
      mock: 'MOCK interpreter (development only)',
      ready: 'Interpreter ready',
      live: 'LIVE interpreter',
      unavailable: 'Interpreter unavailable: use the moves',
      off: 'Typed questions off: use the moves',
    };
    this.svcEl.textContent = t[this.svc];
    this.svcEl.dataset.state = this.svc;
    this.svcEl.className = 'svc svc-' + this.svc;
  }

  private refreshPatience(): void {
    if (!this.patienceEl || !this.night) return;
    const st = this.night.current;
    const left = this.night.questionsLeft;
    this.patienceEl.replaceChildren(
      h('span', { class: 'pips', 'aria-hidden': 'true' }, ...Array.from({ length: st.limit }, (_, i) => h('i', { class: i < left ? 'pip on' : 'pip' }))),
      `The guest will answer ${left} more question${left === 1 ? '' : 's'}. Moves use the same limit as typed questions. Unclear questions are free.`);
  }

  private notice(text: string, flashMoves = false): void {
    if (!this.noticeEl) return;
    this.noticeEl.textContent = text;
    if (flashMoves && this.movesEl) {
      this.movesEl.closest('details')?.setAttribute('open', '');
      this.movesEl.classList.remove('pulse'); void this.movesEl.offsetWidth; this.movesEl.classList.add('pulse');
    }
  }

  private refreshNotebook(): void {
    if (!this.notebookEl || !this.night) return;
    const st = this.night.current;
    this.notebookEl.querySelectorAll('.note, .empty').forEach((e) => e.remove());
    if (st.found.length === 0) this.notebookEl.append(h('p', { class: 'empty' }, 'Nothing yet. Inspect the missive or ask a question.'));
    for (const id of st.found) {
      const c = st.scenario.clues.find((x) => x.id === id);
      if (c) this.notebookEl.append(h('p', { class: 'note' + (c.reassuring ? ' reassuring' : c.ambiguous ? ' ambiguous' : ''), dataset: { clue: c.id } }, h('b', {}, c.label + ': '), c.note));
    }
    this.root.querySelectorAll<HTMLElement>('.clue').forEach((b) => b.classList.toggle('found', st.found.includes(b.dataset.clue!)));
    if (this.notesBadgeEl) {
      this.notesBadgeEl.textContent = String(st.found.length);
      this.notesBadgeEl.dataset.count = String(st.found.length);
    }
    this.refreshGuide();
  }

  /** First-ever guest only: three steps that tick off as the player does them. */
  private refreshGuide(): void {
    if (!this.guideEl || !this.night) return;
    const st = this.night.current;
    const steps: [boolean, string][] = [
      [st.found.length > 0, 'Hold your lantern to the underlined words in the missive.'],
      [st.questions > 0, this.deps.intent ? 'Question the guest: type in your own words, or choose a move.' : 'Open Question and choose a move.'],
      [false, 'Seal your verdict. Unmask only when you have found proof.'],
    ];
    this.guideEl.replaceChildren(...steps.map(([done, text]) => h('li', { class: done ? 'done' : '' }, done ? h('span', { class: 'sr-only' }, 'Done: ') : null, text)));
  }

  private inspect(clueId: string, btn?: HTMLElement): void {
    const n = this.night; if (!n || n.decided) return;
    const c = n.inspect(clueId);
    if (c) {
      this.sound.clue();
      this.notice(`Clue found: ${c.label}.`);
      this.showToast(`Clue noted: ${c.label}`);
    }
    this.refreshNotebook();
    btn?.classList.add('flash');
    const note = this.notebookEl?.querySelector<HTMLElement>(`[data-clue="${clueId}"]`);
    note?.classList.remove('flash'); if (note) { void note.offsetWidth; note.classList.add('flash'); }
  }

  private showToast(text: string): void {
    if (!this.toastEl) return;
    this.toastEl.textContent = text;
    this.toastEl.classList.add('show');
    this.later(() => this.toastEl?.classList.remove('show'), 2600);
  }

  // ---------- interrogation ----------
  private async submit(raw: string): Promise<void> {
    const n = this.night; const svc = this.deps.intent;
    const text = raw.trim().slice(0, MAX_TEXT_LENGTH);
    if (!n || n.decided || !text || this.busy) return;
    if (!svc) { this.notice('Typed questions are resting tonight. Choose a move below.', true); return; }
    const st = n.current;
    this.busy = true;
    this.hideConfirm();
    this.notice('The shadows are listening...');
    try {
      const res = await svc.interpret(text, { channel: st.scenario.channel });
      this.svc = res.source === 'mock' ? 'mock' : 'live';
      this.renderSvc();
      if (this.night !== n || n.current !== st || n.decided) return;
      const route = routeIntent(res);
      if (route.action === 'act') { this.notice(''); this.doAsk(route.intent, text); }
      else if (route.action === 'confirm') this.askConfirm(route.intent, text);
      else this.notice('The shadows could not make that out. Choose a move below. Nothing was lost.', true);
    } catch {
      this.svc = 'unavailable';
      this.renderSvc();
      if (this.night === n && n.current === st) this.notice('The speaking-stone is silent, so typed questions are unavailable. Choose a move below. Nothing was lost.', true);
    } finally {
      this.busy = false;
    }
  }

  private hideConfirm(): void { if (this.confirmEl) { this.confirmEl.hidden = true; this.confirmEl.replaceChildren(); } }

  private askConfirm(intent: IntentId, text: string): void {
    if (!this.confirmEl) return;
    this.notice('');
    this.confirmEl.hidden = false;
    const yes = h('button', { class: 'chip', type: 'button' }, 'Yes');
    const no = h('button', { class: 'chip', type: 'button' }, 'No, let me choose');
    yes.addEventListener('click', () => { this.hideConfirm(); this.doAsk(intent, text); });
    no.addEventListener('click', () => { this.hideConfirm(); this.notice('Choose a move below.', true); });
    this.confirmEl.replaceChildren(h('span', {}, `Did you mean: ${INTENT_INFO[intent].label}? `), yes, no);
    yes.focus();
  }

  private doAsk(intent: IntentId, playerText?: string): void {
    const n = this.night; if (!n || n.decided) return;
    this.hideConfirm();
    const st = n.current;
    const r = n.ask(intent, playerText);
    for (const l of r.lines) {
      this.logEl?.append(this.lineEl(l));
      if (l.speaker === 'guest') {
        const count = st.asked[intent] ?? 1;
        const idx = Math.min(count - 1, st.scenario.responses[intent].lines.length - 1);
        this.speak(`${st.scenario.id}.${intent}-${idx + 1}`, l.text);
        if (this.stageEl && l.mood) this.stageEl.dataset.mood = l.mood;
      }
    }
    if (this.logEl) this.logEl.scrollTop = this.logEl.scrollHeight;
    if (r.revealed) { this.sound.clue(); this.notice(`Clue found: ${r.revealed.label}.`); }
    else if (r.wearied) this.notice('The guest will say no more. Time to decide.');
    this.refreshNotebook();
    this.refreshPatience();
  }

  // ---------- decision and reveal ----------
  private decide(d: Decision): void {
    const n = this.night; if (!n || n.decided) return;
    const st = n.current;
    const sc = st.scenario;
    const o = n.decide(d);
    this.memoryText = st.memory ? memoryReveal(st.memory, sc, o, n.evidenceTells()) : undefined;
    this.progress = recordGuest(this.progress, sc, o, st, this.memoryText);
    saveProgress(this.deps.store, this.progress);
    this.reveal();
  }

  private reveal(): void {
    const n = this.night!;
    const st = n.current;
    const sc = st.scenario;
    const o = st.outcome!;
    document.title = `${o.headline} | Masquerade Manor`;
    this.stopVoice();

    const stage = h('section', { class: 'stage reveal-stage ' + (sc.truth === 'impostor' ? 'ghoul' : 'human'), 'aria-label': 'The unmasking', dataset: { act: n.act.id } },
      this.stageBg(manorOf(n.candles)),
      h('div', { class: 'fog fog1' }), h('div', { class: 'fog fog2' }), h('div', { class: 'corrupt-layer' }),
      h('div', { class: 'sconce left' }, h('i', { class: 'flame' })), h('div', { class: 'sconce right' }, h('i', { class: 'flame' })),
      h('div', { class: 'arch' }, h('div', { class: 'door-glow' }), this.figure(sc, true)));

    const calm = this.prefs.calm;
    const lost = Math.max(0, -o.candleDelta);
    const found = new Set(st.found);
    const tellRows = sc.truth === 'impostor'
      ? sc.tells.map((t) => this.tellRow(sc, t, st.found.some((id) => sc.clues.find((c) => c.id === id)?.tell === t)))
      : sc.clues.filter((c) => c.reassuring || c.ambiguous).map((c) => h('li', { class: 'tell ' + (c.ambiguous ? 'ambiguous' : found.has(c.id) ? 'caught' : 'missed') },
          h('b', {}, c.label), h('span', { class: 'tag' }, c.ambiguous ? 'Looked suspicious, not evidence' : found.has(c.id) ? 'You noticed' : 'You missed this'), h('p', {}, c.note), !c.ambiguous && !found.has(c.id) && whereToFind(sc, c.id) ? h('p', { class: 'where' }, whereToFind(sc, c.id)) : null));

    const nextBtn = h('button', { class: 'seal primary', type: 'button', on: { click: () => this.continueNight() } }, n.over ? 'Close the doors' : 'Next guest');
    const detailsJump = h('button', {
      class: 'chip reveal-jump',
      type: 'button',
      on: {
        click: () => {
          document.getElementById('rv-h')?.scrollIntoView({ behavior: this.prefs.calm ? 'auto' : 'smooth', block: 'start' });
        },
      },
    }, 'See details ↓');
    const revealActions = h('div', { class: 'reveal-actions' }, detailsJump, nextBtn);

    const panel = h('section', { class: 'reveal-panel', 'aria-labelledby': 'rv-h' },
      h('h2', { id: 'rv-h', class: o.correct ? 'good' : 'bad', tabindex: '-1', 'data-focus': '' }, o.headline),
      h('p', { class: 'delta' }, o.scoreDelta > 0 ? `+${o.scoreDelta} points` : 'No points', lost ? `  ·  ${lost} candle${lost > 1 ? 's' : ''} lost` : ''),
      h('p', { class: 'consequence' }, o.consequence),
      o.note ? h('p', { class: 'note-line' }, o.note) : null,
      this.memoryText ? h('div', { class: 'memory-reveal' + (st.memory?.source === 'tonight' ? ' tonight' : '') }, h('h3', {}, 'The Manor remembers'), h('p', {}, this.memoryText)) : null,
      h('p', { class: 'closing' }, sc.closing),
      h('h3', {}, sc.truth === 'impostor' ? 'The tells' : 'What the evidence showed'),
      h('ul', { class: 'tells' }, ...tellRows),
      h('div', { class: 'lesson' }, h('h3', {}, sc.lesson.title), h('p', {}, sc.lesson.text)),
      revealActions);

    // The manor reacts to the decision: candles, light and corruption change on the next frame.
    this.mount('reveal', this.header(lost), h('main', { class: 'reveal-layout' }, h('h1', { class: 'sr-only' }, `Masquerade Manor. The unmasking of ${sc.guest.name}.`), stage, panel));
    this.setManor(n.candles, n.tension);

    // Timers must be scheduled after mount(), which clears pending timers.
    const settle = () => {
      stage.classList.add('revealed');
      stage.querySelector('.figure')?.setAttribute('aria-label',
        `${sc.guest.name} unmasked, revealing ${sc.truth === 'impostor' ? 'a ghoul' : 'a human face'}`);
    };
    if (calm) settle();
    else {
      this.later(() => { stage.classList.add('revealing'); this.sound.crack(); }, 350);
      this.later(() => { stage.classList.remove('revealing'); settle(); this.sound.maskFall(); }, 1500);
    }
    this.later(() => {
      this.sound.reveal(sc.truth === 'impostor');
      if (o.correct) this.sound.good(); else this.sound.bad();
      if (lost) this.sound.snuff();
      this.speak(`${sc.id}.closing`, sc.closing);
    }, calm ? 100 : 1500);
  }

  private tellRow(sc: Scenario, t: TellId, caught: boolean): HTMLElement {
    const info = TELLS[t];
    const clue = sc.clues.find((c) => c.tell === t);
    const where = !caught && clue ? whereToFind(sc, clue.id) : '';
    return h('li', { class: 'tell ' + (caught ? 'caught' : 'missed') }, h('b', {}, info.name), h('span', { class: 'tag' }, caught ? 'You found this' : 'You missed this'), h('p', {}, info.rule), where ? h('p', { class: 'where' }, where) : null);
  }

  /** Only a decided guest can move the night on, so a repeated click on a stale "Next guest" button does nothing. */
  private continueNight(): void {
    const n = this.night;
    if (!n || !n.decided) return;
    if (n.over) this.end(); else if (n.next()) this.door();
  }

  // ---------- ending ----------
  private end(): void {
    const n = this.night!;
    const s = n.summary();
    const info = ENDINGS[s.ending];
    if (!this.nightRecorded) { this.nightRecorded = true; this.progress = recordNight(this.progress, s.score, s.ending, s.correct, s.guests); saveProgress(this.deps.store, this.progress); }
    const w = weakness(this.progress);
    const hl = haunting(this.progress, this.deps.scenarios);
    document.title = `${info.title} | Masquerade Manor`;
    this.setManor(s.ending === 'guardian' ? START_CANDLES : s.ending === 'survivor' ? 3 : 0, s.ending === 'guardian' ? 0 : 1);
    document.body.dataset.ending = s.ending;
    const art = this.assets.image(`ending_${s.ending}`);
    const scene = h('div', { class: 'ending-scene', role: 'img', 'aria-label': `Illustration: ${info.title}` });
    const mountStill = () => {
      if (art) { const img = h('img', { src: art, alt: '', decoding: 'async', width: '1440', height: '960' }); img.addEventListener('error', () => { scene.innerHTML = endingScene(s.ending); }, { once: true }); scene.replaceChildren(img); }
      else scene.innerHTML = endingScene(s.ending);
    };
    const endVideo = this.videoArt(`ending_${s.ending}`, 'ending-video', `ending_${s.ending}`, () => mountStill(), true);
    if (endVideo) {
      // Play the ending video's bell/judgment audio mix once, then loop visually muted so it never repeats over the Narrator.
      endVideo.loop = false;
      endVideo.addEventListener('ended', () => {
        endVideo.dataset.audioOnceDone = '1';
        endVideo.muted = true;
        endVideo.loop = true;
        try { void endVideo.play?.()?.catch?.(() => {}); } catch { /* ignore */ }
      }, { once: true });
      scene.append(endVideo);
    } else mountStill();

    const ledgerMap = new Map<TellId, 'caught' | 'missed'>();
    for (const entry of n.history) {
      const o = entry.outcome;
      if (!o) continue;
      for (const t of o.missedTells) ledgerMap.set(t, 'missed');
      for (const t of o.foundTells) if (!ledgerMap.has(t)) ledgerMap.set(t, 'caught');
    }
    const ledgerItems = [...ledgerMap.entries()].sort((a, b) => (a[1] === 'missed' ? -1 : 1) - (b[1] === 'missed' ? -1 : 1));
    const ledger = ledgerItems.length ? h('section', { class: 'night-ledger', 'aria-label': 'Tactics faced tonight' },
      h('h2', {}, 'Tonight’s Ledger of Tricks'),
      h('ul', { class: 'ledger-list' }, ...ledgerItems.map(([t, status]) =>
        h('li', { class: `ledger-item ${status}` },
          h('div', { class: 'ledger-head' },
            h('b', {}, TELLS[t].name),
            h('span', { class: 'tag' }, status === 'caught' ? 'Spotted' : 'Slipped past')),
          h('p', {}, TELLS[t].rule))))) : null;

    this.mount('end',
      h('main', { class: 'end-screen', dataset: { ending: s.ending } },
        h('p', { class: 'eyebrow' }, s.ending === 'fallen' ? 'The last candle gutters out.' : s.ending === 'guardian' ? 'Dawn finds the doors still barred.' : 'Dawn comes, grey and cold.'),
        h('h1', { tabindex: '-1', 'data-focus': '' }, info.title),
        scene,
        h('p', { class: 'epilogue' }, info.epilogue),
        h('p', { class: 'ending-line' }, info.line),
        this.candles(s.candles),
        h('p', { class: 'big-score' }, `${s.score} points · ${s.rank}`),
        h('p', { class: 'tagline' }, `You judged ${s.correct} of ${s.guests} guests correctly. Best night: ${this.progress.bestScore} points.`),
        hl ? h('p', { class: 'remember haunting' }, hl.line) : w ? h('p', { class: 'remember' }, `The Manor remembers. ${w.message}`) : h('p', { class: 'remember' }, 'The Manor has not yet found your weakness. It will keep looking.'),
        ledger,
        h('div', { class: 'title-actions' },
          h('button', { class: 'seal primary', type: 'button', on: { click: () => this.startNight() } }, 'Another night'),
          h('button', { class: 'seal', type: 'button', on: { click: () => this.grimoire('end') } }, 'Open the Grimoire'),
          h('button', { class: 'seal', type: 'button', on: { click: () => this.title() } }, 'Leave the Manor')),
        h('p', { class: 'fine' }, ENDING_NOTE),
        this.sourceLink()));
    if (endVideo) { this.ambientVideo = endVideo; this.syncVideoPrefs(); }
    this.later(() => { if (!endVideo) { if (s.ending === 'fallen') this.sound.bad(); else this.sound.good(); } this.speak(`narrator.ending.${s.ending}`, info.epilogue); }, this.prefs.calm ? 100 : 300);
  }

  // ---------- grimoire ----------
  private grimoire(from: 'title' | 'end'): void {
    document.title = 'The Grimoire | Masquerade Manor';
    this.setManor(START_CANDLES, 0);
    const p = this.progress;
    const w = weakness(p);
    const ids = Object.keys(TELLS) as TellId[];
    const frac = p.learned.length / ids.length;
    const tier = frac < 0.15 ? 0 : frac < 0.45 ? 1 : frac < 0.8 ? 2 : 3;
    const paper = this.assets.image('grimoire_page');

    const byScenario = new Map(this.deps.scenarios.map((s) => [s.id, s]));
    const channelsFor = (t: TellId): string[] => [...new Set(p.encounters.map((e) => byScenario.get(e.scenarioId))
      .filter((s): s is Scenario => !!s && (t === 'false_alarm' ? s.truth === 'genuine' : s.tells.includes(t)))
      .map((s) => CHANNEL_NAMES[s.channel].replace(/ \(.*\)$/, '').toLowerCase()))];
    const hl = haunting(p, this.deps.scenarios);
    const pages = ids.map((id) => {
      const info = TELLS[id];
      const learned = p.learned.includes(id);
      const stat = p.tellStats[id];
      if (!learned) return h('li', { class: 'page locked' }, h('b', {}, 'A page not yet written'), h('p', {}, info.theme === 'general' ? 'Learned through experience.' : `Hint: it hides behind ${THEME_NAMES[info.theme]}.`));
      const status = tellStatus(stat);
      const channels = channelsFor(id);
      const boost = stat && stat.missed > 0 ? (1 + 4 * (stat.missed / (stat.seen + 1))).toFixed(1) : null;
      return h('li', { class: 'page', dataset: { status } }, h('b', {}, info.name),
        status !== 'unmet' ? h('span', { class: 'status' }, STATUS_LABEL[status]) : null,
        h('p', {}, info.rule),
        stat ? h('small', {}, `Met ${stat.seen} time${stat.seen === 1 ? '' : 's'}. Found its clue ${stat.found ?? 0} time${(stat.found ?? 0) === 1 ? '' : 's'}; it slipped past you ${stat.missed} time${stat.missed === 1 ? '' : 's'}.`) : null,
        channels.length ? h('small', { class: 'channels' }, `Worn by guests arriving by ${channels.join(', ')}.`) : null,
        boost ? h('small', { class: 'returns' }, `Because it slipped past you, guests who carry it are about ${boost}x as likely to knock.`) : null);
    });

    const techs = techniqueRanking(p);
    const techList = techs.length
      ? h('ul', { class: 'plain' }, ...techs.map((t) => h('li', {}, h('b', {}, t.label), ` : asked ${t.asked} time${t.asked === 1 ? '' : 's'}, uncovered a clue ${t.revealed} time${t.revealed === 1 ? '' : 's'}.`)))
      : h('p', { class: 'empty' }, 'No questions asked yet.');

    const history = p.encounters.length
      ? h('ul', { class: 'plain history' }, ...[...p.encounters].reverse().slice(0, 20).map((e) =>
          h('li', { class: e.correct ? 'ok' : 'bad' },
            h('b', {}, `${e.name} `), `(night ${e.night}, ${e.truth === 'genuine' ? 'honest' : 'impostor'}): you chose ${e.decision}, ${e.correct ? 'rightly' : 'wrongly'}.`,
            e.missedClues.length ? h('small', {}, ` Missed clues: ${e.missedClues.join('; ')}.`) : null,
            e.memory ? h('small', { class: 'sent-by' }, ` The Manor remembered: ${e.memory}`) : null)))
      : h('p', { class: 'empty' }, 'No encounters yet.');

    const nights = p.nightLog.length
      ? h('ul', { class: 'plain' }, ...[...p.nightLog].reverse().map((r) => h('li', {}, `Night ${r.night}: ${ENDINGS[r.ending].title}, ${r.score} points, ${r.correct} of ${r.guests} judged correctly.`)))
      : h('p', { class: 'empty' }, 'No nights completed yet.');

    const reset = h('button', { class: 'chip danger', type: 'button' }, 'Erase this Grimoire');
    reset.addEventListener('click', () => {
      if (reset.dataset.armed !== '1') { reset.dataset.armed = '1'; reset.textContent = 'Click again to erase everything'; return; }
      this.progress = resetProgress(this.deps.store); this.grimoire(from);
    });
    const section = (title: string, body: Node, open = false) => h('details', { class: 'g-section', open }, h('summary', {}, title), body);
    const pageList = h('ul', { class: 'pages' }, ...pages);
    if (paper) pageList.style.setProperty('--page-art', `url(${JSON.stringify(paper)})`);

    this.mount('grimoire',
      h('main', { class: 'grimoire', dataset: { tier: String(tier) } },
        h('h1', { tabindex: '-1', 'data-focus': '' }, 'The Grimoire'),
        this.artwork(`grimoire_cover_${tier}`, 'grimoire-cover', 1200, 1600),
        h('p', { class: 'tagline' }, `${p.nights} night${p.nights === 1 ? '' : 's'} kept. Best: ${p.bestScore} points. Pages written: ${p.learned.length} of ${ids.length}.`),
        h('p', { class: 'endings' }, `Endings reached: Guardian ${p.endings.guardian}, Survivor ${p.endings.survivor}, Fallen ${p.endings.fallen}.`),
        h('p', { class: 'remember' + (hl ? ' haunting' : '') }, hl ? hl.line : w ? w.message : 'No weakness recorded yet. Play a night and the Manor will begin to learn you.'),
        section('How the Manor chooses your guests', h('ul', { class: 'plain' }, ...explainAdaptation(p, this.deps.scenarios).map((l) => h('li', {}, l))), true),
        section('Pages of tells', pageList, true),
        section('Your techniques', techList, true),
        section('Encounter history', history),
        section('Nights', nights),
        h('p', { class: 'fine' }, 'Everything here comes from your choices in this game and is kept only in this browser. It says nothing about you outside it.'),
        h('div', { class: 'title-actions' },
          h('button', { class: 'seal primary', type: 'button', on: { click: () => (from === 'end' && this.night ? this.end() : this.title()) } }, 'Close the Grimoire'), reset),
        this.sourceLink()));
  }
}
