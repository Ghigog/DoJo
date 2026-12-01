export const MAX_TEMPO_PERCENT = 8;

/** Maps a tempo slider percent (clamped to ±8) to a PitchShifter tempo ratio (0.92–1.08). */
export function tempoRatio(percent: number): number {
  if (!Number.isFinite(percent)) return 1;
  const clamped = Math.min(MAX_TEMPO_PERCENT, Math.max(-MAX_TEMPO_PERCENT, percent));
  return 1 + clamped / 100;
}
