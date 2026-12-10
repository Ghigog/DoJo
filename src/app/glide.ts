import { crossfadeSpeed, tapLevel } from './crossfade';

/**
 * A control the keys can glide and snap: the crossfader, an EQ knob or a channel fader.
 * `stops` (sorted, min and max included) are where a glide comes to rest and where Alt jumps:
 * the ends, plus the default for the knobs and faders (Flat, 80%).
 */
export interface KeyControl {
  readonly min: number;
  readonly max: number;
  readonly stops: readonly number[];
  getValue(): number;
  /** Moves the control and its sound, quietly. */
  setValue(value: number): void;
  /** The grabbed look (and value bubble) while the keys drive it. */
  setHeld(held: boolean): void;
  /** Jumps to `value` in one move, with a blip and a glimpse of the value. */
  jump(value: number): void;
}

/** The next stop past `value` going `direction`, or null when already at the end. */
export function nextStop(stops: readonly number[], value: number, direction: -1 | 1): number | null {
  const EPS = 1e-6;
  if (direction > 0) return stops.find((s) => s > value + EPS) ?? null;
  for (let i = stops.length - 1; i >= 0; i--) if (stops[i] < value - EPS) return stops[i];
  return null;
}

interface Run {
  /** Taps strong, signed by direction. */
  level: number;
  /** Exact, unrounded position: the control snaps to its step grid, a slow glide must not stall on it. */
  position: number;
  /** What the control read back after our last move, to spot a hand (or a reset) on it. */
  lastSet: number;
  /** Where this glide comes to rest. */
  end: number;
}

export interface GlideTap {
  /** Taps this press counts for: 2 with Shift, so the speed doubles. */
  taps?: number;
  /** Where a new glide stops instead of the next stop (Q / E fading back in to the old level). */
  end?: number;
}

/**
 * Key glides, like the crossfader's A / D: a tap sets the control moving slowly, each tap the same
 * way doubles the speed, a tap the other way halves it, stops it, then turns it round. A glide
 * runs on its own until the next stop. One animation loop drives every running control.
 */
export function createGlides(onStop?: (control: KeyControl) => void) {
  const runs = new Map<KeyControl, Run>();
  let raf = 0;
  let lastFrame = 0;

  function stop(control: KeyControl) {
    if (!runs.delete(control)) return false;
    control.setHeld(false);
    onStop?.(control);
    if (runs.size === 0 && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    return true;
  }

  function frame(now: number) {
    raf = 0;
    const dt = now - lastFrame;
    lastFrame = now;
    for (const [control, run] of [...runs]) {
      // Someone dragged, wheeled or reset it: leave their value alone.
      if (control.getValue() !== run.lastSet) {
        stop(control);
        continue;
      }
      const direction = Math.sign(run.level);
      const speed = crossfadeSpeed(run.level) * ((control.max - control.min) / 2);
      const next = run.position + direction * speed * (dt / 1000);
      const arrived = direction > 0 ? next >= run.end : next <= run.end;
      run.position = arrived ? run.end : next;
      control.setValue(run.position);
      run.lastSet = control.getValue();
      if (arrived) stop(control);
    }
    if (runs.size > 0) raf = requestAnimationFrame(frame);
  }

  function ensureLoop() {
    if (raf) return;
    lastFrame = performance.now();
    raf = requestAnimationFrame(frame);
  }

  /** A tap toward `direction`. Returns false when it did nothing (already at that end). */
  function tap(control: KeyControl, direction: -1 | 1, { taps = 1, end }: GlideTap = {}): boolean {
    const run = runs.get(control);
    if (!run) {
      const value = control.getValue();
      const to = end ?? nextStop(control.stops, value, direction);
      if (to === null || (direction > 0 ? to <= value : to >= value)) return false;
      let level = 0;
      for (let i = 0; i < taps; i++) level = tapLevel(level, direction);
      runs.set(control, { level, position: value, lastSet: value, end: to });
      control.setHeld(true);
      ensureLoop();
      return true;
    }
    // The other way slows it down to a stop (never straight past it: the next tap turns it round).
    for (let i = 0; i < taps; i++) {
      run.level = tapLevel(run.level, direction);
      if (run.level === 0) return stop(control);
    }
    return true;
  }

  /** Stops any glide and jumps to the next stop toward `direction`. */
  function snap(control: KeyControl, direction: -1 | 1, to?: number): boolean {
    stop(control);
    const target = to ?? nextStop(control.stops, control.getValue(), direction);
    if (target === null || target === control.getValue()) return false;
    control.jump(target);
    return true;
  }

  return {
    tap,
    snap,
    stop,
    /** -1 / 1 while `control` glides that way, 0 when it is still. */
    direction: (control: KeyControl) => Math.sign(runs.get(control)?.level ?? 0),
    stopAll() {
      for (const control of [...runs.keys()]) stop(control);
    },
  };
}
