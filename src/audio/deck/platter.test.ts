import { describe, expect, it } from 'vitest';
import {
  createPlatter,
  initialPlatter,
  MAX_RATE,
  moveHand,
  positionAfter,
  pushHand,
  release,
  turningPlatter,
} from './platter';

const SR = 48000;

describe('platter', () => {
  it('glides a wheel notch over the gap as one steady turn', () => {
    const s = initialPlatter(10, 100);
    const p = createPlatter(s, SR);
    moveHand(s, 10.1, 0.05); // 0.1 s of track in 50 ms: twice normal speed
    const speeds: number[] = [];
    for (let i = 0; i < SR * 0.05; i++) speeds.push(p.step());
    // Once the low-pass has caught up, the record turns at a steady 2x.
    expect(speeds[Math.round(SR * 0.045)]).toBeCloseTo(2, 0);
    // Speed never jumps from one sample to the next.
    for (let i = 1; i < speeds.length; i++) expect(Math.abs(speeds[i] - speeds[i - 1])).toBeLessThan(0.01);
    p.advance(SR * 0.1);
    expect(s.position).toBeCloseTo(10.1, 4);
  });

  it('turns backwards when the hand pulls back', () => {
    const s = initialPlatter(10, 100);
    const p = createPlatter(s, SR);
    moveHand(s, 9.9, 0.05);
    p.advance(SR * 0.03);
    expect(p.step()).toBeLessThan(0);
  });

  it('folds an unfinished glide into the next move', () => {
    const s = initialPlatter(0, 100);
    const p = createPlatter(s, SR);
    moveHand(s, 1, 0.1);
    p.advance(SR * 0.05);
    moveHand(s, 2, 0.1);
    expect(s.glide).toBeCloseTo(1.5, 3);
    p.advance(SR * 0.6); // 15x asked for, 6x allowed
    expect(s.position).toBeCloseTo(2, 3);
  });

  it('never turns faster than the limit', () => {
    const s = initialPlatter(0, 100);
    const p = createPlatter(s, SR);
    moveHand(s, 50, 0.01);
    for (let i = 0; i < 1000; i++) expect(Math.abs(p.step())).toBeLessThanOrEqual(MAX_RATE + 1e-9);
  });

  it('spins up to the motor speed when let go', () => {
    const s = initialPlatter(5, 100);
    const p = createPlatter(s, SR);
    release(s, 1.04);
    p.advance(SR * 0.1);
    expect(p.step()).toBeCloseTo(1.04, 3);
  });

  it('stays inside the track', () => {
    const s = initialPlatter(0.01, 100);
    const p = createPlatter(s, SR);
    moveHand(s, -5, 0.01);
    p.advance(SR * 0.2);
    expect(s.position).toBeGreaterThanOrEqual(0);
    expect(s.position).toBeCloseTo(0, 4);
  });

  it('predicts where a released record will be without changing the report', () => {
    const s = initialPlatter(5, 100);
    release(s, 1);
    const copy = { ...s };
    const later = positionAfter(s, 0.5, SR);
    expect(s).toEqual(copy);
    createPlatter(copy, SR).advance(SR * 0.5);
    expect(later).toBeCloseTo(copy.position, 9);
  });

  it('starts a turning record at full speed from its first sample', () => {
    const s = turningPlatter(5, 1.04, 100, SR);
    const p = createPlatter(s, SR);
    for (let i = 0; i < 100; i++) expect(p.step()).toBeCloseTo(1.04, 6);
    p.advance(SR - 100);
    expect(s.position).toBeCloseTo(5 + 1.04, 6);
  });

  it('pushes a turning record on without stopping it, landing exactly that far ahead', () => {
    const s = turningPlatter(5, 1, 100, SR);
    const p = createPlatter(s, SR);
    pushHand(s, 0.02, 0.05);
    pushHand(s, 0.01, 0.05); // pushes add up
    let slowest = Infinity;
    for (let i = 0; i < SR; i++) slowest = Math.min(slowest, p.step());
    expect(slowest).toBeGreaterThan(0.99); // never held still
    expect(s.position).toBeCloseTo(5 + 1 + 0.03, 4);
  });

  it('holds a turning record back for a moment when pushed backwards', () => {
    const s = turningPlatter(5, 1, 100, SR);
    const p = createPlatter(s, SR);
    pushHand(s, -0.05, 0.1);
    p.advance(SR);
    expect(s.position).toBeCloseTo(5 + 1 - 0.05, 4);
    expect(s.held).toBe(false);
  });
});
