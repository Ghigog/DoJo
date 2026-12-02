/**
 * Pure geometry for the crate, in the stage's own 900 × 720 px coordinates
 * (the approved "Crate · thumb through, pull out a tape" artboard).
 */

export type Side = 'A' | 'B';

export const STAGE_W = 900;
export const STAGE_H = 720;
/** Empty stage margin on the outer edge; the stage is shifted out by this much. */
export const STAGE_OUTER_MARGIN = 170;
export const CARD_W = 220;
export const CARD_H = 300;
export const CARD_DEPTH = 12;
export const TAPE_W = 230;
export const TAPE_H = 146;
export const TAPE_STEP = 48;
export const TAPE_MIN_STEP = 16;
export const TAPE_LIFT = 40;
/** Cards drawn at once; more albums slide through this window. */
export const CARD_WINDOW = 34;
/** Tapes drawn at once; longer albums slide through this window. */
export const TAPE_WINDOW = 28;
/** Vertical room the tape stack may use. */
const TAPE_SPAN = 460;

/** −1 for deck A (stack bends left, tapes fan right), +1 for deck B. */
export const dirFor = (side: Side): -1 | 1 => (side === 'A' ? -1 : 1);

export const crateLeft = (side: Side) => (side === 'A' ? 420 : 260);
export const CRATE_TOP = 300;
/** Where the pulled sleeve stands and the tapes come from. */
export const pivotX = (side: Side) => (side === 'A' ? 300 : 600);
export const PIVOT_Y = 276;
export const SLEEVE_TOP = 120;

export const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** First album index drawn, so `thumb` stays in the window. */
export function windowStart(count: number, thumb: number, size = CARD_WINDOW): number {
  if (count <= size) return 0;
  return clamp(thumb - 10, 0, count - size);
}

/**
 * Card `i` (0 is the front) at depth `j` in the drawn window. In front of the
 * thumb they fold forward from the bottom edge (44° growing to 60°), the thumbed
 * card flexes back −5°; once one is pulled out the rest settle.
 */
export function cardRotateX(i: number, thumb: number, pulled: number | null): number {
  if (pulled !== null) return i < pulled ? -14 : 2;
  if (i < thumb) return -Math.min(44 + (thumb - i) * 1.2, 60);
  if (i === thumb) return -5;
  if (i === thumb + 1) return 1;
  return 2;
}

export function cardTransform(i: number, j: number, thumb: number, pulled: number | null, side: Side): string {
  const dir = dirFor(side);
  const x = dir * 0.12 * j * j;
  const ry = -dir * j * 0.8;
  const rx = cardRotateX(i, thumb, pulled);
  return `translate3d(${x.toFixed(1)}px, 0, ${-j * CARD_DEPTH}px) rotateY(${ry.toFixed(1)}deg) rotateX(${rx.toFixed(1)}deg)`;
}

/** Album under the thumb for a pointer at fraction `f` (0 top, 1 bottom) of the scrub area: higher is further back. */
export function thumbForFraction(f: number, count: number): number {
  if (count <= 0) return 0;
  return clamp(Math.floor((1 - clamp(f, 0, 1)) * count), 0, count - 1);
}

/** The scrub area over the tops of the cards. */
export function scrubBox(side: Side) {
  const centre = crateLeft(side) + CARD_W / 2;
  return { l: centre - 210, t: 150, w: 420, h: 200 };
}

/** Vertical step between tapes: 48 px, tighter for long albums. */
export function tapeStep(count: number): number {
  if (count <= 1) return TAPE_STEP;
  return clamp(Math.floor(TAPE_SPAN / (Math.min(count, TAPE_WINDOW) - 1)), TAPE_MIN_STEP, TAPE_STEP);
}

export interface TapePlace {
  x: number;
  y: number;
  /** Offset of the raised tape. */
  hx: number;
  hy: number;
  rot: number;
  scale: number;
  delay: number;
}

/**
 * Tape `t` of `count` (drawn position `k` in the window). Out of the sleeve they
 * stack downward beside it toward the screen's centre with a slight tilt; the
 * raised one lifts 40 px. Before they're out they sit small behind the sleeve.
 */
export function tapePlace(k: number, count: number, out: boolean, raised: boolean, side: Side): TapePlace {
  const dir = dirFor(side);
  const step = tapeStep(count);
  // The curve and tilt grow with distance, scaled so long albums stay compact.
  const d = (k * step) / TAPE_STEP;
  return {
    x: out ? pivotX(side) - dir * (240 + d * d * 1.4) : pivotX(side),
    y: out ? 150 + k * step : PIVOT_Y,
    hx: raised ? -dir * 16 : 0,
    hy: raised ? -TAPE_LIFT : 0,
    rot: out && !raised ? -dir * (clamp(d, 0, 9) * 0.9 - 2.5) : 0,
    scale: out ? 1 : 0.6,
    delay: out ? 22 * Math.min(k, 12) : 0,
  };
}

/** The hit area over the tape stack. */
export function tapeBox(side: Side) {
  return { l: side === 'A' ? pivotX(side) + 115 : pivotX(side) - 435, t: 60, w: 320, h: 600 };
}

/** Nearest drawn tape to stage y `sy`. */
export function nearestTape(sy: number, ys: number[]): number {
  let best = 0;
  let bestD = Infinity;
  ys.forEach((y, i) => {
    const d = Math.abs(y - sy);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

/** "3:42"; empty when unknown. */
export function formatLength(seconds: number | undefined): string {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return '';
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Largest scale (≤ 1) that fits the stage in the viewport, given the outer margin it may hang off. */
export function stageScale(viewW: number, viewH: number, gutter = 16): number {
  const w = (viewW - gutter * 2) / (STAGE_W - STAGE_OUTER_MARGIN);
  const h = (viewH - gutter) / STAGE_H;
  return clamp(Math.min(w, h), 0.4, 1);
}

/** The album crate nested under an artist is a little smaller than the artist crate. */
export const NESTED_SCALE = 0.9;
/** The artist stack drops back like the crate does behind a pulled sleeve. */
export const NEST_DROP_Y = 90;
export const NEST_DROP_SCALE = 0.86;
/** Whole level change, and the part of it the staggered card starts may use. */
export const NEST_TOTAL_MS = 320;
export const NEST_MOVE_MS = 200;
export const NEST_STAGGER_MS = 22;
export const BACK_TAG_W = 260;
export const BACK_TAG_H = 34;
/** Gap between the back tag and the nested crate's top edge. */
export const BACK_TAG_GAP = 12;

/** Where the nested crate scales from: the bottom centre of the card stack. */
export function nestOrigin(side: Side) {
  return { x: crateLeft(side) + CARD_W / 2, y: CRATE_TOP + CARD_H };
}

/** The nested card stack's front card, scaled about `nestOrigin`. */
export function nestedStackBox(side: Side) {
  const o = nestOrigin(side);
  const w = CARD_W * NESTED_SCALE;
  const h = CARD_H * NESTED_SCALE;
  return { l: o.x - w / 2, t: o.y - h, w, h };
}

/** CSS transform of the artist stack once an artist is open. */
export const nestDropTransform = () => `translateY(${NEST_DROP_Y}px) scale(${NEST_DROP_SCALE})`;

/** Start delay of the card at depth `j`: 22 ms each, capped so the move ends within 320 ms. */
export function nestStagger(j: number): number {
  return Math.min(NEST_STAGGER_MS * Math.max(0, j), NEST_TOTAL_MS - NEST_MOVE_MS);
}

/** The '‹ All artists · <Artist>' tag taped just above the nested crate. */
export function backTagBox(side: Side) {
  const nested = nestedStackBox(side);
  const centre = nested.l + nested.w / 2;
  return { l: centre - BACK_TAG_W / 2, t: nested.t - BACK_TAG_GAP - BACK_TAG_H, w: BACK_TAG_W, h: BACK_TAG_H };
}
