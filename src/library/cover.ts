/**
 * Generated paper-cutout covers for albums without art: flat tool colours,
 * a disc and two bands, outlined in ink. Colours are token names so the
 * component can use `var(--…)`; album art is the one place any tool colour may appear.
 */

export interface GeneratedCover {
  /** Sleeve fill. */
  bg: string;
  /** The disc. */
  c1: string;
  /** The two vertical bands. */
  c2: string;
  /** The 8 px stripe on the card's top edge. */
  edge: string;
  cx: number;
  cy: number;
  r: number;
  bx: number;
  bw: number;
}

const PALETTE = [
  '--color-tool-volume',
  '--color-tool-crossfader',
  '--color-tool-tempo',
  '--color-tool-eq',
  '--color-tool-cue',
  '--color-ink',
  '--color-card',
] as const;

const FOLDER = { bg: '--color-ground', c1: '--color-card', c2: '--color-on-ink-soft', edge: '--color-on-ink-soft' };

/** FNV-1a: a small, stable string hash. */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Deterministic cover for `seed`; plain paper tones for folders. */
export function generatedCover(seed: string, folder = false): GeneratedCover {
  const k = hashString(seed);
  const pick = (offset: number) => PALETTE[(k + offset) % PALETTE.length];
  // Keep the disc and the bands off the sleeve's own colour.
  const bg = pick(0);
  let c1: string = pick(3);
  if (c1 === bg) c1 = pick(4);
  let c2: string = pick(5);
  if (c2 === bg || c2 === c1) c2 = pick(6) === bg ? pick(1) : pick(6);
  const colours = folder ? FOLDER : { bg, c1, c2, edge: c1 };
  return {
    ...colours,
    cx: 60 + (k % 120),
    cy: 90 + ((k >>> 7) % 160),
    r: 40 + ((k >>> 13) % 40),
    bx: 20 + ((k >>> 17) % 150),
    bw: 10 + ((k >>> 23) % 30),
  };
}

/** The crate's cassette shells, one per track, in turn down an album. */
export const TAPE_COLOURS = [
  '--color-tool-volume',
  '--color-tool-eq',
  '--color-tool-cue',
  '--color-card',
  '--color-tool-tempo',
  '--color-tool-crossfader',
] as const;

/** The shell colour (token name) of track `index`'s cassette in the album `albumId`. */
export function tapeColour(albumId: string, index: number): string {
  return TAPE_COLOURS[(index + albumId.length) % TAPE_COLOURS.length];
}
