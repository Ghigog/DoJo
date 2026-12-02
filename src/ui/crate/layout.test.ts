import { describe, expect, it } from 'vitest';
import {
  CARD_W,
  CARD_H,
  NESTED_SCALE,
  STAGE_H,
  STAGE_W,
  backTagBox,
  nestDropTransform,
  nestStagger,
  nestedStackBox,
  CARD_WINDOW,
  cardRotateX,
  cardTransform,
  formatLength,
  nearestTape,
  stageScale,
  tapePlace,
  tapeStep,
  thumbForFraction,
  windowStart,
} from './layout';

describe('cards', () => {
  it('fold forward in front of the thumb, 44° growing to 60°, and the thumbed card flexes −5°', () => {
    expect(cardRotateX(9, 10, null)).toBeCloseTo(-45.2);
    expect(cardRotateX(0, 30, null)).toBe(-60);
    expect(cardRotateX(10, 10, null)).toBe(-5);
    expect(cardRotateX(11, 10, null)).toBe(1);
    expect(cardRotateX(20, 10, null)).toBe(2);
  });

  it('settle once one is pulled', () => {
    expect(cardRotateX(3, 10, 5)).toBe(-14);
    expect(cardRotateX(7, 10, 5)).toBe(2);
  });

  it('curve x = ±0.12·j², 12 px apart in depth, mirrored per deck', () => {
    expect(cardTransform(5, 5, 0, null, 'B')).toBe('translate3d(3.0px, 0, -60px) rotateY(-4.0deg) rotateX(2.0deg)');
    expect(cardTransform(5, 5, 0, null, 'A')).toBe('translate3d(-3.0px, 0, -60px) rotateY(4.0deg) rotateX(2.0deg)');
  });

  it('map pointer height to a card: higher is further back', () => {
    expect(thumbForFraction(0, 34)).toBe(33);
    expect(thumbForFraction(1, 34)).toBe(0);
    expect(thumbForFraction(0.5, 3)).toBe(1);
    expect(thumbForFraction(-2, 3)).toBe(2);
    expect(thumbForFraction(0.5, 0)).toBe(0);
  });

  it('gives every album an equal band, so the very bottom lands on the front card', () => {
    expect(thumbForFraction(0.99, 40)).toBe(0);
    expect(thumbForFraction(1 - 1 / 40 + 0.001, 40)).toBe(0);
    expect(thumbForFraction(1 - 1 / 40 - 0.001, 40)).toBe(1);
    expect(thumbForFraction(0.001, 40)).toBe(39);
  });

  it('window long crates around the thumb', () => {
    expect(windowStart(20, 15)).toBe(0);
    expect(windowStart(200, 5)).toBe(0);
    expect(windowStart(200, 100)).toBe(90);
    expect(windowStart(200, 199)).toBe(200 - CARD_WINDOW);
  });
});

describe('tapes', () => {
  it('stack 48 px apart, tighter for long albums', () => {
    expect(tapeStep(6)).toBe(48);
    expect(tapeStep(20)).toBe(24);
    expect(tapeStep(60)).toBe(17);
  });

  it('come out toward the centre and lift the raised one 40 px', () => {
    const a = tapePlace(2, 6, true, false, 'A');
    const b = tapePlace(2, 6, true, true, 'B');
    expect(a.x).toBeGreaterThan(300);
    expect(b.x).toBeLessThan(600);
    expect(a.y).toBe(150 + 96);
    expect(b).toMatchObject({ hx: -16, hy: -40, rot: 0 });
    expect(tapePlace(2, 6, false, false, 'A')).toMatchObject({ x: 300, y: 276, scale: 0.6, delay: 0 });
  });

  it('finds the nearest tape', () => {
    expect(nearestTape(190, [150, 198, 246])).toBe(1);
  });
});

describe('helpers', () => {
  it('formatLength', () => {
    expect(formatLength(222.4)).toBe('3:42');
    expect(formatLength(undefined)).toBe('');
  });

  it('stageScale fits the viewport, never above 1', () => {
    expect(stageScale(1920, 1080)).toBe(1);
    expect(stageScale(1280, 600)).toBeCloseTo(584 / 720);
    expect(stageScale(390, 844)).toBeCloseTo(358 / 730);
  });
});

describe('nested artist → album level', () => {
  const inside = (b: { l: number; t: number; w: number; h: number }) => {
    expect(b.l).toBeGreaterThanOrEqual(0);
    expect(b.t).toBeGreaterThanOrEqual(0);
    expect(b.l + b.w).toBeLessThanOrEqual(STAGE_W);
    expect(b.t + b.h).toBeLessThanOrEqual(STAGE_H);
  };

  it.each(['A', 'B'] as const)('keeps the back tag and nested stack inside the stage, tag above (%s)', (side) => {
    const stack = nestedStackBox(side);
    const tag = backTagBox(side);
    expect(stack.w).toBeCloseTo(CARD_W * NESTED_SCALE);
    expect(stack.h).toBeCloseTo(CARD_H * NESTED_SCALE);
    inside(stack);
    inside(tag);
    expect(tag.t + tag.h).toBeLessThanOrEqual(stack.t);
  });

  it('drops the artist stack down and back', () => {
    expect(nestDropTransform()).toBe('translateY(90px) scale(0.86)');
  });

  it('staggers 22 ms per card, capped so 30 cards finish in about 320 ms', () => {
    expect(nestStagger(0)).toBe(0);
    expect(nestStagger(3) - nestStagger(2)).toBe(22);
    const last = nestStagger(29);
    expect(last).toBeLessThanOrEqual(120);
    expect(last + 200).toBeLessThanOrEqual(320);
  });
});
