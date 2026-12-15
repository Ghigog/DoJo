/**
 * The record under the hand, sample by sample. Pure: the scratch worklet runs it to
 * play the track at a varying, signed speed, and the main thread runs a copy forward
 * from the worklet's last report to know where the record will be at a given time.
 *
 * The hand sets a target that glides to each new spot over the time between moves, so a
 * chunky mouse wheel plays as a steady turn; the record follows the target through a
 * short low-pass, so its speed never jumps (no clicks). Let go and the motor turns the
 * target at the deck's tempo instead (0 when the deck is paused).
 */

/** How closely the record follows the hand: the low-pass time constant, in seconds. */
export const FOLLOW_SECONDS = 0.01;
/** Fastest the record turns, in times normal speed, either way. */
export const MAX_RATE = 6;

export interface PlatterState {
  /** Where the record is, in seconds of track. */
  position: number;
  /** Where the hand (or the motor) is taking it. */
  target: number;
  /** Distance the target still has to glide, in seconds of track. */
  glide: number;
  /** Speed of that glide, in seconds of track per second. */
  glideRate: number;
  /** True while a hand is on the record; false lets the motor turn it. */
  held: boolean;
  /** Motor speed once let go: 1 is normal speed, 0 stopped. */
  motor: number;
  duration: number;
}

export function initialPlatter(position: number, duration: number): PlatterState {
  return { position, target: position, glide: 0, glideRate: 0, held: true, motor: 0, duration };
}

/**
 * A record already turning at `rate` from `position`, as if the motor had been running: the
 * target leads by the follow lag, so the record moves at full speed from its first sample.
 */
export function turningPlatter(position: number, rate: number, duration: number, sampleRate: number): PlatterState {
  const state = initialPlatter(position, duration);
  const dt = 1 / sampleRate;
  const follow = 1 - Math.exp(-dt / FOLLOW_SECONDS);
  // Each sample the motor moves the target on by rate * dt, then the record closes `follow` of
  // the gap: it keeps pace when the gap before that move is rate * dt * (1 / follow - 1).
  state.target = Math.min(Math.max(position + rate * dt * (1 / follow - 1), 0), duration);
  state.held = false;
  state.motor = rate;
  return state;
}

/** Move the hand to `target` (seconds), getting there in `spread` seconds. */
export function moveHand(state: PlatterState, target: number, spread: number): void {
  const clamped = Math.min(Math.max(target, 0), state.duration);
  // Glide from wherever the target is now, folding in what was left of the last move.
  state.glide = clamped - state.target;
  state.glideRate = state.glide / Math.max(spread, 1e-3);
  state.held = true;
}

/**
 * Push the record on (or hold it back) by `delta` seconds of track over `spread` seconds, with the motor still
 * turning it: like a finger on the label or the platter's edge, the record speeds up or slows down for a moment and
 * ends up exactly `delta` from where the motor alone would have taken it. Pushes in a row add up.
 */
export function pushHand(state: PlatterState, delta: number, spread: number): void {
  state.glide += delta;
  state.glideRate = state.glide / Math.max(spread, 1e-3);
}

/** Let go: the motor turns the record at `rate` from here on. */
export function release(state: PlatterState, rate: number): void {
  state.held = false;
  state.motor = rate;
}

export interface Platter {
  readonly state: PlatterState;
  /** Advance one sample; returns the record's speed in times normal (negative = backwards). */
  step(): number;
  /** Advance `frames` samples. */
  advance(frames: number): void;
}

export function createPlatter(state: PlatterState, sampleRate: number): Platter {
  const dt = 1 / sampleRate;
  const follow = 1 - Math.exp(-dt / FOLLOW_SECONDS);
  const maxStep = MAX_RATE * dt;
  const step = () => {
    const s = state;
    if (s.glide !== 0) {
      const d = s.glideRate * dt;
      if (Math.abs(d) >= Math.abs(s.glide)) {
        s.target += s.glide;
        s.glide = 0;
      } else {
        s.target += d;
        s.glide -= d;
      }
    }
    if (!s.held) s.target += s.motor * dt;
    if (s.target < 0) s.target = 0;
    else if (s.target > s.duration) s.target = s.duration;
    let move = (s.target - s.position) * follow;
    if (move > maxStep) move = maxStep;
    else if (move < -maxStep) move = -maxStep;
    s.position += move;
    return move / dt;
  };
  return {
    state,
    step,
    advance(frames) {
      for (let i = 0; i < frames; i++) step();
    },
  };
}

/** Where a record reported at `state` will be `seconds` later, if nobody touches it. */
export function positionAfter(state: PlatterState, seconds: number, sampleRate: number): number {
  const copy = { ...state };
  createPlatter(copy, sampleRate).advance(Math.round(Math.min(Math.max(seconds, 0), 2) * sampleRate));
  return copy.position;
}
