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
