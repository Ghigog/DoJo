import { describe, expect, it } from 'vitest';
import { MAX_BOB_PX, REST_POSE, SWAY_DEG, poseForLevel, reducedPose } from './pose';

describe('poseForLevel', () => {
  it('rests when not playing, whatever the level', () => {
    expect(poseForLevel(1, false)).toEqual(REST_POSE);
  });
  it('bobs harder at higher levels', () => {
    const low = poseForLevel(0.2, true);
    const high = poseForLevel(0.9, true);
    expect(high.y).toBeLessThan(low.y);
    expect(high.scaleY).toBeLessThan(low.scaleY);
    expect(high.scaleX).toBeGreaterThan(low.scaleX);
  });
  it('clamps out-of-range and invalid levels', () => {
    expect(poseForLevel(5, true).y).toBe(-MAX_BOB_PX);
    expect(poseForLevel(-1, true)).toEqual(REST_POSE);
    expect(poseForLevel(NaN, true)).toEqual(REST_POSE);
  });
});

describe('reducedPose', () => {
  it('stays still when not playing', () => {
    expect(reducedPose(false, 0)).toEqual(REST_POSE);
  });
  it('only tilts, alternating between two frames, never bounces', () => {
    const a = reducedPose(true, 0);
    const b = reducedPose(true, 1000);
    expect(a.rotate).toBe(-SWAY_DEG);
    expect(b.rotate).toBe(SWAY_DEG);
    expect(a.y).toBe(0);
    expect(a.scaleY).toBe(1);
  });
});
