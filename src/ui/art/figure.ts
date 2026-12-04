// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import type { MaskStyle, Scenario } from '../../domain/scenario';
import { esc } from '../dom';

const INK = '#0a0510';

function maskArt(style: MaskStyle, p: string, a: string): string {
  switch (style) {
    case 'colombina':
      return `
        <path d="M30 60 Q52 74 70 98 L62 112 Q40 96 30 60Z" fill="${a}" opacity=".9"/>
        <path d="M210 60 Q188 74 170 98 L178 112 Q200 96 210 60Z" fill="${a}" opacity=".9"/>
        <path d="M62 112 Q76 84 120 90 Q164 84 178 112 Q164 138 142 128 Q120 120 98 128 Q76 138 62 112Z" fill="${p}" stroke="${a}" stroke-width="3"/>
        <ellipse cx="96" cy="110" rx="14" ry="8" fill="${INK}"/><ellipse cx="144" cy="110" rx="14" ry="8" fill="${INK}"/>
        <path d="M80 98 Q120 80 160 98" stroke="${a}" stroke-width="2" fill="none"/>
        <circle cx="70" cy="112" r="3" fill="${a}"/><circle cx="170" cy="112" r="3" fill="${a}"/><circle cx="120" cy="96" r="4" fill="${a}"/>`;
    case 'plague':
      return `
        <path d="M70 100 Q72 54 120 52 Q168 54 170 100 Q168 132 120 138 Q72 132 70 100Z" fill="#2b2230" stroke="${a}" stroke-width="2"/>
        <circle cx="98" cy="104" r="16" fill="${INK}" stroke="${a}" stroke-width="4"/><circle cx="142" cy="104" r="16" fill="${INK}" stroke="${a}" stroke-width="4"/>
        <circle cx="98" cy="104" r="9" fill="${p}" opacity=".7"/><circle cx="142" cy="104" r="9" fill="${p}" opacity=".7"/>
        <circle cx="94" cy="100" r="3" fill="#fff" opacity=".8"/><circle cx="138" cy="100" r="3" fill="#fff" opacity=".8"/>
        <path d="M106 120 Q120 108 134 120 L125 198 Q120 208 115 198Z" fill="${p}" stroke="${a}" stroke-width="2"/>
        <path d="M120 120 L120 202" stroke="${a}" stroke-width="1.5" opacity=".6"/>`;
    case 'gilded':
      return `
        <path d="M120 54 Q176 58 176 118 Q176 178 120 190 Q64 178 64 118 Q64 58 120 54Z" fill="${p}" stroke="${a}" stroke-width="3"/>
        <path d="M82 70 Q120 58 158 70" stroke="${a}" stroke-width="2" fill="none" opacity=".8"/>
        <path d="M84 108 Q98 94 112 108" stroke="${INK}" stroke-width="5" fill="none" stroke-linecap="round"/>
        <path d="M128 108 Q142 94 156 108" stroke="${INK}" stroke-width="5" fill="none" stroke-linecap="round"/>
        <path d="M92 144 Q120 170 148 144" stroke="#7a1d2a" stroke-width="5" fill="none" stroke-linecap="round"/>
        <circle cx="82" cy="132" r="9" fill="#e0707a" opacity=".35"/><circle cx="158" cy="132" r="9" fill="#e0707a" opacity=".35"/>
        <path d="M70 76 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3z" fill="${a}"/><path d="M172 96 l2 6 6 2 -6 2 -2 6 -2 -6 -6 -2 6 -2z" fill="${a}"/>`;
    case 'porcelain':
      return `
        <path d="M120 54 Q176 58 176 118 Q176 178 120 190 Q64 178 64 118 Q64 58 120 54Z" fill="#efe6d6" stroke="${a}" stroke-width="3"/>
        <path d="M120 54 Q176 58 176 118 Q176 178 120 190Z" fill="${p}" opacity=".85"/>
        <path d="M82 112 Q96 122 110 112" stroke="${INK}" stroke-width="4" fill="none" stroke-linecap="round"/>
        <path d="M130 112 Q144 122 158 112" stroke="${a}" stroke-width="4" fill="none" stroke-linecap="round"/>
        <path d="M94 124 q-5 14 0 24" stroke="#3b5a8c" stroke-width="3" fill="none" stroke-linecap="round"/>
        <path d="M108 154 Q120 162 132 154" stroke="#a02b3a" stroke-width="5" fill="none" stroke-linecap="round"/>
        <path d="M120 54 L120 190" stroke="${a}" stroke-width="1.5" opacity=".7"/>`;
    case 'mirror':
      return `
        <path d="M120 54 Q176 58 176 118 Q176 178 120 190 Q64 178 64 118 Q64 58 120 54Z" fill="#b9c2cc" stroke="${a}" stroke-width="3"/>
        <path d="M120 54 Q176 58 176 118 Q176 178 120 190Z" fill="#ffffff" opacity=".25"/>
        <rect x="64" y="92" width="112" height="9" fill="${p}" opacity=".55" transform="translate(8 0)"/>
        <rect x="64" y="136" width="112" height="7" fill="${a}" opacity=".5" transform="translate(-9 0)"/>
        <path d="M84 112 l14 -9 14 9 -14 9z" fill="${INK}"/><path d="M128 112 l14 -9 14 9 -14 9z" fill="${INK}"/>
        <path d="M92 152 L148 152" stroke="${INK}" stroke-width="3"/>
        <path d="M120 54 L120 190" stroke="${a}" stroke-width="1" opacity=".6"/>`;
  }
}

const GHOUL = `
  <path d="M120 52 Q172 56 172 116 Q172 168 140 190 L100 190 Q68 168 68 116 Q68 56 120 52Z" fill="url(#ghoul)"/>
  <ellipse cx="98" cy="108" rx="16" ry="20" fill="${INK}"/><ellipse cx="142" cy="108" rx="16" ry="20" fill="${INK}"/>
  <circle class="glow" cx="98" cy="110" r="5" fill="#7ff5d6"/><circle class="glow" cx="142" cy="110" r="5" fill="#7ff5d6"/>
  <path d="M114 134 l6 14 6 -14" stroke="${INK}" stroke-width="3" fill="none"/>
  <path d="M86 160 L96 150 L106 162 L116 150 L126 162 L136 150 L146 162 L156 152" stroke="${INK}" stroke-width="4" fill="none" stroke-linejoin="round"/>
  <path d="M76 132 Q84 150 80 168 M164 132 Q156 150 160 168" stroke="#5f7a6b" stroke-width="3" fill="none" opacity=".6"/>`;

const HUMAN = `
  <path d="M120 52 Q172 56 172 116 Q172 168 140 190 L100 190 Q68 168 68 116 Q68 56 120 52Z" fill="#e8be96"/>
  <path d="M68 100 Q80 54 120 52 Q160 54 172 100 Q150 76 120 76 Q90 76 68 100Z" fill="#5b3a2b"/>
  <circle cx="98" cy="112" r="5" fill="#2a1a14"/><circle cx="142" cy="112" r="5" fill="#2a1a14"/>
  <path d="M86 98 Q98 92 110 98 M130 98 Q142 92 154 98" stroke="#5b3a2b" stroke-width="3" fill="none" stroke-linecap="round"/>
  <path d="M100 152 Q120 170 140 152" stroke="#a5493a" stroke-width="4" fill="none" stroke-linecap="round"/>
  <circle cx="84" cy="136" r="9" fill="#e38c85" opacity=".45"/><circle cx="156" cy="136" r="9" fill="#e38c85" opacity=".45"/>
  <circle cx="150" cy="150" r="2.5" fill="#6b4a38" opacity=".7"/>`;

const SHADOW = `
  <path d="M120 52 Q172 56 172 116 Q172 168 140 190 L100 190 Q68 168 68 116 Q68 56 120 52Z" fill="#1d1426"/>
  <path d="M104 160 Q120 170 136 160" stroke="#5a2a3a" stroke-width="4" fill="none" stroke-linecap="round"/>`;

let counter = 0;

export const maskCrackStrokes = `<g class="cracks" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round">
  <path pathLength="1" d="M120 54 L112 92 L127 118 L110 150 L122 190"/>
  <path pathLength="1" d="M127 118 L150 126 M112 92 L92 84 M110 150 L90 158"/>
</g>`;

/** SVG figure of a cloaked guest. `.revealing` / `.revealed` classes on a parent drive the mask-crack animation. */
export function figureSvg(s: Scenario): string {
  const uid = `f${++counter}`;
  const { primary: p, accent: a, maskStyle } = s.guest;
  const fullFace = maskStyle !== 'colombina';
  return `
  <svg class="figure" viewBox="0 0 240 320" role="img" aria-label="${esc(s.guest.name)}, wearing a ${maskStyle} mask">
    <defs>
      <linearGradient id="cloak-${uid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p}"/><stop offset="1" stop-color="#0a0510"/></linearGradient>
      <radialGradient id="ghoul-${uid}" cx=".5" cy=".4" r=".7"><stop offset="0" stop-color="#b9cdbf"/><stop offset="1" stop-color="#6d8577"/></radialGradient>
      <clipPath id="cl-${uid}"><rect x="0" y="0" width="120" height="320"/></clipPath>
      <clipPath id="cr-${uid}"><rect x="120" y="0" width="120" height="320"/></clipPath>
      <g id="mask-${uid}">${maskArt(maskStyle, p, a)}</g>
    </defs>
    <path d="M14 320 L40 196 Q62 152 120 150 Q178 152 200 196 L226 320Z" fill="url(#cloak-${uid})"/>
    <path d="M70 168 Q120 196 170 168 L164 150 Q120 170 76 150Z" fill="${a}" opacity=".75"/>
    <path d="M56 134 Q56 36 120 34 Q184 36 184 134 Q176 172 120 176 Q64 172 56 134Z" fill="#150c1c"/>
    <g class="face-shadow" ${fullFace ? 'opacity="0"' : ''}>${SHADOW}</g>
    <g class="true-face">${s.truth === 'impostor' ? GHOUL.replace('url(#ghoul)', `url(#ghoul-${uid})`) : HUMAN}</g>
    <g class="mask mask-l" clip-path="url(#cl-${uid})"><use href="#mask-${uid}"/></g>
    <g class="mask mask-r" clip-path="url(#cr-${uid})"><use href="#mask-${uid}"/></g>
    ${maskCrackStrokes}
  </svg>`;
}
