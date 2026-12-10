import type { BailId, ComboId, TrickId } from '../../game/tricks/catalog';

/**
 * Trick, combo and bail icons: 24×24 paper cutouts, ink outlines (`currentColor`) over flat tool
 * colours from the tokens. Pure strings, no DOM, so tests and the demo can use them directly.
 */
export type IconId = TrickId | ComboId | BailId | 'combo';

const INK = 'currentColor';
const fill = (token: string) => `var(--${token})`;
const S = `fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter"`;
// Tokens go in style: CSS variables don't resolve in SVG presentation attributes.
const shape = (token: string) => `style="fill:${fill(token)}" stroke="${INK}" stroke-width="2" stroke-linejoin="miter"`;
const cross = `fill="none" style="stroke:${fill('color-bad')}" stroke-width="2.4"`;

const BODIES: Record<Exclude<IconId, ComboId>, string> = {
  // Fader ride: a channel fader with its cap mid-travel and an arrow up.
  raida: `<path d="M8 3v18" ${S}/><rect x="4" y="10" width="8" height="5" ${shape('color-tool-volume')}/><path d="M16 15V5M13 8l3-3 3 3" ${S}/>`,
  // Long blend: two records overlapping.
  blenda: `<circle cx="9" cy="12" r="6" ${shape('color-card')}/><circle cx="15" cy="12" r="6" ${shape('color-tool-eq')}/><circle cx="15" cy="12" r="1.2" fill="${INK}"/>`,
  // EQ swap: one band down, the other up.
  swop: `<rect x="3" y="4" width="7" height="16" ${shape('color-card')}/><rect x="14" y="4" width="7" height="16" ${shape('color-tool-eq')}/><path d="M6.5 7v9M4.5 14l2 2 2-2M17.5 17V8M15.5 10l2-2 2 2" ${S}/>`,
  // Drop-in from the cue: an arrow down onto the beat line.
  drop: `<path d="M3 19h18" ${S}/><path d="M9 3h6v7h4l-7 7-7-7h4z" ${shape('color-tool-cue')}/>`,
  // Quick cut: a lightning cut across.
  kat: `<path d="M13 2 5 13h6l-2 9 10-13h-6z" ${shape('color-tool-crossfader')}/>`,
  // Wash out: waves that thin away.
  wosha: `<path d="M3 8c3-3 5 3 8 0s5 3 8 0" ${S}/><path d="M3 13c3-2 5 2 8 0s5 2 8 0" ${S} stroke-dasharray="3 2"/><path d="M3 18c3-1 5 1 8 0" ${S} stroke-dasharray="1.5 3"/><circle cx="19" cy="18" r="2.5" ${shape('color-tool-eq')}/>`,
  // Beatmatch by ear: headphones.
  marsta: `<path d="M5 14v-2a7 7 0 0 1 14 0v2" ${S}/><rect x="3" y="13" width="5" height="7" ${shape('color-tool-tempo')}/><rect x="16" y="13" width="5" height="7" ${shape('color-tool-tempo')}/>`,
  // Rewind: two triangles back.
  backwud: `<path d="M12 6v12L3 12z" ${shape('color-tool-crossfader')}/><path d="M21 6v12l-9-6z" ${shape('color-card')}/>`,
  // Chop: a band cut on the beat, four times.
  chop: `<path d="M3 12h18" ${S}/><rect x="4" y="5" width="3" height="14" ${shape('color-tool-eq')}/><rect x="9" y="5" width="3" height="14" ${shape('color-tool-eq')}/><rect x="14" y="5" width="3" height="14" ${shape('color-tool-eq')}/><path d="M19.5 5v14" ${S}/>`,
  // Scratch-in: a record with a back-and-forth arrow.
  scratcha: `<circle cx="12" cy="13" r="8" ${shape('color-card')}/><circle cx="12" cy="13" r="2" ${shape('color-brand')}/><path d="M5 4h14M7.5 2 5 4l2.5 2M16.5 2 19 4l-2.5 2" ${S}/>`,
  // Double drop: two arrows land together.
  dabbul: `<path d="M3 20h18" ${S}/><path d="M4 4h5v6h3l-5.5 6L1 10h3z" ${shape('color-tool-cue')} transform="translate(2 0)"/><path d="M13 4h5v6h3l-5.5 6L10 10h3z" ${shape('color-tool-cue')} transform="translate(1 0)"/>`,
  // Any named combo: a star burst.
  combo: `<path d="m12 2 2.6 6.2 6.7.5-5.1 4.4 1.6 6.5L12 16.1l-5.8 3.5 1.6-6.5-5.1-4.4 6.7-.5z" ${shape('color-star')}/>`,
  // Trainwreck: two beat lines out of step.
  minging: `<path d="M3 9h3l2-4 2 8 2-4h3" ${S}/><path d="M9 17h3l2-4 2 8 2-4h3" ${S}/><path d="M17 3l4 4M21 3l-4 4" ${cross}/>`,
  // Mud: two bass blobs piled up.
  rank: `<path d="M3 20c0-5 3-7 6-7s4 2 4 2 1-4 5-4 3 4 3 9z" ${shape('color-ink-soft')}/><circle cx="9" cy="6" r="2" ${shape('color-card')}/><circle cx="15" cy="5" r="1.5" ${shape('color-card')}/>`,
  // Dead air: a speaker with nothing coming out.
  naff: `<path d="M3 9v6h4l5 4V5L7 9z" ${shape('color-card')}/><path d="M15 9l6 6M21 9l-6 6" ${cross}/>`,
  // Redline: the level meter in the red.
  narsty: `<rect x="5" y="3" width="6" height="18" ${shape('color-card')}/><rect x="5" y="3" width="6" height="6" ${shape('color-bad')}/><path d="M15 4l5 0M15 8h5M17.5 12v5M17.5 19.5v.5" ${S}/>`,
};

const COMBO_IDS: readonly ComboId[] = ['the-blend', 'trippul', 'pull-up', 'tea', 'old-skool', 'weeva', 'trabbul', 'kat-froat'];
const isCombo = (id: IconId): id is ComboId => (COMBO_IDS as readonly string[]).includes(id);

/** The icon's SVG markup, decorative (aria-hidden); named combos share the star. */
export function trickIcon(id: IconId): string {
  const body = BODIES[isCombo(id) ? 'combo' : id];
  return `<svg class="dojo-trick-icon" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">${body}</svg>`;
}

export const ICON_IDS = Object.keys(BODIES) as Exclude<IconId, ComboId>[];
