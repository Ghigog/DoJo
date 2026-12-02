/** Crossfader travel is -1 (deck A) to 1 (deck B): 2 units end to end. */
const START_SPEED = 0.25; // a plain tap crosses the full 2 units in about 8 s
const MAX_SPEED = 2; // units per second, reached after RAMP_MS of holding
const RAMP_MS = 1500;

/** Speed in units per second after holding a key for heldMs: eases from slow to the cap. */
export function crossfadeSpeed(heldMs: number): number {
  const t = Math.min(1, Math.max(0, heldMs) / RAMP_MS);
  return START_SPEED + (MAX_SPEED - START_SPEED) * t;
}

/** Next crossfader value, moving `direction` (-1 toward A, 1 toward B, 0 still) at `speed` units per second for dtMs. */
export function crossfadeStep(value: number, direction: number, speed: number, dtMs: number): number {
  if (direction === 0) return value;
  const next = value + Math.sign(direction) * speed * (dtMs / 1000);
  return Math.min(1, Math.max(-1, next));
}
