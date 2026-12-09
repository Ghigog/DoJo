/** Crossfader travel is -1 (deck A) to 1 (deck B): 2 units end to end. */
const BASE_SPEED = 0.125; // one tap crosses the full 2 units in about 16 s
export const MAX_LEVEL = 5; // five taps: 2 units per second, end to end in 1 s

/** Speed in units per second for a fade `level` taps strong: each tap doubles it, up to MAX_LEVEL. */
export function crossfadeSpeed(level: number): number {
  const n = Math.min(MAX_LEVEL, Math.abs(Math.trunc(level)));
  return n === 0 ? 0 : BASE_SPEED * 2 ** (n - 1);
}

/** Next signed level after a tap toward `direction`: same way speeds up, the other way slows to a stop, then reverses. */
export function tapLevel(level: number, direction: -1 | 1): number {
  return Math.max(-MAX_LEVEL, Math.min(MAX_LEVEL, level + direction));
}

/** Next crossfader value, moving `direction` (-1 toward A, 1 toward B, 0 still) at `speed` units per second for dtMs. */
export function crossfadeStep(value: number, direction: number, speed: number, dtMs: number): number {
  if (direction === 0) return value;
  const next = value + Math.sign(direction) * speed * (dtMs / 1000);
  return Math.min(1, Math.max(-1, next));
}
