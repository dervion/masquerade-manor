// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
// Generates docs/assets/AUDIO_MANIFEST.csv, SFX_MANIFEST.csv, GRAPHICS_MANIFEST.md and README.md from the authored content.
// Run: npm run manifests   (never edit the generated files by hand; change content or this script)
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'src/content/scenarios');
const scenarios = readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));
const voices = JSON.parse(readFileSync(join(root, 'src/content/voices.json'), 'utf8'));
const INTENTS = ['verify_identity', 'callback_official', 'question_urgency', 'ask_link_destination', 'ask_purpose', 'ask_payment_method', 'refuse_and_report', 'comply', 'smalltalk_other'];
const csv = (rows) => rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n') + '\n';
const out = (p, t) => { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), t); };

// ---------------- audio ----------------
const delivery = (mood, truth) => ({
  calm: 'even, controlled, unhurried',
  evasive: 'guarded, a little too smooth, deflecting',
  pressing: 'insistent, quickening, leaning in',
  angry: 'cold anger, clipped, menacing',
  warm: truth === 'impostor' ? 'over-bright, performing warmth, honeyed' : 'genuinely warm, relaxed, sincere',
}[mood] ?? 'natural');
const split = (arrival) => { const m = arrival.match(/^(.*?)\s*"(.*)"\s*$/s); return m ? { direction: m[1].trim(), speech: m[2].trim() } : { direction: '', speech: arrival }; };

const audio = [['character_id', 'line_id', 'dialogue', 'voice_characteristics', 'emotional_delivery', 'playback_event', 'expected_filename', 'priority', 'stage_direction_not_voiced']];
const acts = {
  dusk: 'Dusk. The candles are lit and the first guests arrive, still polite.',
  midnight: 'Midnight. The clock strikes twelve and the knocking grows bolder.',
  witching: 'The witching hour. The masks fit tighter now, and the lies are better made.',
  lastknock: 'The last knock. Something has waited all night for this door.',
};
const nv = voices.narrator.characteristics;
for (const [id, t] of Object.entries(acts)) audio.push(['narrator', `narrator.act.${id}`, t, nv, 'low, hushed, ominous, slow', `The night enters the act "${id}" (shown above the first guest of the act)`, `voice/narrator/act.${id}.mp3`, 1, '']);
const endings = {
  guardian: 'Dawn finds the Manor whole. Every candle burns, every window glows, and the last mask is a mask and nothing more. The doors stay closed against the dark, and open for the people who deserved it.',
  survivor: 'The Manor stands, scarred. Some candles are guttering and a cold draught lingers in the halls. It is still yours, and it will remember where the dark slipped in.',
  fallen: 'The last candle dies. The windows go black and the doors swing open on their own. Dawn will find the Manor empty of everything it was. Tomorrow night the knocking begins again.',
};
const endDelivery = { guardian: 'relieved, quietly triumphant, warm', survivor: 'weary, sober, resolute', fallen: 'hollow, sorrowful, fading to a whisper' };
for (const [id, t] of Object.entries(endings)) audio.push(['narrator', `narrator.ending.${id}`, t, nv, endDelivery[id], `The ${id} ending screen opens`, `voice/narrator/ending.${id}.mp3`, 1, '']);

let counts = { 1: 3 + 4, 2: 0, 3: 0 };
for (const s of scenarios) {
  const v = voices[s.guest.voice];
  const { direction, speech } = split(s.guest.arrival);
  audio.push([s.id, `${s.id}.arrival`, speech, `${v.name}: ${v.characteristics}`, delivery('calm', s.truth), `${s.guest.name} arrives at the door`, `voice/${s.id}/arrival.mp3`, 1, direction]);
  counts[1]++;
  for (const intent of INTENTS) {
    const r = s.responses[intent];
    r.lines.forEach((line, i) => {
      const key = intent === 'verify_identity' || intent === 'callback_official';
      const pr = i === 0 && key ? 2 : 3;
      counts[pr]++;
      audio.push([s.id, `${s.id}.${intent}-${i + 1}`, line, `${v.name}: ${v.characteristics}`, delivery(r.mood, s.truth), `Player asks "${intent}"${i > 0 ? ` again (reply ${i + 1} of ${r.lines.length})` : ''}`, `voice/${s.id}/${intent}-${i + 1}.mp3`, pr, '']);
    });
  }
  audio.push([s.id, `${s.id}.closing`, s.closing, nv, s.truth === 'impostor' ? 'low, ominous, a slow reveal' : 'soft, gentle, a small smile in the voice', `The mask comes off for ${s.guest.name} (reveal screen)`, `voice/${s.id}/closing.mp3`, 2, '']);
  counts[2]++;
}
out('docs/assets/AUDIO_MANIFEST.csv', csv(audio));

// ---------------- sfx ----------------
const sfx = [['sfx_id', 'description', 'playback_event', 'duration_seconds', 'loop', 'synthesized_fallback_in_game', 'expected_filename', 'priority']];
[
  ['knock_door', 'Three heavy knocks on old oak, a room tone of a stone hall', 'A guest arrives', 2, 'no', 'knock()', 1],
  ['door_creak', 'A long slow creak of a heavy hinge, then a soft latch', 'The arrival settles', 2.5, 'no', 'creak()', 1],
  ['clue_found', 'A small bright chime with a breath of reverb, like a glass bell', 'A clue is found', 0.8, 'no', 'clue()', 1],
  ['mask_crack', 'Porcelain and gilt cracking, a sharp snap with a delayed tinkle', 'The unmasking begins', 1.2, 'no', 'crack()', 1],
  ['mask_fall', 'Two halves of a mask falling on stone, one after the other', 'The mask halves fall away', 1.2, 'no', 'crack() tail', 1],
  ['reveal_ghoul_sting', 'A low dissonant sting with a wet exhale, then silence', 'An impostor is revealed', 2, 'no', 'bad()', 1],
  ['reveal_human_sigh', 'A soft human exhale and warm chime', 'An honest guest is revealed', 1.5, 'no', 'good()', 1],
  ['judgment_good', 'Three rising warm bell notes', 'The decision was right', 1.5, 'no', 'good()', 1],
  ['judgment_bad', 'A low detuned groan, like a struck cello string', 'The decision was wrong', 2, 'no', 'bad()', 1],
  ['candle_snuff', 'A single candle flame snuffed with a hiss and a falling tone', 'A candle is lost', 1.2, 'no', 'snuff()', 1],
  ['bell_act', 'A distant church bell, three strokes with long decay', 'A new act begins', 4, 'no', 'bell()', 1],
  ['heartbeat', 'A slow low heartbeat, two soft thumps', 'High tension (the witching hour and later)', 1.2, 'yes', 'thump()', 2],
  ['ambient_warm', 'A candlelit hall: soft crackle, distant clock tick, a sustained low chord', 'The Manor is warm', 60, 'yes', 'music (drone)', 1],
  ['ambient_uneasy', 'The same hall, slightly detuned, with a faint draught', 'The Manor is uneasy', 60, 'yes', 'music (drone)', 2],
  ['ambient_corrupt', 'Whispers beneath a dissonant drone, dripping water', 'The Manor is corrupted', 60, 'yes', 'music (drone)', 2],
  ['ambient_dark', 'A near-silent void, a distant low moan and rare knocks', 'The last candle has died', 60, 'yes', 'music (drone)', 2],
  ['clock_midnight', 'A grandfather clock striking twelve', 'The midnight act begins', 8, 'no', 'bell()', 2],
  ['wind_howl', 'Wind through a keyhole, rising and falling', 'The witching hour begins', 6, 'no', 'none', 3],
  ['footsteps', 'Slow footsteps on a wooden floor approaching a door', 'A guest approaches (optional prelude)', 3, 'no', 'none', 3],
  ['page_turn', 'A heavy parchment page turned', 'The Grimoire opens or a section opens', 1, 'no', 'none', 2],
  ['quill_scratch', 'A quill scratching a new line', 'A new Grimoire page is written', 1.2, 'no', 'none', 3],
  ['ui_seal_press', 'A wax seal pressed onto paper', 'The player presses Admit, Bar or Unmask', 0.6, 'no', 'none', 2],
  ['ui_click', 'A soft wooden tap', 'Move buttons and menu buttons', 0.2, 'no', 'none', 3],
  ['ending_guardian_theme', 'A warm, resolving cello and choir pad sunrise, about 20 seconds', 'The Guardian ending', 20, 'no', 'good()', 2],
  ['ending_survivor_theme', 'A subdued, unresolved strings theme with a lingering draught', 'The Survivor ending', 20, 'no', 'good()', 2],
  ['ending_fallen_theme', 'A hollow organ drone fading into wind and a closing door', 'The Fallen Manor ending', 20, 'no', 'bad()', 2],
].forEach(([id, d, ev, dur, loop, fb, pr]) => sfx.push([id, d, ev, dur, loop, fb, `sfx/${id}.mp3`, pr]));
out('docs/assets/SFX_MANIFEST.csv', csv(sfx));

// ---------------- graphics ----------------
const STYLE = 'Gothic Victorian masquerade, dark fantasy supernatural horror, candlelit interior, antique gold, deep burgundy, charcoal and parchment palette, painterly cinematic lighting, ornate details. No text, no logos, no watermarks, no real people, no copyrighted characters.';
const MASK = {
  colombina: 'an ornate half-face Colombina eye mask with side feather plumes',
  plague: 'a long-beaked plague-doctor mask with round glass lenses',
  gilded: 'a full-face gilded smiling mask with sparkling star motifs',
  porcelain: 'a full-face split porcelain mask, one half pale and one half coloured, with a painted tear',
  mirror: 'a full-face silver mirrored mask with fractured geometric slices',
};
const rows = [];
const g = (id, purpose, scene, prompt, dims, ratio, transp, file, anim, reuse, pr, fallback) => rows.push({ id, purpose, scene, prompt, dims, ratio, transp, file, anim, reuse, pr, fallback });
for (const [s, tone] of [['warm', 'warm amber candlelight, rich burgundy drapes, polished floor, welcoming'], ['uneasy', 'dimmer candles, long shadows, a faint cold draught, slightly desaturated'], ['corrupt', 'sickly teal light creeping in, cracked plaster, vines of shadow, most candles out'], ['dark', 'almost total darkness, a single dying ember, ghostly eyes in the shadows, cold black stone']])
  g(`stage_${s}`, `Door-hall backdrop when the Manor is "${s}"`, 'Grand manor entrance hall seen from inside, a tall arched double door centred, empty floor', `${STYLE} ${tone}. Wide interior of a gothic manor entrance hall with a tall arched oak door at the centre, leave the centre-lower area clear for a character, symmetrical, no people.`, '1600x1200', '4:3', 'opaque', `img/stage_${s}.webp`, 'static (fog and flicker are done in code)', 'Used for every guest; swapped by manor state', 1, 'Built-in CSS scene');
g('fx_cracks', 'Mask-crack overlay', 'Unmasking', `Glowing white-gold hairline cracks radiating from the centre of a face area across a transparent background, shattered-glass style, same canvas as the portraits. ${STYLE}`, '900x1200', '3:4', 'transparent', 'img/fx_cracks.webp', 'optional 8-frame sprite (growing cracks)', 'All guests', 1, 'Built-in SVG cracks');
for (let i = 1; i <= 3; i++) g(`face_ghoul_${i}`, `Impostor's true face, variant ${i}`, 'Unmasking', `Hooded cloaked bust, the mask removed, revealing a hollow gaunt ghoul face with glowing teal eyes, variant ${i}. Head centred at x=450, y=430, about 380 px wide, same framing as the guest portraits, transparent background. ${STYLE}`, '900x1200', '3:4', 'transparent', `img/face_ghoul_${i}.webp`, 'static', 'Chosen by hash of guest id; shared by all impostors', 1, 'Built-in SVG ghoul');
for (let i = 1; i <= 2; i++) g(`face_human_${i}`, `Honest guest's true face, variant ${i}`, 'Unmasking', `Hooded cloaked bust, mask removed, a warm, tired, kind human face, variant ${i}. Head centred at x=450, y=430, about 380 px wide, same framing as guest portraits, transparent background. ${STYLE}`, '900x1200', '3:4', 'transparent', `img/face_human_${i}.webp`, 'static', 'Shared by all honest guests', 1, 'Built-in SVG human face');
for (const [style, d] of Object.entries(MASK)) g(`portrait_style_${style}`, `Shared portrait for the ${style} mask style (used when a guest has no individual portrait)`, 'Guest at the door', `A hooded, cloaked figure in a gothic Victorian masquerade wearing ${d}. Bust portrait, head centred at x=450, y=430, about 380 px wide, facing the viewer, candlelit, transparent background. Neutral cloak colour (will not be recoloured). ${STYLE}`, '900x1200', '3:4', 'transparent', `img/portrait_style_${style}.webp`, 'static', 'Fallback for every guest of this mask style', 1, 'Built-in SVG figure');
for (const e of [['guardian', 'dawn light flooding through every window, warm gold sky, the great doors closed and gleaming'], ['survivor', 'grey dawn, some windows lit and some dark, cracked stone, a lingering cold draught'], ['fallen', 'blood-red night sky, all windows black with glowing teal eyes inside, the great doors flung open onto darkness']])
  g(`ending_${e[0]}`, `Ending illustration: ${e[0]}`, 'Exterior of the manor', `${STYLE} The exterior of a gothic manor at the end of a long night: ${e[1]}. Wide cinematic composition.`, '1440x960', '3:2', 'opaque', `img/ending_${e[0]}.webp`, 'static', 'One per ending', 1, 'Built-in SVG ending scene');
for (const s of scenarios) g(`portrait_${s.id}`, `Individual portrait of ${s.guest.name}`, `${s.guest.name}, ${s.guest.title}`, `A hooded, cloaked figure in a gothic Victorian masquerade wearing ${MASK[s.guest.maskStyle]}. Colour accents: ${s.guest.primary} with ${s.guest.accent} trim. Character: ${s.guest.name}, ${s.guest.title}; ${s.truth === 'impostor' ? 'a polished, slightly too-perfect presence, a hint of something wrong' : 'an ordinary, approachable presence despite the costume'}. Bust portrait, head centred at x=450, y=430, about 380 px wide, facing the viewer, candlelit, transparent background. ${STYLE}`, '900x1200', '3:4', 'transparent', `img/portrait_${s.id}.webp`, 'static', 'One guest', 2, `portrait_style_${s.guest.maskStyle}`);
g('title_key_art', 'Title-screen key art', 'Manor door at night with a single hand knocking', `${STYLE} A towering gothic manor door lit by a single lantern, fog on the ground, an ornate gold mask resting on the door knocker. Leave the top third calm for the title.`, '1920x1080', '16:9', 'opaque', 'img/title_key_art.webp', 'static', 'Title and end screens', 2, 'Built-in gradient');
g('logo_wordmark', 'Game wordmark', 'Title', `Gold gothic serif wordmark reading "Masquerade Manor" with a small mask ornament above, engraved metal look, transparent background. ${STYLE}`, '1600x400', '4:1', 'transparent', 'img/logo_wordmark.webp', 'static', 'Title screen', 3, 'Text title');
for (let t = 0; t <= 3; t++) g(`grimoire_cover_${t}`, `Grimoire cover, tier ${t}`, 'Grimoire', `A leather-bound occult journal cover, ${['plain worn leather, no ornament', 'faint gold corner pieces', 'rich gold filigree and a clasp', 'full gilt filigree, glowing runes and a jewelled clasp'][t]}. ${STYLE}`, '1200x1600', '3:4', 'opaque', `img/grimoire_cover_${t}.webp`, 'static', 'Grimoire header by progress tier', 3, 'CSS border tiers');
g('grimoire_page', 'Parchment page texture (tileable)', 'Grimoire pages', `Aged parchment paper texture, seamless tileable, subtle stains, no text. ${STYLE}`, '1024x1024', '1:1', 'opaque', 'img/grimoire_page.webp', 'static', 'Tell page cards', 3, 'CSS gradient');
for (const [id, d] of [['admit', 'a green wax seal pressed with an open door sigil'], ['bar', 'a burgundy wax seal pressed with a barred door sigil'], ['unmask', 'a violet wax seal pressed with a cracked mask sigil']])
  g(`ui_seal_${id}`, `Decision button seal: ${id}`, 'Decision buttons', `${d}, centred, on a transparent background. ${STYLE}`, '256x256', '1:1', 'transparent', `img/ui_seal_${id}.webp`, 'static', 'Decision buttons', 3, 'CSS wax-seal gradient');

const pr = { 1: 'P1 essential', 2: 'P2 important', 3: 'P3 nice to have' };
let md = `# Graphics manifest (generated)

Generated by \`npm run manifests\` from the authored content. Do not hand-edit. ${rows.length} assets.

## Art direction
${STYLE}

Palette: antique gold #d7a84a, deep burgundy #5a1230, charcoal #0b0711 / #1a0f24, parchment #efe3cc, candle amber #ffb347, ghost teal #7ff5d6 (reveals only).
Framing for all figure art: 900x1200, head centred at x=450, y=430, about 380 px wide. The game layers faces, portraits and cracks on the same canvas, so alignment matters more than detail.

## How assets are used
- Drop files in \`public/assets/img/\` with the exact filenames below, then run \`npm run assets:manifest\`. The game picks up whatever exists and falls back to the built-in SVG art for anything missing.
- Portrait lookup order: \`portrait_<scenario id>\`, then \`portrait_style_<mask style>\`, then the built-in SVG figure.
- Manor state (\`warm\`, \`uneasy\`, \`corrupt\`, \`dark\`) selects the \`stage_*\` backdrop and drives lighting and fog in code.
- Format: WebP (PNG accepted), transparent where listed, under 250 KB each where possible.
- Record every asset in docs/assets/PROVENANCE.csv before it goes in the public repository.

## Priorities
- **P1 (${rows.filter((r) => r.pr === 1).length}):** reusable core. Backdrops, cracks, faces, five shared portraits, three endings. This alone gives a complete, consistent look.
- **P2 (${rows.filter((r) => r.pr === 2).length}):** one portrait per guest, plus title art.
- **P3 (${rows.filter((r) => r.pr === 3).length}):** wordmark, Grimoire cover tiers, page texture, seals.

## Assets
`;
for (const p of [1, 2, 3]) {
  md += `\n### ${pr[p]}\n\n`;
  for (const r of rows.filter((x) => x.pr === p)) {
    md += `#### \`${r.id}\`\n- Purpose: ${r.purpose}\n- Scene or character: ${r.scene}\n- Prompt: ${r.prompt}\n- Dimensions: ${r.dims} (${r.ratio}), ${r.transp}\n- Filename: \`public/assets/${r.file}\`\n- Animation: ${r.anim}\n- Reuse: ${r.reuse}\n- Fallback: ${r.fallback}\n\n`;
  }
}
out('docs/assets/GRAPHICS_MANIFEST.md', md);

// ---------------- machine-readable spec (mirror of the three manifests, read by the intake utility) ----------------
const spec = {
  version: 1,
  graphics: rows.map((r) => { const [w, h] = r.dims.split('x').map(Number); return { id: r.id, file: `public/assets/${r.file}`, width: w, height: h, transparent: r.transp === 'transparent', priority: r.pr }; }),
  voice: audio.slice(1).map((r) => ({ lineId: r[1], file: `public/assets/${r[6]}`, text: r[2], priority: Number(r[7]) })),
  sfx: sfx.slice(1).map((r) => ({ id: r[0], file: `public/assets/${r[6]}`, durationSeconds: Number(r[3]), loop: r[4] === 'yes', priority: Number(r[7]) })),
  // The original soundtrack, rendered by `node scripts/render-soundtrack.mjs --release` (not generated by a service).
  // Each file is 50 s: a 48 s loop with 1 s of wrap-around padding each side (loopStart 1, loopEnd 49).
  music: ['warm', 'uneasy', 'corrupt', 'dark'].flatMap((st) => ['ogg', 'mp3'].map((ext) => ({ id: `manor_${st}`, file: `public/assets/music/manor_${st}.${ext}`, format: ext, durationSeconds: 50, loopStart: 1, loopEnd: 49 }))),
};
out('docs/assets/asset-spec.json', JSON.stringify(spec, null, 1) + '\n');

// ---------------- readme ----------------
const lines = audio.length - 1;
let rd = `# Asset production pipeline (generated)

Generated by \`npm run manifests\`. The game runs fully with none of these assets (built-in SVG art and synthesized sound). Assets are optional upgrades, never dependencies.

| File | What it is |
|---|---|
| GRAPHICS_MANIFEST.md | ${rows.length} image assets with prompts, sizes, filenames and fallbacks |
| AUDIO_MANIFEST.csv | ${lines} voice lines with exact dialogue, voice, delivery, trigger and filename |
| SFX_MANIFEST.csv | ${sfx.length - 1} sound effects and loops |
| (soundtrack) | 4 original state loops in \`public/assets/music/\`, rendered by \`node scripts/render-soundtrack.mjs --release\` (Opus and MP3) |
| PROVENANCE.csv | Rights register. Every external asset needs a row before public release |

## Voice cast (${Object.keys(voices).length} voices)
| Voice id | Name | Characteristics |
|---|---|---|
${Object.entries(voices).map(([k, v]) => `| ${k} | ${v.name} | ${v.characteristics} |`).join('\n')}

## Voice priorities
P1: ${counts[1]} lines (guest arrivals, act intros, endings). P2: ${counts[2]} lines (clue-bearing answers, verification answers, closing lines). P3: ${counts[3]} lines (the rest). Start with P1: it covers every guest's first impression.
The \`dialogue\` column is exactly what to voice. For arrival lines the stage direction before the quotation is shown on screen only and is listed in \`stage_direction_not_voiced\`.

## Installing generated files
1. Put images in \`public/assets/img/\`, voice in \`public/assets/voice/<scenario id>/<name>.mp3\` and effects in \`public/assets/sfx/\`, using the filenames in the manifests.
2. Run \`npm run assets:manifest\`. It writes \`public/assets/manifest.json\` listing what exists.
3. Narration is a player setting (off by default). The dialogue is always shown as text, so every line has a caption.
4. Add the provenance rows, then re-run the tests.
`;
out('docs/assets/README.md', rd);
console.log(`graphics: ${rows.length}, voice lines: ${lines} (P1 ${counts[1]}, P2 ${counts[2]}, P3 ${counts[3]}), sfx: ${sfx.length - 1}`);
