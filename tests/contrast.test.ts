// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/styles/manor.css', import.meta.url), 'utf8');
const v = (name: string): string => { const m = css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`)); if (!m) throw new Error(`missing --${name}`); return m[1]; };
const lum = (hex: string): number => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a: string, b: string): number => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

describe('contrast (WCAG AA, computed from the stylesheet colours)', () => {
  const pairs: [string, string, string, number][] = [
    ['body text on the page', v('bone'), v('ink'), 4.5],
    ['muted text on the page', v('mute'), v('ink'), 4.5],
    ['muted text on panels', v('mute'), '#1a0f24', 4.5],
    ['headings on the page', v('gold2'), v('ink'), 4.5],
    ['candle-coloured notices on panels', v('candle'), '#1a0f24', 4.5],
    ['body text on panels', v('bone'), '#1a0f24', 4.5],
    ['parchment text', '#2b1a10', '#dcc79b', 4.5],
    ['parchment headings', '#6b3a1c', '#f2e3c2', 4.5],
    ['parchment hints and labels (lightest parchment)', '#4a3019', '#f2e3c2', 4.5],
    ['parchment hints and labels (darkest parchment)', '#4a3019', '#c9b07f', 4.5],
    ['gold button text', '#1b0f05', '#d7a84a', 4.5],
    ['primary seal text', '#1b0f05', '#e0a43d', 4.5],
    ['wine seal text', '#fff3df', '#4a0f27', 4.5],
    ['danger text on panels', '#ffb7bf', '#1a0f24', 4.5],
    ['good headline on panels', v('ok'), '#1a0f24', 4.5],
    ['bad headline on panels', '#ff8f9c', '#1a0f24', 4.5],
  ];
  it.each(pairs)('%s', (_n, fg, bg, min) => expect(ratio(fg, bg)).toBeGreaterThanOrEqual(min));

  it('removes animation under reduced motion', () => {
    expect(css).toMatch(/\[data-motion="reduced"\] \*[\s\S]*animation: none !important/);
  });
  it('declares visible keyboard focus', () => {
    expect(css).toMatch(/:focus-visible\s*\{[^}]*outline:\s*3px/);
  });
});
