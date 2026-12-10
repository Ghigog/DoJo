import { runAll, runSliced } from '../../audio/sliced';

/** Max absolute sample per bucket, across all channels, one bucket per step. */
export function* peakSteps(channelData: Float32Array[], buckets: number): Generator<void, Float32Array> {
  const n = Math.max(0, Math.floor(buckets));
  const peaks = new Float32Array(n);
  const length = channelData.reduce((m, c) => Math.max(m, c.length), 0);
  if (n === 0 || length === 0) return peaks;
  // Sample i lands in bucket floor(i * n / length), so bucket b holds [ceil(b·L/n), ceil((b+1)·L/n)).
  const edge = (b: number) => Math.floor((b * length + n - 1) / n);
  for (let b = 0; b < n; b++) {
    const from = edge(b);
    const to = edge(b + 1);
    let peak = 0;
    for (const channel of channelData) {
      const end = Math.min(to, channel.length);
      for (let i = from; i < end; i++) {
        const v = channel[i] < 0 ? -channel[i] : channel[i];
        if (v > peak) peak = v;
      }
    }
    peaks[b] = peak;
    yield;
  }
  return peaks;
}

/** Max absolute sample per bucket, across all channels. */
export function computePeaks(channelData: Float32Array[], buckets: number): Float32Array {
  return runAll(peakSteps(channelData, buckets));
}

/** `computePeaks` a few ms at a time, so a playing deck keeps getting its audio. */
export function computePeaksSliced(channelData: Float32Array[], buckets: number): Promise<Float32Array> {
  return runSliced(peakSteps(channelData, buckets));
}
