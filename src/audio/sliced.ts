/**
 * Long number-crunching on the main thread (waveform peaks, key detection, copying a track)
 * starves the decks: each deck's time-stretcher fills its next ~93 ms of audio on the main
 * thread, so anything that holds it longer than that is heard as a hiccup on the playing deck.
 *
 * So that work is written as a generator that yields between small steps, and `runSliced`
 * runs it a few milliseconds at a time, handing the thread back between slices.
 */

/** Longest the main thread is held before the browser gets it back. */
export const SLICE_MS = 4;

/**
 * Gives the browser a turn: audio callbacks, input and paint run before this resolves.
 * Not `scheduler.yield()`: its continuation jumps the queue ahead of the decks' audio
 * callbacks, which then starve just as before (measured in Chromium).
 */
export function yieldToMain(): Promise<void> {
  if (typeof MessageChannel === 'function') {
    return new Promise((resolve) => {
      const channel = new MessageChannel();
      channel.port1.onmessage = () => {
        channel.port1.close();
        resolve();
      };
      channel.port2.postMessage(null);
    });
  }
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** Runs a stepped job a slice at a time, yielding to the browser between slices. */
export async function runSliced<T>(job: Generator<unknown, T>, sliceMs = SLICE_MS): Promise<T> {
  let start = performance.now();
  for (;;) {
    const step = job.next();
    if (step.done) return step.value;
    if (performance.now() - start >= sliceMs) {
      await yieldToMain();
      start = performance.now();
    }
  }
}

/** Runs a stepped job straight through (tests, and callers that already run off the audio path). */
export function runAll<T>(job: Generator<unknown, T>): T {
  for (;;) {
    const step = job.next();
    if (step.done) return step.value;
  }
}

/** A copy of `source`, made in steps (one big `slice()` of a long track holds the thread for tens of ms). */
export function* copySteps(source: Float32Array, chunk = 1 << 18): Generator<void, Float32Array> {
  const copy = new Float32Array(source.length);
  for (let i = 0; i < source.length; i += chunk) {
    copy.set(source.subarray(i, i + chunk), i);
    yield;
  }
  return copy;
}
