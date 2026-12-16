// The coach as SVG markup, pure and DOM-free, from the "DoJo UI Revamp" canvas (Brand row:
// CoachCleanup, CoachDepth, CoachSizes, CoachExpressions). Seven cut pieces on a 160 grid
// (hood + body, ears, head, crown, brim, cups) plus the face; the pocket, inner ears, cheeks
// and eye shines are small details that drop out as the coach gets small.
// This module has no imports so `scripts/render-icons.ts` can run it under plain Node.

export type Detail = 'full' | 'mid' | 'mini';
export type Mood = 'neutral' | 'cheer' | 'hmm' | 'celebrate';
export const MOODS: readonly Mood[] = ['neutral', 'cheer', 'hmm', 'celebrate'];
export const DETAILS: readonly Detail[] = ['full', 'mid', 'mini'];

/** Ink width per tier, in units of the 160 grid. Mini is 10 in the app; favicons go to 11. */
export const LINE: Record<Detail, number> = { full: 4.5, mid: 7, mini: 10 };
/** Rendered height (CSS px) at which each tier starts. */
export const FULL_MIN_PX = 96;
export const MID_MIN_PX = 48;

/** Tier for a rendered height: full at 96 px and up, mid 48–95, mini under 48. */
export function detailForSize(px: number): Detail {
  if (!Number.isFinite(px) || px >= FULL_MIN_PX) return 'full';
  return px >= MID_MIN_PX ? 'mid' : 'mini';
}

/** Colour roles, each a design token name (`--color-<name>` in tokens.css). */
export const COACH_TOKENS = {
  ink: 'ink',
  card: 'card',
  hoodie: 'tool-tempo',
  pocket: 'tool-volume',
  hat: 'tool-crossfader',
  cups: 'tool-volume',
  cheek: 'tool-eq',
  star: 'star',
} as const;
export type Role = keyof typeof COACH_TOKENS;
export type Palette = Record<Role, string> & { confetti: readonly string[] };

const CONFETTI_TOKENS = [
  'tool-crossfader',
  'tool-tempo',
  'tool-cue',
  'tool-eq',
  'tool-volume',
  'tool-volume',
  'tool-tempo',
] as const;

function paletteFrom(colour: (token: string) => string): Palette {
  const roles = Object.fromEntries(
    Object.entries(COACH_TOKENS).map(([role, token]) => [role, colour(token)]),
  ) as Record<Role, string>;
  return { ...roles, confetti: CONFETTI_TOKENS.map(colour) };
}

/**
 * The app palette: CSS variables, so the coach follows tokens.css. The jacket (hood and body) and
 * its pocket read `--coach-jacket` / `--coach-pocket` first: the belt colour the DJ has earned in
 * Teach me (character.css). With none set the jacket is card white, like a white belt.
 */
export const CSS_PALETTE: Palette = {
  ...paletteFrom((t) => `var(--color-${t})`),
  hoodie: 'var(--coach-jacket, var(--color-card))',
  pocket: 'var(--coach-pocket, var(--color-tool-volume))',
};

/** Literal colours for files that can't read CSS (favicons), parsed from tokens.css text. */
export function paletteFromTokens(tokensCss: string): Palette {
  const values = new Map<string, string>();
  for (const m of tokensCss.matchAll(/--color-([a-z-]+)\s*:\s*(#[0-9a-fA-F]{3,8})\s*;/g)) {
    values.set(m[1], m[2].toUpperCase());
  }
  return paletteFrom((t) => {
    const v = values.get(t);
    if (!v) throw new Error(`tokens.css has no --color-${t}`);
    return v;
  });
}

// ---- Geometry (160 grid) -------------------------------------------------------------

type Shape = string; // an element with geometry only; fill and stroke are added per use

const HOOD: Shape = '<path d="M36 152 C30 122 50 110 80 110 C110 110 130 122 124 152 Z"/>';
const BODY: Shape = '<path d="M24 184 C26 148 48 130 80 130 C112 130 134 148 136 184 Z"/>';
const POCKET: Shape = '<path d="M58 160 H102 L107 184 H53 Z"/>';
const EAR_L: Shape = '<path d="M40 74 L27 29 L64 52 Z"/>';
const EAR_R: Shape = '<path d="M120 74 L133 29 L96 52 Z"/>';
const INNER_EARS: Shape[] = [
  '<path d="M38 61 L32.5 40 L52 52.5 Z"/>',
  '<path d="M122 61 L127.5 40 L108 52.5 Z"/>',
];
const HEAD: Shape = '<ellipse cx="80" cy="92" rx="52" ry="40"/>';
const CROWN: Shape = '<path d="M48 63 C48 30 60 20 80 20 C100 20 112 30 112 63 Z"/>';
const BRIM: Shape = '<path d="M22 66 Q80 50 138 66 L130 78 Q80 66 30 78 Z"/>';
const CUP_L: Shape = '<rect x="15" y="80" width="21" height="32" rx="8"/>';
const CUP_R: Shape = '<rect x="124" y="80" width="21" height="32" rx="8"/>';

const SILHOUETTE_BODY: Shape[] = [HOOD, BODY];
const SILHOUETTE_HEAD: Shape[] = [EAR_L, EAR_R, HEAD, CROWN, BRIM, CUP_L, CUP_R];

/** Distance of each piece's ink copy (stacked-paper layer shadow), in grid units. */
export const LAYER_OFFSET = 4.5;

const n = (v: number) => String(Math.round(v * 1000) / 1000);

function paint(shape: Shape, attrs: string): Shape {
  return shape.replace(/\/>$/, ` ${attrs}/>`);
}

function filled(shape: Shape, fill: string, ink: string, line: number): Shape {
  return paint(shape, `fill="${fill}" stroke="${ink}" stroke-width="${n(line)}" stroke-linejoin="round"`);
}

// ---- Face ------------------------------------------------------------------------------

/** The face layer for a mood at a tier. Only this swaps when the mood changes. */
export function faceMarkup(mood: Mood, detail: Detail, p: Palette = CSS_PALETTE, line = LINE[detail]): string {
  const full = detail === 'full';
  const mini = detail === 'mini';
  const out: string[] = [];
  const nose = `<path class="coach-nose" d="M75 107 H85 L80 112.5 Z" fill="${p.ink}" stroke="${p.ink}" stroke-width="2" stroke-linejoin="round"/>`;
  const openMouth =
    `<path class="coach-mouth" d="M69 115 Q80 115 91 115 Q90 129 80 129 Q70 129 69 115 Z" fill="${p.ink}" stroke="${p.ink}" stroke-width="${n(line * 0.7)}" stroke-linejoin="round"/>` +
    `<path class="coach-tongue" d="M74 124 Q80 120 86 124 Q84 128 80 128 Q76 128 74 124 Z" fill="${p.cheek}"/>`;
  const cheeks =
    `<ellipse class="coach-cheek" cx="45" cy="110" rx="7" ry="4" fill="${p.cheek}"/>` +
    `<ellipse class="coach-cheek" cx="115" cy="110" rx="7" ry="4" fill="${p.cheek}"/>`;
  const bigEyes =
    `<ellipse class="coach-eye" cx="61" cy="96" rx="10" ry="13" fill="${p.ink}"/>` +
    `<ellipse class="coach-eye" cx="99" cy="96" rx="10" ry="13" fill="${p.ink}"/>`;

  switch (mood) {
    case 'neutral':
    case 'hmm':
      if (mini) return bigEyes; // hmm needs lids and a side mouth to read; at mini it rests
      if (mood === 'neutral') {
        out.push(
          `<ellipse class="coach-eye" cx="62" cy="96" rx="7" ry="10" fill="${p.ink}"/>`,
          `<ellipse class="coach-eye" cx="98" cy="96" rx="7" ry="10" fill="${p.ink}"/>`,
        );
        if (full) {
          out.push(
            `<circle class="coach-shine" cx="64.5" cy="92" r="2.6" fill="${p.card}"/>`,
            `<circle class="coach-shine" cx="100.5" cy="92" r="2.6" fill="${p.card}"/>`,
          );
        }
        out.push(
          nose,
          `<path class="coach-mouth" d="M71 116 Q75.5 121 80 116 Q84.5 121 89 116" fill="none" stroke="${p.ink}" stroke-width="${n(line * 0.85)}" stroke-linecap="round" stroke-linejoin="round"/>`,
        );
        if (full) out.push(cheeks);
      } else {
        for (const x of [65, 101]) {
          out.push(
            `<ellipse class="coach-eye" cx="${x}" cy="95" rx="7" ry="10" fill="${p.ink}"/>`,
            `<path class="coach-lid" d="M${x - 12} 92 H${x + 9} V82 H${x - 12} Z" fill="${p.card}"/>`,
            `<path class="coach-lid" d="M${x - 11} 92 H${x + 8}" fill="none" stroke="${p.ink}" stroke-width="${n(line)}" stroke-linecap="round"/>`,
          );
        }
        out.push(
          nose,
          `<path class="coach-mouth" d="M78 119 Q84 116 90 118" fill="none" stroke="${p.ink}" stroke-width="${n(line * 0.85)}" stroke-linecap="round"/>`,
        );
      }
      return out.join('');
    case 'cheer':
      out.push(
        `<path class="coach-eye" d="M53 99 Q62 86 71 99 M89 99 Q98 86 107 99" fill="none" stroke="${p.ink}" stroke-width="${n(line + 1.5)}" stroke-linecap="round"/>`,
      );
      break;
    case 'celebrate':
      out.push(
        `<path class="coach-eye" d="M62 84 L65.2 91.6 L73 91.6 L66.7 96.6 L69 104.5 L62 99.8 L55 104.5 L57.3 96.6 L51 91.6 L58.8 91.6 Z" fill="${p.star}" stroke="${p.ink}" stroke-width="${n(line * 0.8)}" stroke-linejoin="round"/>`,
        `<path class="coach-eye" d="M98 84 L101.2 91.6 L109 91.6 L102.7 96.6 L105 104.5 L98 99.8 L91 104.5 L93.3 96.6 L87 91.6 L94.8 91.6 Z" fill="${p.star}" stroke="${p.ink}" stroke-width="${n(line * 0.8)}" stroke-linejoin="round"/>`,
      );
      break;
  }
  if (mini) return out.join('');
  out.push(nose, openMouth);
  if (full) out.push(cheeks);
  return out.join('');
}

// ---- Confetti --------------------------------------------------------------------------

export interface Confetto {
  x: number;
  y: number;
  angle: number;
  colour: string;
}

/** The celebrate confetti: paper slips around the coach, centres on the 160 grid. */
export function confettiPieces(p: Palette = CSS_PALETTE): Confetto[] {
  const spots: [number, number, number][] = [
    [6, 40, -20],
    [150, 30, 25],
    [10, 110, 40],
    [156, 100, -30],
    [34, 16, 15],
    [136, 150, -10],
    [2, 150, 30],
  ];
  return spots.map(([x, y, angle], i) => ({ x, y, angle, colour: p.confetti[i % p.confetti.length] }));
}

export function confettoMarkup(c: Confetto, ink: string): string {
  return `<rect x="${c.x - 5}" y="${c.y - 3}" width="10" height="6" fill="${c.colour}" stroke="${ink}" stroke-width="2" transform="rotate(${c.angle} ${c.x} ${c.y})"/>`;
}

// ---- Whole figure ----------------------------------------------------------------------

export interface StickerSpec {
  /** Width of the card-white die-cut border stroke, in grid units. */
  card: number;
  /** Offset of the hard ink shadow under the sticker, down-right. */
  shadow: number;
}

export interface CoachSvgOptions {
  detail: Detail;
  mood?: Mood;
  palette?: Palette;
  /** Ink width; defaults to the tier's. */
  line?: number;
  /** Die-cut sticker outline (direction D). Omit for none. */
  sticker?: StickerSpec | null;
  /** Stacked-paper ink copy under each piece (direction A). */
  layers?: boolean;
  /** Sunglasses over the eyes: the coach mixing by himself (auto mix). */
  shades?: boolean;
}

/** The app coach (D + A): sticker outline outside, layer shadows inside. */
export const APP_STICKER: StickerSpec = { card: 20, shadow: 6 };
export const APP_VIEWBOX = '-4 4 172 184';
const TILT = 'rotate(-4 80 100)';

function stickerMarkup(shapes: Shape[], s: StickerSpec, line: number, p: Palette): string {
  const ink = s.card + 2 * line;
  const draw = (fill: string, width: number) =>
    shapes.map((sh) => filled(sh, fill, fill, width)).join('');
  return (
    `<g class="coach-sticker">` +
    `<g class="coach-sticker-shadow" transform="translate(${n(s.shadow)} ${n(s.shadow)})">${draw(p.ink, ink)}</g>` +
    `<g class="coach-sticker-ink">${draw(p.ink, ink)}</g>` +
    `<g class="coach-sticker-card">${draw(p.card, s.card)}</g>` +
    `</g>`
  );
}

interface Piece {
  name: string;
  shapes: Shape[];
  fill: (p: Palette) => string;
  /** Casts a layer shadow (the pocket is printed on the hoodie, so it doesn't). */
  layered: boolean;
  /** Drawn only at these tiers. */
  tiers?: Detail[];
  /** Extra unstroked details on top, drawn only at full. */
  details?: { shapes: Shape[]; fill: (p: Palette) => string };
}

const BODY_PIECES: Piece[] = [
  { name: 'hood', shapes: [HOOD], fill: (p) => p.hoodie, layered: true },
  { name: 'body', shapes: [BODY], fill: (p) => p.hoodie, layered: true },
  { name: 'pocket', shapes: [POCKET], fill: (p) => p.pocket, layered: false, tiers: ['full', 'mid'] },
];
const EARS_HEAD: Piece[] = [
  {
    name: 'ears',
    shapes: [EAR_L, EAR_R],
    fill: (p) => p.card,
    layered: true,
    details: { shapes: INNER_EARS, fill: (p) => p.cheek },
  },
  { name: 'head', shapes: [HEAD], fill: (p) => p.card, layered: true },
];
const HAT_CUPS: Piece[] = [
  { name: 'crown', shapes: [CROWN], fill: (p) => p.hat, layered: true },
  { name: 'brim', shapes: [BRIM], fill: (p) => p.hat, layered: true },
  { name: 'cups', shapes: [CUP_L, CUP_R], fill: (p) => p.cups, layered: true },
];

function pieceMarkup(piece: Piece, detail: Detail, line: number, layers: boolean, p: Palette): string {
  if (piece.tiers && !piece.tiers.includes(detail)) return '';
  const parts: string[] = [];
  for (const sh of piece.shapes) {
    if (layers && piece.layered) {
      parts.push(
        paint(
          filled(sh, p.ink, p.ink, line),
          `class="coach-layer-shadow" transform="translate(${LAYER_OFFSET} ${LAYER_OFFSET})"`,
        ),
      );
    }
    parts.push(filled(sh, piece.fill(p), p.ink, line));
  }
  if (piece.details && detail === 'full') {
    const fill = piece.details.fill(p);
    for (const sh of piece.details.shapes) parts.push(paint(sh, `class="coach-detail" fill="${fill}" stroke="none"`));
  }
  return `<g class="coach-${piece.name}">${parts.join('')}</g>`;
}

/**
 * The auto mix sunglasses: two ink lenses on a bar across the face, each with a card-white glint, over the eyes
 * (61, 96) and (99, 96). Drawn after the face and before the hat, so the brim sits on top.
 */
export function shadesMarkup(p: Palette = CSS_PALETTE, line = LINE.full): string {
  const lens = (x: number) =>
    `<path d="M${x - 19} 86 H${x + 17} Q${x + 19} 86 ${x + 18} 92 L${x + 15} 102 Q${x + 13} 110 ${x + 3} 110 H${x - 5} ` +
    `Q${x - 15} 110 ${x - 17} 102 L${x - 20} 92 Q${x - 21} 86 ${x - 19} 86 Z" fill="${p.ink}" stroke="${p.ink}" ` +
    `stroke-width="${n(line * 0.6)}" stroke-linejoin="round"/>`;
  return (
    `<g class="coach-shades">` +
    `<path d="M38 88 H122" stroke="${p.ink}" stroke-width="${n(Math.max(4, line))}" stroke-linecap="round"/>` +
    lens(61) +
    lens(99) +
    `<path class="coach-glint" d="M47 92 H55 L49 100 Z M85 92 H93 L87 100 Z" fill="${p.card}"/>` +
    `</g>`
  );
}

function figure(pieces: Piece[][], o: Required<Omit<CoachSvgOptions, 'sticker'>> & { sticker: StickerSpec | null }, head: boolean): string {
  const [body, earsHead, hat] = pieces;
  const sil = head ? SILHOUETTE_HEAD : [...SILHOUETTE_BODY, ...SILHOUETTE_HEAD];
  return (
    (o.sticker ? stickerMarkup(sil, o.sticker, o.line, o.palette) : '') +
    body.map((pc) => pieceMarkup(pc, o.detail, o.line, o.layers, o.palette)).join('') +
    earsHead.map((pc) => pieceMarkup(pc, o.detail, o.line, o.layers, o.palette)).join('') +
    `<g class="coach-face" data-mood="${o.mood}">${faceMarkup(o.mood, o.detail, o.palette, o.line)}</g>` +
    (o.shades ? shadesMarkup(o.palette, o.line) : '') +
    hat.map((pc) => pieceMarkup(pc, o.detail, o.line, o.layers, o.palette)).join('')
  );
}

function resolve(o: CoachSvgOptions) {
  return {
    detail: o.detail,
    mood: o.mood ?? 'neutral',
    palette: o.palette ?? CSS_PALETTE,
    line: o.line ?? LINE[o.detail],
    sticker: o.sticker === undefined ? APP_STICKER : o.sticker,
    layers: o.layers ?? true,
    shades: o.shades ?? false,
  };
}

/**
 * The whole coach: pieces back to front (hood, body, pocket, ears, head, face, crown, brim,
 * cups), each in its own group, tilted 4° like a sticker. An empty `.coach-confetti` group
 * sits on top for the celebrate burst.
 */
export function coachSvg(options: CoachSvgOptions): string {
  const o = resolve(options);
  return (
    `<svg class="coach-svg" viewBox="${APP_VIEWBOX}" width="100%" height="100%" overflow="visible" aria-hidden="true" focusable="false" data-detail="${o.detail}">` +
    `<g class="coach-tilt" transform="${TILT}">${figure([BODY_PIECES, EARS_HEAD, HAT_CUPS], o, false)}</g>` +
    `<g class="coach-confetti"></g>` +
    `</svg>`
  );
}

export interface HeadIconSpec {
  detail: Detail;
  line: number;
  sticker: StickerSpec;
  /** Head scale inside the square (0.9 at 32 and 16, 0.8 at large sizes). */
  scale: number;
}

/** Icon presets from CoachSizes (direction D, head only, no tile). */
export const ICON_16: HeadIconSpec = { detail: 'mini', line: 11, sticker: { card: 11, shadow: 3.3 }, scale: 0.9 };
export const ICON_32: HeadIconSpec = { detail: 'mini', line: 6.9375, sticker: { card: 11, shadow: 3.3 }, scale: 0.9 };
export const ICON_LARGE: HeadIconSpec = { detail: 'full', line: 4.5, sticker: { card: 20, shadow: 6 }, scale: 0.8 };

/** The head as a die-cut sticker on a transparent square: the favicon and logo mark. */
export function headIconSvg(spec: HeadIconSpec, palette: Palette, size?: number, background?: string): string {
  const o = { ...resolve({ detail: spec.detail, palette, line: spec.line, sticker: spec.sticker, layers: false }) };
  const dims = size ? ` width="${size}" height="${size}"` : '';
  const bg = background ? `<rect x="6" y="6" width="148" height="148" fill="${background}"/>` : '';
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="6 6 148 148"${dims}>` +
    bg +
    `<g transform="translate(80 80) scale(${spec.scale}) translate(-80 -76) rotate(-4 80 80)">` +
    figure([[], EARS_HEAD, HAT_CUPS], o, true) +
    `</g></svg>\n`
  );
}
