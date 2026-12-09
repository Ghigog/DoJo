import { describe, expect, it } from 'vitest';
import { tempoRatio } from './tempo';

describe('tempoRatio', () => {
  it('maps percent to ratio', () => {
    expect(tempoRatio(20)).toBeCloseTo(1.2);
    expect(tempoRatio(-20)).toBeCloseTo(0.8);
    expect(tempoRatio(0)).toBe(1);
  });
  it('clamps beyond ±20', () => {
    expect(tempoRatio(30)).toBeCloseTo(1.2);
    expect(tempoRatio(-30)).toBeCloseTo(0.8);
  });
  it('treats non-finite as neutral', () => {
    expect(tempoRatio(NaN)).toBe(1);
  });
});
