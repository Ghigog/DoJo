/** Max absolute sample per bucket, across all channels. */
export function computePeaks(channelData: Float32Array[], buckets: number): Float32Array {
  const peaks = new Float32Array(Math.max(0, Math.floor(buckets)));
  const length = channelData.reduce((n, c) => Math.max(n, c.length), 0);
  if (peaks.length === 0 || length === 0) return peaks;
  for (const channel of channelData) {
    for (let i = 0; i < channel.length; i++) {
      const bucket = Math.min(peaks.length - 1, Math.floor((i * peaks.length) / length));
      const v = Math.abs(channel[i]);
      if (v > peaks[bucket]) peaks[bucket] = v;
    }
  }
  return peaks;
}
