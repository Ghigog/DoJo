import { describe, expect, it } from 'vitest';
import { tempoRatio } from './tempo';

describe('tempoRatio', () => {
  it('maps percent to ratio', () => {
    expect(tempoRatio(8)).toBeCloseTo(1.08);
    expect(tempoRatio(-8)).toBeCloseTo(0.92);
    expect(tempoRatio(0)).toBe(1);
  });
  it('clamps beyond ±8', () => {
    expect(tempoRatio(20)).toBeCloseTo(1.08);
    expect(tempoRatio(-20)).toBeCloseTo(0.92);
  });
  it('treats non-finite as neutral', () => {
    expect(tempoRatio(NaN)).toBe(1);
  });
});
