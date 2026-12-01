export interface Pose {
  /** Vertical offset in px (negative lifts the character). */
  y: number;
  scaleX: number;
  scaleY: number;
  /** Tilt in degrees. */
  rotate: number;
}

export const REST_POSE: Pose = { y: 0, scaleX: 1, scaleY: 1, rotate: 0 };
export const MAX_BOB_PX = 18;
export const SWAY_DEG = 3;
export const SWAY_PERIOD_MS = 1600;

const clamp01 = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);

/** Level (0..1) to a bob: harder level lifts higher and squashes more. Rests when not playing. */
export function poseForLevel(level: number, playing: boolean): Pose {
  if (!playing) return REST_POSE;
  const l = clamp01(level);
  return {
    y: l === 0 ? 0 : -MAX_BOB_PX * l,
    scaleX: 1 + 0.08 * l,
    scaleY: 1 - 0.1 * l,
    rotate: 0,
  };
}

/** Reduced motion: no bounce, only a slow two-frame sway while playing. */
export function reducedPose(playing: boolean, nowMs: number): Pose {
  if (!playing) return REST_POSE;
  const left = Math.floor(nowMs / (SWAY_PERIOD_MS / 2)) % 2 === 0;
  return { ...REST_POSE, rotate: left ? -SWAY_DEG : SWAY_DEG };
}
