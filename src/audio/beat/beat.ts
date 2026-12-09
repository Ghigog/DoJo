import { guess } from 'web-audio-beat-detector';
import { MAX_TEMPO_PERCENT } from '../deck/tempo';

/** Detects a track's BPM, or null when it can't be found. */
export async function analyseBpm(buffer: AudioBuffer): Promise<number | null> {
  try {
    const { bpm } = await guess(buffer);
    return Number.isFinite(bpm) && bpm > 0 ? bpm : null;
  } catch {
    return null;
  }
}

/** Tempo percent that would make this deck's BPM equal the other deck's current BPM (unclamped). */
export function rawSyncPercent(ownBpm: number, otherBpm: number, otherTempoPercent: number): number {
  return ((otherBpm * (1 + otherTempoPercent / 100)) / ownBpm - 1) * 100;
}

/** Same as `rawSyncPercent`, clamped to the ±20% tempo range. */
export function syncTempoPercent(ownBpm: number, otherBpm: number, otherTempoPercent: number): number {
  const raw = rawSyncPercent(ownBpm, otherBpm, otherTempoPercent);
  return Math.min(MAX_TEMPO_PERCENT, Math.max(-MAX_TEMPO_PERCENT, raw));
}
