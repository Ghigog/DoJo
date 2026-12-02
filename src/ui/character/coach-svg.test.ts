import { describe, expect, it } from 'vitest';
import {
  CSS_PALETTE,
  ICON_16,
  LINE,
  MOODS,
  coachSvg,
  confettiPieces,
  detailForSize,
  faceMarkup,
  headIconSvg,
  paletteFromTokens,
} from './coach-svg';
import tokens from '../../styles/tokens.css?raw';
import favicon from '../../../public/favicon.svg?raw';

describe('detailForSize', () => {
  it('is full at 96 px and up', () => {
    expect(detailForSize(96)).toBe('full');
    expect(detailForSize(400)).toBe('full');
  });
  it('is mid from 48 to 95 px', () => {
    expect(detailForSize(48)).toBe('mid');
    expect(detailForSize(95.9)).toBe('mid');
  });
  it('is mini under 48 px', () => {
    expect(detailForSize(47.9)).toBe('mini');
    expect(detailForSize(16)).toBe('mini');
  });
  it('falls back to full for unknown sizes', () => {
    expect(detailForSize(NaN)).toBe('full');
  });
});

describe('coachSvg', () => {
  const order = (svg: string) =>
    [...svg.matchAll(/class="coach-(hood|body|pocket|ears|head|face|crown|brim|cups)"/g)].map((m) => m[1]);

  it('stacks the pieces back to front, each in its own group', () => {
    expect(order(coachSvg({ detail: 'full' }))).toEqual([
      'hood', 'body', 'pocket', 'ears', 'head', 'face', 'crown', 'brim', 'cups',
    ]);
  });
  it('uses the tier line width', () => {
    expect(coachSvg({ detail: 'full' })).toContain(`stroke-width="${LINE.full}"`);
    expect(coachSvg({ detail: 'mid' })).toContain('stroke-width="7"');
    expect(coachSvg({ detail: 'mini' })).toContain('stroke-width="10"');
  });
  it('draws the sticker as an ink shadow, an ink outline and a card border', () => {
    const svg = coachSvg({ detail: 'full' });
    expect(svg).toContain('class="coach-sticker-shadow" transform="translate(6 6)"');
    expect(svg).toContain('stroke-width="29"'); // 20 card + 2 × 4.5 ink
    expect(svg).toContain('stroke-width="20"');
  });
  it('puts an offset ink copy under each layered piece, not the pocket', () => {
    const svg = coachSvg({ detail: 'full' });
    expect(svg.match(/coach-layer-shadow/g)).toHaveLength(9); // hood, body, 2 ears, head, crown, brim, 2 cups
    const pocket = /<g class="coach-pocket">(.*?)<\/g>/.exec(svg)![1];
    expect(pocket).not.toContain('coach-layer-shadow');
    expect(coachSvg({ detail: 'full', layers: false })).not.toContain('coach-layer-shadow');
  });
  it('drops inner ears at mid and the pocket at mini', () => {
    expect(coachSvg({ detail: 'full' })).toContain('coach-detail');
    expect(coachSvg({ detail: 'mid' })).not.toContain('coach-detail');
    expect(coachSvg({ detail: 'mid' })).toContain('class="coach-pocket"');
    expect(coachSvg({ detail: 'mini' })).not.toContain('class="coach-pocket"');
  });
  it('only uses token colours', () => {
    expect(coachSvg({ detail: 'full', mood: 'celebrate' })).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });
});

describe('faceMarkup', () => {
  it('has shines and cheeks only at full', () => {
    const full = faceMarkup('neutral', 'full');
    expect(full).toContain('coach-shine');
    expect(full).toContain('coach-cheek');
    const mid = faceMarkup('neutral', 'mid');
    expect(mid).not.toContain('coach-shine');
    expect(mid).not.toContain('coach-cheek');
    expect(mid).toContain('coach-mouth');
  });
  it('is just two big eyes at mini', () => {
    const mini = faceMarkup('neutral', 'mini');
    expect(mini.match(/coach-eye/g)).toHaveLength(2);
    expect(mini).toContain('rx="10" ry="13"');
    expect(mini).not.toContain('coach-mouth');
    expect(mini).not.toContain('coach-nose');
  });
  it('draws a distinct face per mood', () => {
    const faces = MOODS.map((m) => faceMarkup(m, 'full'));
    expect(new Set(faces).size).toBe(4);
    expect(faces[3]).toContain(CSS_PALETTE.star);
  });
  it('rests hmm at mini so the face stays readable', () => {
    expect(faceMarkup('hmm', 'mini')).toBe(faceMarkup('neutral', 'mini'));
  });
});

describe('confettiPieces', () => {
  it('uses the tool colours', () => {
    const colours = new Set(confettiPieces().map((c) => c.colour));
    expect(colours.size).toBe(5);
    for (const c of colours) expect(c).toMatch(/^var\(--color-tool-/);
  });
});

describe('icons', () => {
  it('parses literal colours from tokens.css', () => {
    const p = paletteFromTokens(tokens);
    expect(p.ink).toMatch(/^#[0-9A-F]{6}$/);
    expect(p.hat).toBe(/--color-tool-crossfader:\s*(#\w+)/.exec(tokens)![1].toUpperCase());
  });
  it('keeps public/favicon.svg in sync with the builder (run node scripts/render-icons.ts)', () => {
    expect(favicon).toBe(headIconSvg(ICON_16, paletteFromTokens(tokens)));
  });
  it('draws the favicon as the head only, with no CSS variables', () => {
    const svg = headIconSvg(ICON_16, paletteFromTokens(tokens));
    expect(svg).not.toContain('var(');
    expect(svg).not.toContain('coach-hood');
    expect(svg).not.toContain('coach-mouth');
  });
});
