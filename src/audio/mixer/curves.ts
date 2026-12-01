export const EQ_MIN_DB = -40;
export const EQ_MAX_DB = 6;

function clamp(v: number, lo: number, hi: number): number {
  return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : 0;
}

/** Equal-power crossfade: x=-1 → A only, x=1 → B only, x=0 → both ≈0.707. */
export function crossfadeGains(x: number): { a: number; b: number } {
  const t = (clamp(x, -1, 1) + 1) / 2;
  return { a: Math.cos((t * Math.PI) / 2), b: Math.sin((t * Math.PI) / 2) };
}

/** EQ knob (-1..1) to dB: -1 → -40 (near silence), 0 → 0, +1 → +6. */
export function eqValueToDb(v: number): number {
  const c = clamp(v, -1, 1);
  return c < 0 ? -c * EQ_MIN_DB : c * EQ_MAX_DB;
}
