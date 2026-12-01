/** Wheel units that make one notch, by `WheelEvent.deltaMode` (pixels, lines, pages). */
const PER_NOTCH = [100, 3, 1];

export interface WheelAccumulator {
  /** Adds one wheel event; returns whole notches (positive = scrolled up). Remainder carries over. */
  add(event: { deltaY: number; deltaMode: number }): number;
}

export function createWheelAccumulator(): WheelAccumulator {
  let pending = 0;
  return {
    add({ deltaY, deltaMode }) {
      // Accumulate in raw wheel units (not notches) so integer deltas sum exactly.
      const size = PER_NOTCH[deltaMode] ?? PER_NOTCH[0];
      pending += -deltaY;
      const notches = Math.trunc(pending / size);
      pending -= notches * size;
      return notches + 0; // normalise -0
    },
  };
}
