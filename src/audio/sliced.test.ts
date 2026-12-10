import { describe, expect, it, vi } from 'vitest';
import { copySteps, runAll, runSliced } from './sliced';

function* countTo(n: number): Generator<void, number> {
  for (let i = 0; i < n; i++) yield;
  return n;
}

describe('runSliced', () => {
  it('gives the thread back between slices and returns the result', async () => {
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (now += 1)); // every step "takes" 1 ms
    let yielded = 0;
    const job = (function* () {
      for (let i = 0; i < 20; i++) yield;
      return 'done';
    })();
    const ticker = setInterval(() => yielded++, 0);
    const result = await runSliced(job, 4);
    clearInterval(ticker);
    vi.restoreAllMocks();
    expect(result).toBe('done');
    expect(yielded).toBeGreaterThan(0);
  });

  it('runAll runs a job straight through', () => {
    expect(runAll(countTo(5))).toBe(5);
  });
});

describe('copySteps', () => {
  it('copies in chunks into a new array', () => {
    const source = Float32Array.from({ length: 10 }, (_, i) => i);
    const copy = runAll(copySteps(source, 3));
    expect(Array.from(copy)).toEqual(Array.from(source));
    expect(copy.buffer).not.toBe(source.buffer);
  });
});
