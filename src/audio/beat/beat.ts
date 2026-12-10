import { guess } from 'web-audio-beat-detector';
import { MAX_TEMPO_PERCENT } from '../deck/tempo';

/** A track's tempo and beat grid: `offset` is the first beat, in seconds of track. */
export interface BeatGrid {
  bpm: number;
  offset: number;
}

/** Detects a track's BPM and first beat, or null when they can't be found. */
export async function analyseBeat(buffer: AudioBuffer): Promise<BeatGrid | null> {
  try {
    const { bpm, offset } = await guess(buffer);
    if (!Number.isFinite(bpm) || bpm <= 0) return null;
    return { bpm, offset: Number.isFinite(offset) && offset >= 0 ? offset : 0 };
  } catch {
    return null;
  }
}

/** Detects a track's BPM, or null when it can't be found. */
export async function analyseBpm(buffer: AudioBuffer): Promise<number | null> {
  return (await analyseBeat(buffer))?.bpm ?? null;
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
