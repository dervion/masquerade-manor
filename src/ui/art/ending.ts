// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import type { Ending } from '../../domain/endings';

/** Built-in ending illustrations (SVG). Replaced by generated art when `ending_<id>` exists in the asset manifest. */
export function endingScene(e: Ending): string {
  const sky = e === 'guardian' ? ['#2a1738', '#e0a43d'] : e === 'survivor' ? ['#1a1626', '#6b5b7a'] : ['#0b0711', '#3c0f25'];
  const window = (x: number, y: number, i: number) => {
    const lit = e === 'guardian' || (e === 'survivor' && i % 2 === 0);
    if (lit) return `<rect x="${x}" y="${y}" width="16" height="26" rx="8" fill="#ffb347"><animate attributeName="opacity" values="1;.7;1" dur="${2 + (i % 3) * 0.6}s" repeatCount="indefinite"/></rect>`;
    if (e === 'fallen') return `<rect x="${x}" y="${y}" width="16" height="26" rx="8" fill="#050309"/><circle cx="${x + 5}" cy="${y + 12}" r="2" fill="#7ff5d6"/><circle cx="${x + 11}" cy="${y + 12}" r="2" fill="#7ff5d6"/>`;
    return `<rect x="${x}" y="${y}" width="16" height="26" rx="8" fill="#1b1220"/>`;
  };
  const wins = [[110, 140], [150, 140], [210, 140], [250, 140], [130, 90], [230, 90], [180, 60], [100, 190], [260, 190]]
    .map(([x, y], i) => window(x, y, i)).join('');
  const crack = e === 'survivor' ? '<path d="M150 260 L160 220 L148 190 L166 150" stroke="#0b0711" stroke-width="3" fill="none"/>' : e === 'fallen' ? '<path d="M120 270 L135 210 L118 170 L140 120 M250 270 L240 200 L260 150" stroke="#000" stroke-width="4" fill="none"/>' : '';
  const sun = e === 'guardian' ? '<circle cx="180" cy="250" r="90" fill="#ffd27a" opacity=".5"/><circle cx="180" cy="250" r="50" fill="#fff1b8" opacity=".6"/>' : '';
  const door = e === 'fallen' ? '<path d="M165 300 V250 a15 15 0 0 1 30 0 V300Z" fill="#000"/><path d="M165 300 L150 310 L210 310 L195 300Z" fill="#3c0f25"/>' : '<path d="M165 300 V250 a15 15 0 0 1 30 0 V300Z" fill="#1b0f14" stroke="#d7a84a" stroke-width="2"/>';
  return `<svg viewBox="0 0 360 320" class="ending-svg" aria-hidden="true">
    <defs><linearGradient id="sky-${e}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient></defs>
    <rect width="360" height="320" fill="url(#sky-${e})"/>${sun}
    ${e === 'fallen' ? '<circle cx="300" cy="50" r="22" fill="#c43a4a" opacity=".6"/>' : '<circle cx="300" cy="50" r="18" fill="#efe3cc" opacity=".8"/>'}
    <path d="M60 300 V150 L100 150 V110 L130 110 V60 L180 30 L230 60 V110 L260 110 V150 L300 150 V300Z" fill="#0d0713" stroke="#2a1738" stroke-width="2"/>
    <path d="M150 60 L180 30 L210 60Z" fill="#150c1c"/>
    ${wins}${crack}${door}
    <rect y="300" width="360" height="20" fill="#07040b"/>
  </svg>`;
}
