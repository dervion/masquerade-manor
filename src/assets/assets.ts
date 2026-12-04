// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import type { MaskStyle } from '../domain/scenario';

/**
 * Optional externally produced assets, found through public/assets/manifest.json.
 * Everything here is optional: a missing manifest or file silently falls back to built-in SVG art and
 * synthesized sound. See docs/assets/ for what each id is and docs/assets/PROVENANCE.csv for rights.
 */
export interface AssetManifest {
  version: 1;
  essential?: string[];
  images?: Record<string, string>;
  voice?: Record<string, string>;
  sfx?: Record<string, string>;
  /** Legacy (before 2026-12-03): openly licensed replacements in a separate folder. Read as a fallback only. */
  sfxPublic?: Record<string, string>;
  /** The original soundtrack, keyed by file name with format: `manor_warm.ogg`, `manor_warm.mp3`. */
  music?: Record<string, string>;
  /** Optional atmospheric video loops (title doorway and ending scenes), keyed by id. */
  video?: Record<string, string>;
}

/** A soundtrack file and its MIME type, in order of preference. */
export interface MusicSource { url: string; type: string }
const MUSIC_TYPES: [string, string][] = [['ogg', 'audio/ogg; codecs=opus'], ['mp3', 'audio/mpeg']];

export function parseManifest(json: unknown): AssetManifest {
  const empty: AssetManifest = { version: 1 };
  if (typeof json !== 'object' || json === null) return empty;
  const o = json as Record<string, unknown>;
  if (o.version !== 1) return empty;
  const map = (v: unknown): Record<string, string> => {
    const out: Record<string, string> = {};
    if (typeof v === 'object' && v !== null) for (const [k, p] of Object.entries(v)) if (typeof p === 'string' && p.startsWith('/assets/') && !p.includes('..')) out[k] = p;
    return out;
  };
  return { version: 1, essential: Array.isArray(o.essential) ? o.essential.filter((x): x is string => typeof x === 'string') : [], images: map(o.images), voice: map(o.voice), sfx: map(o.sfx), sfxPublic: map(o.sfxPublic), music: map(o.music), video: map(o.video) };
}

export class Assets {
  private m: AssetManifest = { version: 1 };

  async load(fetchImpl: typeof fetch = (...a) => fetch(...a)): Promise<void> {
    try {
      const r = await fetchImpl('/assets/manifest.json', { cache: 'no-cache' });
      if (r.ok) this.m = parseManifest(await r.json());
    } catch { /* no manifest: built-in art and synthesized sound */ }
  }

  use(m: AssetManifest): void { this.m = m; }
  image(id: string): string | undefined { return this.m.images?.[id]; }
  video(id: string): string | undefined { return this.m.video?.[id]; }
  voice(lineId: string): string | undefined { return this.m.voice?.[lineId]; }
  /** Recorded effect for an id (the openly licensed set in public/assets/sfx/), or undefined for the synthesized fallback. */
  sfx(id: string): string | undefined { return this.m.sfx?.[id] ?? this.m.sfxPublic?.[id]; }
  /** Soundtrack files for an id (Opus first, then MP3); the player skips types the browser cannot play. Same in every build. */
  music(id: string): MusicSource[] {
    const out: MusicSource[] = [];
    for (const [ext, type] of MUSIC_TYPES) { const url = this.m.music?.[`${id}.${ext}`]; if (url) out.push({ url, type }); }
    return out;
  }

  /** Per-guest portrait, then a shared portrait for the mask style, else undefined (use the SVG figure). */
  portrait(scenarioId: string, style: MaskStyle): string | undefined {
    return this.image(`portrait_${scenarioId}`) ?? this.image(`portrait_style_${style}`);
  }

  /** Warm the browser cache without competing with the visible artwork. */
  preloadEssential(): void {
    for (const id of this.m.essential ?? []) {
      const url = this.image(id);
      if (url && typeof Image !== 'undefined') {
        const i = new Image();
        i.decoding = 'async';
        i.fetchPriority = 'low';
        i.src = url;
      }
    }
  }
}
