/**
 * Trackpads keep sending wheel events after the fingers lift (macOS "momentum"), each a
 * little smaller than the last. A record has no momentum: lifting the hand lets it play.
 * So once the deltas only shrink, the rest of the gesture is momentum and is ignored.
 */

/** Wheel events further apart than this start a new gesture. */
export const GESTURE_GAP_MS = 80;
/** Shrinking deltas in a row that mark momentum. */
const SHRINKING_RUN = 3;
/** Over that run the delta must fall by at least this factor (a steady mouse wheel does not). */
const MIN_FALL = 1.15;
/** `from`: a run must start at least this big (same unit as the sizes) to be momentum. */
/** A delta this much bigger than the last means the fingers are pushing again. */
const PUSH = 1.1;

export interface MomentumFilter {
  /** One wheel event's size (any unit) at `time` ms; true when it is momentum, not a hand. */
  isMomentum(size: number, time: number): boolean;
}

export function createMomentumFilter({ from = 0 }: { from?: number } = {}): MomentumFilter {
  let history: number[] = [];
  let lastTime = -Infinity;
  let coasting = false;
  return {
    isMomentum(size, time) {
      const abs = Math.abs(size);
      const last = history[history.length - 1];
      if (time - lastTime > GESTURE_GAP_MS || (coasting && abs > last * PUSH)) {
        history = [];
        coasting = false;
      }
      lastTime = time;
      history.push(abs);
      if (history.length > SHRINKING_RUN + 1) history.shift();
      if (coasting) return true;
      if (history.length === SHRINKING_RUN + 1) {
        const shrinking = history.every((h, i) => i === 0 || h <= history[i - 1]);
        if (shrinking && history[0] >= from && history[0] >= history[SHRINKING_RUN] * MIN_FALL) coasting = true;
      }
      return coasting;
    },
  };
}
