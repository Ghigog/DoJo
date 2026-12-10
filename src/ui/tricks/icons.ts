import type { Band, BailId, ComboId, TrickId } from '../../game/tricks/catalog';

/**
 * Trick, combo and bail icons, redrawn after Dylan's icon sheet ("DoJo tricks" canvas): flat
 * token colours with ink lines, cut out as die-cut stickers (ink line, card-white ring, ink edge
 * and a hard ink shadow). The sticker cut is an SVG filter, so every icon gets the same edge.
 * Pure strings, no DOM, so tests and the demo can use them directly.
 */
export type IconId = TrickId | ComboId | BailId;

const INK = 'currentColor';
const W = 2.4;
// Tokens go in style: CSS variables don't resolve in SVG presentation attributes.
const f = (token: string) => `style="fill:var(--${token})" stroke="${INK}" stroke-width="${W}" stroke-linejoin="round"`;
const ln = `fill="none" stroke="${INK}" stroke-width="${W}" stroke-linecap="round" stroke-linejoin="round"`;
const lnc = (token: string, w = W) => `fill="none" style="stroke:var(--${token})" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;
const ink = `fill="${INK}"`;
const card = `style="fill:var(--color-card)"`;
const rot = (deg: number, x: number, y: number, body: string) => `<g transform="rotate(${deg} ${x} ${y})">${body}</g>`;

// Shared pieces.
const speed = (x: number, y: number) =>
  `<rect x="${x}" y="${y}" width="10" height="3.4" rx="1.7" ${f('color-card')}/><rect x="${x - 1}" y="${y + 5.5}" width="8" height="3.4" rx="1.7" ${f('color-card')}/>`;
const skateboard = speed(6, 8) +
  rot(-18, 25, 25, `<rect x="8" y="20" width="34" height="8" rx="4" ${f('color-tool-crossfader')}/>` +
    `<circle cx="16" cy="32.5" r="3.6" ${f('color-tool-volume')}/><circle cx="34" cy="32.5" r="3.6" ${f('color-tool-volume')}/>`);
const up = (x: number, y: number) => `<path d="M${x - 3} ${y + 2.5}l3-3 3 3" ${ln}/>`;
const down = (x: number, y: number) => `<path d="M${x - 3} ${y - 1.5}l3 3 3-3" ${ln}/>`;
const drum = (x: number, top: number, w: number, bottom: number, token: string) =>
  `<path d="M${x} ${top}v${bottom - top}a${w / 2} 2.6 0 0 0 ${w} 0V${top}" ${f(token)}/><ellipse cx="${x + w / 2}" cy="${top}" rx="${w / 2}" ry="2.6" ${f(token)}/>`;
const stand = (x: number, from: number, to: number, foot: number) => `<path d="M${x} ${from}V${to}M${x - foot} ${to}h${foot * 2}" ${ln}/>`;
const drop = (x: number, y: number, s: number, token = 'color-tool-cue') =>
  `<path d="M${x} ${y}c${3.5 * s} ${5 * s} ${8 * s} ${9 * s} ${8 * s} ${14 * s}a${8 * s} ${8 * s} 0 0 1-${16 * s} 0c0-${5 * s} ${4.5 * s}-${9 * s} ${8 * s}-${14 * s}z" ${f(token)}/>` +
  `<path d="M${x - 4.2 * s} ${y + 14 * s}q0 ${3 * s} ${2.2 * s} ${4.2 * s}" fill="none" style="stroke:var(--color-card)" stroke-width="${1.8 * s}" stroke-linecap="round"/>`;
const base = (x1: number, x2: number, y: number) => `<rect x="${x1}" y="${y}" width="${x2 - x1}" height="3.6" rx="1.8" ${f('color-card')}/>`;
const tree = (x: number, y: number, h: number, token: string) =>
  `<path d="M${x} ${y}l${h * 0.28} ${h * 0.38}h-${h * 0.12}l${h * 0.22} ${h * 0.34}h-${h * 0.76}l${h * 0.22}-${h * 0.34}h-${h * 0.12}z" style="fill:var(--${token})"/>` +
  `<path d="M${x} ${y + h * 0.7}v${h * 0.26}" ${lnc(token, 2)}/>`;

const SWOP: Record<Band, string> = {
  // Kick drums: a tall blue one coming up, a short red one going down.
  low: up(16, 6) + drum(9, 13, 14, 40, 'color-tool-tempo') + down(33, 18) + drum(26.5, 25, 13, 40, 'color-tool-crossfader'),
  // Snares on stands.
  mid: up(15, 5) + stand(15, 18, 41, 4.5) + drum(7.5, 11, 15, 17, 'color-tool-tempo') +
    down(33, 18) + stand(33, 30, 41, 4) + drum(26.5, 24, 13, 29, 'color-tool-crossfader'),
  // Cymbals on stands.
  high: up(15, 5) + stand(15, 14, 41, 4.5) + `<ellipse cx="15" cy="12" rx="9.5" ry="3" ${f('color-tool-tempo')}/>` +
    down(33, 18) + stand(33, 28, 41, 4) + `<ellipse cx="33" cy="26" rx="7.5" ry="2.6" ${f('color-tool-crossfader')}/>`,
};

const BODIES: Record<Exclude<IconId, 'swop' | 'the-blend'>, string> = {
  // Fader ride: a skateboard with speed lines.
  raida: skateboard,
  // Long blend: a blender, pink mix in the jar, red base.
  blenda: `<rect x="11" y="5" width="26" height="5" rx="1.5" ${f('color-ink')}/>` +
    `<path d="M13 10h22l-3 17H16z" ${f('color-card')}/><path d="M14.4 17.5q5-3 9.6 0t9.6-.5L32 27H16z" ${f('color-tool-eq')}/>` +
    `<path d="M16 27h16l4 14H12z" ${f('color-tool-crossfader')}/><circle cx="24" cy="34" r="3" ${f('color-tool-volume')}/>`,
  // Drop-in from the cue: a green drop landing with a splash.
  drop: drop(24, 5, 1.55) + `<path d="M10 40q3-4 8-2M38 40q-3-4-8-2" ${ln}/>` + base(9, 39, 40),
  // Quick cut: a yellow cat's face across a red cut.
  kat: rot(-40, 24, 24, `<rect x="2" y="21" width="44" height="6" ${f('color-tool-crossfader')}/>`) +
    `<path d="M12 9l7 7h10l7-7 1 15a13 12 0 0 1-26 0z" ${f('color-tool-volume')}/>` +
    `<circle cx="19.5" cy="25" r="1.8" ${ink}/><circle cx="28.5" cy="25" r="1.8" ${ink}/>` +
    `<circle cx="15.5" cy="29" r="2.2" style="fill:var(--color-tool-eq)"/><circle cx="32.5" cy="29" r="2.2" style="fill:var(--color-tool-eq)"/>` +
    `<path d="M20.5 30q1.7 2 3.5 0q1.8 2 3.5 0" ${ln}/>`,
  // Wash out: a washing machine, blue water in the door.
  wosha: rot(-6, 24, 24, `<rect x="9" y="5" width="30" height="38" rx="3" ${f('color-card')}/><path d="M9 12h30" ${ln}/>` +
    `<circle cx="14" cy="8.5" r="1.4" style="fill:var(--color-tool-crossfader)"/><circle cx="18" cy="8.5" r="1.4" style="fill:var(--color-tool-volume)"/>` +
    `<circle cx="24" cy="27" r="10" ${f('color-card')}/><path d="M14.4 29q4.8-3 9.6 0t9.6 0a10 10 0 0 1-19.2 0z" style="fill:var(--color-tool-tempo)"/>` +
    `<circle cx="24" cy="27" r="10" ${ln}/><circle cx="21" cy="23" r="1.6" ${ink}/>`),
  // Beatmatch by ear: the sensei in a straw hat.
  marsta: `<path d="M12 41a12 10 0 0 1 24 0z" ${f('color-tool-tempo')}/><path d="M20 31l4 5 4-5" fill="none" style="stroke:var(--color-card)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<path d="M4 25L24 6l20 19q-20 6-40 0z" ${f('color-tool-volume')}/><path d="M24 6l-7 21M24 6l7 21M24 6v22" ${ln}/>`,
  // Rewind: a dark forest at night.
  backwud: rot(-4, 24, 24, `<rect x="6" y="6" width="36" height="36" rx="5" ${f('color-ink')}/>` +
    tree(17, 18, 22, 'color-ink-soft') + tree(29, 15, 25, 'color-ink-soft') +
    `<path d="M35 10a5 5 0 1 0 4 7 4 4 0 1 1-4-7z" style="fill:var(--color-tool-volume)"/>`),
  // Chop: a karate chop, yellow hand and white cuff.
  chop: rot(-42, 21, 25, `<rect x="14" y="5" width="13" height="26" rx="6.5" ${f('color-tool-volume')}/>` +
    `<path d="M18.5 10v13M22.5 9v14" ${ln}/><rect x="13" y="30" width="15" height="9" rx="1.5" ${f('color-card')}/>`) +
    `<rect x="31" y="12" width="11" height="3.4" rx="1.7" ${f('color-card')}/><rect x="34" y="19" width="9" height="3.4" rx="1.7" ${f('color-card')}/>`,
  // Scratch-in: a yellow paw, claws out.
  scratcha: `<path d="M13 12l1-6 2 5M20 8l1.5-6 1.5 6M28 8l1.5-6 1.5 6M34 11l2-5 1 6" ${ln}/>` +
    `<path d="M24 22c9 0 14 6 14 12s-6 8-14 8-14-2-14-8 5-12 14-12z" ${f('color-tool-volume')}/>` +
    [[13, 17], [20, 12], [28, 12], [35, 17]].map(([x, y]) =>
      `<ellipse cx="${x}" cy="${y}" rx="4.3" ry="5" ${f('color-tool-volume')}/><ellipse cx="${x}" cy="${y + 0.5}" rx="1.8" ry="2.4" style="fill:var(--color-tool-eq)"/>`).join('') +
    `<ellipse cx="24" cy="33" rx="7" ry="4.5" style="fill:var(--color-tool-eq)"/>`,
  // Double drop: two drops landing together.
  dabbul: drop(16.5, 8, 1.15) + drop(31.5, 6, 1.15) + base(8, 41, 39),
  // Three-band swap: snare, cymbal and kick in one kit.
  trippul: rot(-12, 14, 18, drum(5, 15, 16, 21, 'color-tool-crossfader')) + stand(33, 13, 22, 0) +
    `<ellipse cx="33" cy="11" rx="9" ry="2.8" ${f('color-tool-volume')}/>` +
    `<circle cx="24" cy="31" r="11" ${f('color-tool-tempo')}/><circle cx="24" cy="31" r="7" ${f('color-card')}/><circle cx="24" cy="31" r="2.6" ${ink}/>`,
  // Rewind and drop: a falling tree.
  'pull-up': rot(12, 19, 9, speed(14, 5)) +
    rot(38, 26, 30, `<path d="M26 12l8 10h-4l7 9h-5l6 8H18l6-8h-5l7-9h-4z" ${f('color-tool-cue')}/><path d="M26 39v5" ${ln}/>`) +
    base(18, 42, 37) + `<circle cx="10" cy="34" r="2.5" ${f('color-card')}/><circle cx="13" cy="38" r="2" ${f('color-card')}/>`,
  // Bass tease: a pink teacup with its tag.
  tea: `<path d="M18 4q-2 3 0 5t0 5M23 3q-2 3 0 5t0 5M28 4q-2 3 0 5t0 5" ${ln}/>` +
    `<ellipse cx="24" cy="38" rx="17" ry="4.5" ${f('color-card')}/>` +
    `<path d="M33 22h2a5 5 0 0 1 0 10h-3" ${ln}/><path d="M9 18h26v6a13 12 0 0 1-26 0z" ${f('color-tool-eq')}/>` +
    `<ellipse cx="22" cy="18" rx="13" ry="2.8" ${f('color-tool-crossfader')}/><path d="M30 18l3 8" ${ln}/><rect x="31.5" y="25" width="4.5" height="5" ${f('color-tool-volume')}/>`,
  // Blend by ear: a schoolhouse with a bell tower.
  'old-skool': `<path d="M24 2v4" ${ln}/><rect x="21" y="6" width="6" height="7" ${f('color-card')}/><rect x="22.6" y="8" width="2.8" height="3" style="fill:var(--color-tool-volume)"/>` +
    `<path d="M9 24h30v18H9z" ${f('color-card')}/><path d="M5 25L24 12l19 13z" ${f('color-tool-crossfader')}/>` +
    `<rect x="12.5" y="28" width="5" height="4" ${f('color-tool-volume')}/><rect x="30.5" y="28" width="5" height="4" ${f('color-tool-volume')}/>` +
    `<path d="M21 42v-7a3 3 0 0 1 6 0v7z" ${f('color-tool-tempo')}/>`,
  // Long techno blend: a spider on its thread.
  weeva: `<path d="M24 2v16" ${ln}/>` +
    [-1, 1].map((s) => `<path d="M${24 + 4 * s} 23l${8 * s}-5 ${4 * s} 4M${24 + 6 * s} 27l${10 * s}-1 ${3 * s} 5M${24 + 6 * s} 31l${9 * s} 4 ${1 * s} 5M${24 + 4 * s} 35l${6 * s} 7" ${ln}/>`).join('') +
    `<ellipse cx="24" cy="31" rx="7.5" ry="8.5" ${f('color-ink')}/><circle cx="24" cy="20.5" r="4.6" ${f('color-ink')}/>` +
    `<circle cx="22.3" cy="20" r="1" ${card}/><circle cx="25.7" cy="20" r="1" ${card}/>`,
  // Double drop with a bass swap: two drops and a burst.
  trabbul: `<path d="M24 2l2.6 4.6 5-1.6-1.6 5 4.6 2.6-4.6 2.6 1.6 5-5-1.6L24 23l-2.6-4.6-5 1.6 1.6-5-4.6-2.6 4.6-2.6-1.6-5 5 1.6z" ${f('color-ink')}/>` +
    `<path d="M24 7l1.5 3h3.3l-2.6 2 1 3.2-3.2-2-3.2 2 1-3.2-2.6-2h3.3z" style="fill:var(--color-star)"/>` +
    drop(15.5, 20, 0.95) + drop(32.5, 20, 0.95) + base(8, 41, 40),
  // Scratch-in cut: a pink shape, slashed.
  'kat-froat': `<rect x="7" y="18" width="34" height="16" rx="8" ${f('color-tool-eq')}/>` +
    `<path d="M23 40L30 10M28 22L33 8M32 22L36 10" ${lnc('color-tool-crossfader', 2.6)}/>`,
  // Trainwreck: two waveforms clashing on a screen.
  minging: rot(-4, 22, 26, `<rect x="5" y="11" width="34" height="27" rx="3" ${f('color-card')}/>` +
    `<path d="M9 25q4-10 8 0t8 0 8 0" ${lnc('color-tool-tempo', 2.6)}/><path d="M9 25q4 10 8 0t8 0 8 0" ${lnc('color-tool-crossfader', 2.6)}/>`) +
    `<path d="M36 3l2 4.5 4.6-2-1.4 4.8 4.8 1.6-4.4 2.4 2.4 4.4-4.9-1-.9 5-3-4-3.8 3.2.3-5-5-.6 4-3-2.8-4.2 5 .6z" ${f('color-ink')}/>` +
    `<path d="M36 8.5l1.3 2.6h2.9l-2.3 1.7.9 2.8-2.8-1.7-2.8 1.7.9-2.8-2.3-1.7h2.9z" style="fill:var(--color-star)"/>`,
  // Mud: stinking mud with eyes.
  rank: `<path d="M17 4q-3 3 0 6t0 6 0 6M24 3q-3 3 0 6t0 6 0 6M31 4q-3 3 0 6t0 6 0 6" ${lnc('color-tool-cue', 2.6)}/>` +
    `<path d="M6 38c0-5 4-8 8-8 1-4 5-7 10-7s9 3 10 7c4 0 8 3 8 8s-6 5-18 5-18 0-18-5z" ${f('color-ink-soft')}/>` +
    `<circle cx="18" cy="36" r="2.8" ${f('color-card')}/><circle cx="29" cy="34" r="2.8" ${f('color-card')}/>` +
    `<circle cx="18.6" cy="36.4" r="1.1" ${ink}/><circle cx="29.6" cy="34.4" r="1.1" ${ink}/>`,
  // Dead air: a speech bubble with three dots.
  naff: rot(-4, 24, 24, `<path d="M8 9h32a3 3 0 0 1 3 3v19a3 3 0 0 1-3 3H22l-8 7v-7H8a3 3 0 0 1-3-3V12a3 3 0 0 1 3-3z" ${f('color-card')}/>` +
    `<circle cx="15.5" cy="21.5" r="2.4" ${ink}/><circle cx="24" cy="21.5" r="2.4" ${ink}/><circle cx="32.5" cy="21.5" r="2.4" ${ink}/>`),
  // Redline: a strained pink ear, sweating.
  narsty: `<path d="M13 17c0-8 6-13 13-13s13 5 13 13c0 7-5 9-6 14s-2 12-10 12c-6 0-8-5-7-9 1-5 4-6 4-10s-7-1-7-7z" ${f('color-tool-eq')}/>` +
    `<path d="M21 17a5.5 5.5 0 0 1 11 0c0 4-4 5-4 9" ${ln}/>` +
    `<path d="M9 5c1.5 2.5 3 4 3 6a3 3 0 0 1-6 0c0-2 1.5-3.5 3-6z" ${f('color-tool-tempo')}/>` +
    `<path d="M38 12l5 2-4 3 5 2-4 3" ${lnc('color-tool-crossfader', 2.6)}/>`,
};

/** Sticker cut: an ink line round the art, a card-white ring, an ink edge and a hard ink shadow. */
const sticker = (id: string) => `<filter id="${id}" x="-25%" y="-25%" width="150%" height="150%" color-interpolation-filters="sRGB">` +
  '<feMorphology in="SourceAlpha" operator="dilate" radius="2.1" result="ring"/>' +
  '<feMorphology in="SourceAlpha" operator="dilate" radius="3.6" result="edge"/>' +
  '<feFlood style="flood-color:var(--color-card)"/><feComposite in2="ring" operator="in" result="white"/>' +
  '<feFlood style="flood-color:var(--color-ink)"/><feComposite in2="edge" operator="in" result="ink"/>' +
  '<feOffset in="ink" dx="1.8" dy="1.8" result="shadow"/>' +
  '<feMerge><feMergeNode in="shadow"/><feMergeNode in="ink"/><feMergeNode in="white"/><feMergeNode in="SourceGraphic"/></feMerge>' +
  '</filter>';

let ids = 0;
/** Each icon carries its own filter, so ids stay unique when many share a page. */
const svg = (body: string) => {
  const id = `dojo-sticker-${++ids}`;
  return `<svg class="dojo-trick-icon" viewBox="0 0 48 48" width="48" height="48" overflow="visible" aria-hidden="true">` +
    `<defs>${sticker(id)}</defs><g filter="url(#${id})">${body}</g></svg>`;
};

/** The icon's SVG markup, decorative (aria-hidden). Swop! draws the band it swapped (lows if none). */
export function trickIcon(id: IconId, band?: Band): string[] {
  if (id === 'swop') return [svg(SWOP[band ?? 'low'])];
  // The Blend wears both its parts, like the icon sheet.
  if (id === 'the-blend') return [svg(BODIES.raida), svg(SWOP.high)];
  return [svg(BODIES[id])];
}

export const ICON_IDS: readonly IconId[] = [
  'raida', 'blenda', 'swop', 'drop', 'kat', 'wosha', 'marsta', 'backwud', 'chop', 'scratcha', 'dabbul',
  'the-blend', 'trippul', 'pull-up', 'tea', 'old-skool', 'weeva', 'trabbul', 'kat-froat',
  'minging', 'rank', 'naff', 'narsty',
];
