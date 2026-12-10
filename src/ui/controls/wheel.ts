/** Wheel units that make one notch, by `WheelEvent.deltaMode` (pixels, lines, pages). */
const PER_NOTCH = [100, 3, 1];

export interface WheelAccumulator {
  /** Adds one wheel event; returns whole notches (positive = scrolled up). Remainder carries over. */
  add(event: { deltaY: number; deltaMode: number }): number;
}

/**
 * +1 when a negative deltaY means "up" (classic wheel), -1 under natural scrolling,
 * where swiping fingers up gives a positive deltaY. Safari's flag wins; otherwise macOS is assumed natural.
 */
export function wheelDirection({ invertedFromDevice, isMac }: { invertedFromDevice?: boolean; isMac: boolean }): 1 | -1 {
  return (invertedFromDevice ?? isMac) ? -1 : 1;
}

/**
 * One wheel event as a deltaY for a control (negative = raise), with `direction` from
 * `wheelDirection` already known. Up/down always works. On a horizontal control a mostly
 * sideways swipe (a trackpad's two fingers, a tilt wheel) works too: right raises, the way
 * the thumb moves. Shift+wheel, which browsers send as deltaX, still reads as up/down.
 */
export function wheelDelta({
  deltaX,
  deltaY,
  shiftKey,
  direction,
  horizontal,
}: {
  deltaX: number;
  deltaY: number;
  shiftKey: boolean;
  direction: 1 | -1;
  horizontal: boolean;
}): number {
  if (shiftKey && !deltaY) return deltaX * direction;
  if (horizontal && Math.abs(deltaX) > Math.abs(deltaY)) return -deltaX * direction;
  return deltaY * direction;
}

/** One wheel event as fractional notches, positive = scrolled up; for smooth, unstepped input. */
export function wheelNotches({ deltaY, deltaMode }: { deltaY: number; deltaMode: number }): number {
  return -deltaY / (PER_NOTCH[deltaMode] ?? PER_NOTCH[0]) + 0;
}

export function createWheelAccumulator(pixelsPerNotch = PER_NOTCH[0]): WheelAccumulator {
  const perNotch = [pixelsPerNotch, PER_NOTCH[1], PER_NOTCH[2]];
  let pending = 0;
  return {
    add({ deltaY, deltaMode }) {
      // Accumulate in raw wheel units (not notches) so integer deltas sum exactly.
      const size = perNotch[deltaMode] ?? perNotch[0];
      pending += -deltaY;
      const notches = Math.trunc(pending / size);
      pending -= notches * size;
      return notches + 0; // normalise -0
    },
  };
}
