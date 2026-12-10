import type { Band, BailId, ComboId, TrickId } from '../../game/tricks/catalog';

/**
 * Trick, combo and bail icons, drawn from the design doc's icon list ("DoJo tricks: transition
 * scoring design"): 48×48 paper cutouts, ink outlines (`currentColor`) over flat token colours.
 * Pure strings, no DOM, so tests and the demo can use them directly.
 */
export type IconId = TrickId | ComboId | BailId;

const INK = 'currentColor';
// Tokens go in style: CSS variables don't resolve in SVG presentation attributes.
const fill = (token: string) => `style="fill:var(--${token})" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"`;
const line = `fill="none" stroke="${INK}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"`;
const dot = (x: number, y: number, r = 1.8) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${INK}"/>`;

// Swop! pieces: a tall blue one coming up and a short red one going down (kick, snare, cymbal).
const kick = (x: number, y: number, r: number, token: string) =>
  `<circle cx="${x}" cy="${y}" r="${r}" ${fill(token)}/><circle cx="${x}" cy="${y}" r="${r * 0.45}" ${fill('color-card')}/>`;
const snare = (x: number, w: number, top: number, token: string) =>
  `<path d="M${x} ${top}h${w}v${42 - top}h-${w}z" ${fill(token)}/><path d="M${x} ${top + 4}h${w}M${x + w / 2} ${top}v${42 - top}" ${line}/>`;
const cymbal = (x: number, top: number, token: string) =>
  `<path d="M${x} ${top + 2}V43M${x - 4} 43h8" ${line}/><ellipse cx="${x}" cy="${top}" rx="9" ry="3" ${fill(token)}/>`;

const SWOP: Record<Band, string> = {
  low: kick(17, 22, 13, 'color-tool-tempo') + kick(36, 34, 8, 'color-tool-crossfader'),
  mid: snare(5, 18, 10, 'color-tool-tempo') + snare(27, 16, 26, 'color-tool-crossfader'),
  high: cymbal(15, 8, 'color-tool-tempo') + cymbal(34, 26, 'color-tool-crossfader'),
};

const drop = (x: number, y: number, s: number) =>
  `<path d="M${x} ${y}c${4 * s} ${7 * s} ${10 * s} ${12 * s} ${10 * s} ${19 * s}a${10 * s} ${10 * s} 0 0 1 -${20 * s} 0c0-${7 * s} ${6 * s}-${12 * s} ${10 * s}-${19 * s}z" ${fill('color-tool-cue')}/>`;
const skateboard = `<path d="M5 27h34a5 5 0 0 0 5-5" ${line}/><path d="M4 25c0-2 1-3 3-3h33c2 0 3-2 3-4l2 1c0 4-2 7-5 7H7c-2 0-3-0.5-3-1z" ${fill('color-tool-volume')}/>` +
  `<circle cx="13" cy="33" r="4" ${fill('color-card')}/><circle cx="35" cy="33" r="4" ${fill('color-card')}/>`;
const tree = (x: number, base: number, h: number, token: string) =>
  `<path d="M${x} ${base - h}l${h / 3} ${h * 0.45}h-${h / 6}l${h / 4} ${h * 0.4}h-${h * 0.83}l${h / 4}-${h * 0.4}h-${h / 6}z" ${fill(token)}/><path d="M${x} ${base - h * 0.15}v${h * 0.15}" ${line}/>`;

const BODIES: Record<Exclude<IconId, 'swop' | 'the-blend' | 'trippul'>, string> = {
  // Fader ride: a skateboard.
  raida: skateboard,
  // Long blend: a blender with the mix spinning.
  blenda: `<path d="M12 8h24l-3 24H15z" ${fill('color-card')}/><path d="M14 20h20l-1.5 12h-17z" ${fill('color-tool-crossfader')}/>` +
    `<path d="M10 4h28v4H10z" ${fill('color-ink')}/><path d="M13 32h22l2 10H11z" ${fill('color-ink-soft')}/>${dot(24, 37, 2.2)}`,
  // Drop-in: a green drop.
  drop: drop(24, 4, 1.4),
  // Quick cut: a cat's face.
  kat: `<path d="M8 6l8 9h16l8-9 1 20c0 9-8 16-17 16S7 35 7 26z" ${fill('color-card')}/>${dot(17, 25, 2.4)}${dot(31, 25, 2.4)}` +
    `<path d="M22 31h4l-2 2.5z" ${fill('color-tool-crossfader')}/><path d="M24 33.5c-1 2-3 3-5 2M24 33.5c1 2 3 3 5 2M4 28h9M4 33l9-2M44 28h-9M44 33l-9-2" ${line}/>`,
  // Wash out: a washing machine with the band swirling round.
  wosha: `<rect x="7" y="4" width="34" height="40" ${fill('color-card')}/><path d="M7 12h34" ${line}/>${dot(12, 8)}${dot(17, 8)}` +
    `<circle cx="24" cy="28" r="11" ${fill('color-ink-soft')}/><path d="M15 30c3-4 6 2 9-1s6 3 9-1v3a9 9 0 0 1-18 0z" ${fill('color-tool-eq')}/>`,
  // Beatmatch by ear: the sensei in a straw hat.
  marsta: `<circle cx="24" cy="29" r="12" ${fill('color-card')}/><path d="M3 21L24 7l21 14z" ${fill('color-tool-volume')}/>` +
    `<path d="M18 29q2 2 4 0M26 29q2 2 4 0M20 36q4 2 8 0" ${line}/><path d="M24 40v5" ${line}/>`,
  // Rewind: a dark forest.
  backwud: tree(12, 44, 26, 'color-ink') + tree(36, 44, 30, 'color-ink') + tree(24, 44, 38, 'color-ink-soft'),
  // Chop: a karate chop.
  chop: `<path d="M9 31L31 9a5 5 0 0 1 7 0l1 1a5 5 0 0 1 0 7L17 39z" ${fill('color-card')}/><path d="M23 18l7 7M27 14l7 7" ${line}/>` +
    `<path d="M5 40l6-6M10 44l4-4M3 34l5-5" ${line}/><path d="M17 39l-8-8" stroke="var(--color-tool-eq)" stroke-width="4" stroke-linecap="round" fill="none" style="stroke:var(--color-tool-eq)"/>`,
  // Scratch-in: a cat's paw with its claws out.
  scratcha: `<ellipse cx="24" cy="32" rx="11" ry="9" ${fill('color-tool-eq')}/>` +
    [[11, 18], [19, 12], [29, 12], [37, 18]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="4.5" ry="5.5" ${fill('color-tool-eq')}/><path d="M${x} ${y - 6}l${(x - 24) / 6} -5" ${line}/>`).join(''),
  // Double drop: two drops.
  dabbul: drop(15, 8, 1.15) + drop(33, 8, 1.15),
  // Rewind and drop: a falling tree.
  'pull-up': `<path d="M4 44h40" ${line}/><g transform="rotate(38 16 43)">${tree(16, 43, 34, 'color-tool-cue')}</g><path d="M36 10q4 2 5 7M40 6q5 3 6 9" ${line}/>`,
  // Bass tease: a teacup.
  tea: `<path d="M8 18h26v8a13 13 0 0 1-26 0z" ${fill('color-card')}/><path d="M34 21h3a5 5 0 0 1 0 10h-4" ${line}/>` +
    `<path d="M4 42h34" ${line}/><path d="M10 20h22v4H10z" ${fill('color-tool-crossfader')}/><path d="M16 4q-3 4 0 8M23 4q-3 4 0 8" ${line}/>`,
  // Blend by ear: a schoolhouse.
  'old-skool': `<path d="M6 22h36v22H6z" ${fill('color-card')}/><path d="M3 23L24 8l21 15z" ${fill('color-tool-crossfader')}/>` +
    `<path d="M20 44V32h8v12" ${fill('color-tool-volume')}/><rect x="10" y="27" width="6" height="6" ${fill('color-tool-tempo')}/><rect x="32" y="27" width="6" height="6" ${fill('color-tool-tempo')}/><path d="M24 8V2h6v3h-6" ${line}/>`,
  // Long techno blend: a spider.
  weeva: `<path d="M24 2v12" ${line}/>` +
    [-1, 1].map((s) => `<path d="M${24 + 5 * s} 22l${11 * s}-8 ${4 * s} 2M${24 + 6 * s} 26l${13 * s}-2 ${3 * s} 4M${24 + 6 * s} 30l${12 * s} 5 ${1 * s} 6M${24 + 4 * s} 33l${8 * s} 9" ${line}/>`).join('') +
    `<ellipse cx="24" cy="28" rx="8" ry="9" ${fill('color-ink')}/><circle cx="24" cy="18" r="5" ${fill('color-ink')}/>${'<circle cx="22" cy="17.5" r="1.2" style="fill:var(--color-card)"/><circle cx="26" cy="17.5" r="1.2" style="fill:var(--color-card)"/>'}`,
  // Double drop with a bass swap: two drops and a burst.
  trabbul: `<path d="M24 3l3 7 7-3-3 7 7 3-7 3 3 7-7-3-3 7-3-7-7 3 3-7-7-3 7-3-3-7 7 3z" ${fill('color-star')}/>` + drop(13, 18, 0.95) + drop(35, 18, 0.95),
  // Scratch-in cut: a pink shape, slashed.
  'kat-froat': `<path d="M8 10l30 4-4 28-26-4z" ${fill('color-tool-eq')}/><path d="M6 40L42 6" stroke-width="5" fill="none" stroke-linecap="round" style="stroke:var(--color-card)"/><path d="M6 40L42 6" ${line}/>`,
  // Trainwreck: two waveforms clashing.
  minging: `<path d="M3 16h6l3-8 5 16 4-10 3 4h6" ${line}/><path d="M18 34h6l3-8 5 16 4-10 3 4h6" ${line}/>` +
    `<path d="M24 18l4 5 5-3-2 6 5 3-6 1 0 6-4-4-5 3 1-6-5-3 6-1z" ${fill('color-tool-crossfader')}/>`,
  // Mud: stinking mud.
  rank: `<path d="M4 42c0-7 5-10 9-10 1-5 6-8 11-8s9 3 11 8c5 0 9 3 9 10z" ${fill('color-ink-soft')}/>${dot(17, 36, 2)}${dot(30, 34, 2.5)}` +
    `<path d="M14 20q-3-4 0-8t0-8M24 18q-3-4 0-8t0-8M34 20q-3-4 0-8t0-8" ${line} style="stroke:var(--color-tool-cue)"/>`,
  // Dead air: three dots of silence.
  naff: `<rect x="3" y="14" width="42" height="20" ${fill('color-card')}/>${dot(14, 24, 3.2)}${dot(24, 24, 3.2)}${dot(34, 24, 3.2)}`,
  // Redline: a strained ear.
  narsty: `<path d="M14 18a12 12 0 0 1 24 0c0 8-8 10-8 17a6 6 0 0 1-11 3" ${fill('color-card')}/><path d="M21 19a5 5 0 0 1 10 0c0 4-5 5-5 9" ${line}/>` +
    `<path d="M6 10l4 3M3 20h5M6 30l4-3M42 6l-3 4M45 14l-4 2" stroke-width="2.5" stroke-linecap="round" fill="none" style="stroke:var(--color-tool-crossfader)"/>`,
};

const svg = (body: string) =>
  `<svg class="dojo-trick-icon" viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">${body}</svg>`;

/** The icon's SVG markup, decorative (aria-hidden). Swop! draws the band it swapped (lows if none). */
export function trickIcon(id: IconId, band?: Band): string[] {
  if (id === 'swop') return [svg(SWOP[band ?? 'low'])];
  // The Blend wears both its parts, like the icon sheet.
  if (id === 'the-blend') return [svg(BODIES.raida), svg(SWOP.high)];
  // Trippul Swop!: cymbal, snare and kick overlaid.
  if (id === 'trippul') {
    return [svg(kick(16, 30, 13, 'color-tool-tempo') + snare(27, 14, 22, 'color-tool-crossfader') + cymbal(34, 9, 'color-tool-volume'))];
  }
  return [svg(BODIES[id])];
}

export const ICON_IDS: readonly IconId[] = [
  'raida', 'blenda', 'swop', 'drop', 'kat', 'wosha', 'marsta', 'backwud', 'chop', 'scratcha', 'dabbul',
  'the-blend', 'trippul', 'pull-up', 'tea', 'old-skool', 'weeva', 'trabbul', 'kat-froat',
  'minging', 'rank', 'naff', 'narsty',
];
