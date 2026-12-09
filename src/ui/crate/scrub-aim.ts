import { thumbForFraction } from './layout';

/** How long the pointer must rest on a card before moving down toward it no longer flicks forward. */
export const SETTLE_MS = 160;

/**
 * Turns pointer positions over the scrub strip into the card under the thumb.
 * Moving up flicks back, moving down flicks forward, like fingers in a crate.
 * Once the pointer has rested on a card (`settle`), moving further down is read
 * as heading for that card to click it, so the thumb holds until the pointer
 * rests again or comes back up. A sweep that never rests still flicks all the
 * way, and leaving the strip at the bottom mid-sweep lands on the front card.
 * Pure: the caller runs the settle timer.
 */
export interface ScrubAim {
  /** The pointer at fraction `f` (0 top, 1 bottom) of the strip; returns the card to show. */
  move(f: number): number;
  /** The pointer has rested `SETTLE_MS`: the card under it sticks. Returns the card to show. */
  settle(): number;
  /** The pointer left the strip; returns the card to show. */
  leave(edge: 'top' | 'bottom' | 'side'): number;
  /** Starts over at `thumb` with `count` cards (crate opened, cards changed, wheel or keys moved the thumb). */
  reset(thumb: number, count: number): void;
  /** True while a rested card holds against a downward move. */
  holding(): boolean;
}

export function createScrubAim(thumb = 0, count = 0): ScrubAim {
  let shown = thumb;
  let n = count;
  /** Fraction where the pointer last rested; null when nothing rests. */
  let restedAt: number | null = null;
  let lastF: number | null = null;
  let held = false;

  return {
    move(f) {
      lastF = f;
      if (n <= 0) return shown;
      held = restedAt !== null && f > restedAt;
      if (!held) {
        restedAt = null;
        shown = thumbForFraction(f, n);
      }
      return shown;
    },
    settle() {
      if (lastF === null || n <= 0) return shown;
      shown = thumbForFraction(lastF, n);
      restedAt = lastF;
      held = false;
      return shown;
    },
    leave(edge) {
      const wasHeld = held;
      lastF = null;
      restedAt = null;
      held = false;
      if (n <= 0 || wasHeld) return shown;
      if (edge === 'bottom') shown = 0;
      else if (edge === 'top') shown = n - 1;
      return shown;
    },
    reset(t, c) {
      shown = t;
      n = c;
      restedAt = null;
      lastF = null;
      held = false;
    },
    holding: () => held,
  };
}
