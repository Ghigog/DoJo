import { MAX_TEMPO_PERCENT } from '../audio/deck/tempo';

/** A track's BPM as the library knows it: a number, null (analysed, none found), undefined (still reading). */
export type KnownBpm = number | null | undefined;

/**
 * How a chip compares with the other deck:
 * - `match`: within 1 BPM (cue green)
 * - `fit`: the ±20% tempo slider can reach it (tempo blue)
 * - `out`: out of range (paper)
 * - `plain`: nothing to compare with (paper)
 * - `reading`: BPM still being worked out
 * - `unknown`: analysed, but no BPM was found
 */
export type ChipKind = 'match' | 'fit' | 'out' | 'plain' | 'reading' | 'unknown';

export interface Chip {
  kind: ChipKind;
  /** What the chip shows, e.g. "124 · +1.6%". */
  text: string;
  /** Spoken form for aria-labels. */
  label: string;
}

export const READING_TEXT = 'READING…';
export const MATCH_WINDOW_BPM = 1;
const MINUS = '−';

/** Tempo change (percent) that brings `bpm` to `peerBpm`. */
export function tempoChangeTo(bpm: number, peerBpm: number): number {
  return (peerBpm / bpm - 1) * 100;
}

/** True when the ±20% tempo slider can bring `bpm` to `peerBpm`. */
export function inReach(bpm: number, peerBpm: number): boolean {
  return Math.abs(tempoChangeTo(bpm, peerBpm)) <= MAX_TEMPO_PERCENT + 1e-9;
}

const usable = (n: number | null | undefined): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

/** "+1.6%" or "−3.0%". */
export function formatChange(percent: number): string {
  return `${percent < 0 ? MINUS : '+'}${Math.abs(percent).toFixed(1)}%`;
}

/** The chip on a tape: this track's BPM against the other deck's (effective) BPM. */
export function trackChip(bpm: KnownBpm, peerBpm: number | null | undefined): Chip {
  if (bpm === undefined) return { kind: 'reading', text: READING_TEXT, label: 'BPM still reading' };
  if (!usable(bpm)) return { kind: 'unknown', text: '—', label: 'BPM unknown' };
  const shown = Math.round(bpm);
  if (!usable(peerBpm)) return { kind: 'plain', text: String(shown), label: `${shown} BPM` };
  if (Math.abs(bpm - peerBpm) <= MATCH_WINDOW_BPM) {
    return { kind: 'match', text: `${shown} · MATCH`, label: `${shown} BPM, matches the other deck` };
  }
  if (inReach(bpm, peerBpm)) {
    const change = formatChange(tempoChangeTo(bpm, peerBpm));
    return { kind: 'fit', text: `${shown} · ${change}`, label: `${shown} BPM, ${change.replace(MINUS, 'minus ')} tempo to match` };
  }
  return { kind: 'out', text: `${shown} · OUT`, label: `${shown} BPM, out of tempo range` };
}

/**
 * The chip on an album card: the BPM range of the tracks known so far.
 * Tempo blue (`fit`) when any of the range is within reach of the other deck.
 */
export function albumChip(bpms: KnownBpm[], peerBpm: number | null | undefined): Chip {
  const known = bpms.filter(usable);
  if (!known.length) {
    return bpms.some((b) => b === undefined)
      ? { kind: 'reading', text: READING_TEXT, label: 'BPM still reading' }
      : { kind: 'unknown', text: '—', label: 'BPM unknown' };
  }
  const lo = Math.round(Math.min(...known));
  const hi = Math.round(Math.max(...known));
  const text = lo === hi ? String(lo) : `${lo}–${hi}`;
  const label = lo === hi ? `${lo} BPM` : `${lo} to ${hi} BPM`;
  if (!usable(peerBpm)) return { kind: 'plain', text, label };
  // The range [lo, hi] overlaps the BPMs the tempo slider can bring to the peer.
  const reachLo = peerBpm / (1 + MAX_TEMPO_PERCENT / 100);
  const reachHi = peerBpm / (1 - MAX_TEMPO_PERCENT / 100);
  const fits = Math.max(...known) >= reachLo && Math.min(...known) <= reachHi;
  return fits ? { kind: 'fit', text, label: `${label}, some within tempo range` } : { kind: 'out', text, label: `${label}, out of tempo range` };
}
