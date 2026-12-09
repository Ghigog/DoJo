/** One revolution of the record is 1.8 s of audio (33⅓ rpm). */
export const SECONDS_PER_REVOLUTION = 1.8;
/** One wheel notch turns the record 30°. */
export const DEGREES_PER_NOTCH = 30;

export function angleFor(seconds: number): number {
  return (seconds / SECONDS_PER_REVOLUTION) * 360;
}

/** Audio seconds a number of wheel notches scratches (positive = forward). */
export function secondsForNotches(notches: number): number {
  return (notches * DEGREES_PER_NOTCH * SECONDS_PER_REVOLUTION) / 360;
}

/** Degrees of a point around a centre, clockwise from the x axis (screen y points down). */
export function pointerAngle(x: number, y: number, cx: number, cy: number): number {
  return (Math.atan2(y - cy, x - cx) * 180) / Math.PI;
}

/** Shortest turn from one angle to another, in (-180, 180]; clockwise is positive. */
export function angleDelta(from: number, to: number): number {
  let d = (to - from) % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}

/** Audio seconds a turn of the record by hand scratches (clockwise = forward). */
export function secondsForDegrees(degrees: number): number {
  return (degrees / 360) * SECONDS_PER_REVOLUTION;
}
