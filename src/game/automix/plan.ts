// Auto mix's plans, pure and UI-free: which track goes on next, where in the playing track the mix
// starts, and the moves of each transition (the coach's "hands"), in beats from that start.
import { harmonicMatch } from '../../audio/key/key';
import { MAX_TEMPO_PERCENT } from '../../audio/deck/tempo';
import { PHRASE_BEATS } from '../tricks/signals';

/** A track the coach could put on next, from any crate. */
export interface TrackChoice {
  /** Unique across crates. */
  id: string;
  title: string;
  /** The track's own BPM; null or undefined while unknown (never picked then). */
  bpm: number | null | undefined;
  /** Camelot key, when known. */
  key?: string | null;
}

/** The playing track, as heard now: BPM with tempo, and its key. */
export interface NowPlaying {
  bpm: number | null;
  key: string | null;
}

/** Tempo change (percent) that brings a track at `bpm` to `target`. */
export const tempoTo = (bpm: number, target: number) => (target / bpm - 1) * 100;

/** How well a key goes with the playing one: 0 same, 1 next door or relative, 2 unknown, 3 a clash. */
export function keyRank(a: string | null | undefined, b: string | null | undefined): number {
  if (!a || !b) return 2;
  const fit = harmonicMatch(a, b);
  return fit === 'same' ? 0 : fit === 'near' ? 1 : 3;
}

/** Score of a choice: lower is better (key first, then how far the tempo slider has to go). */
export function choiceScore(t: TrackChoice, now: NowPlaying): number | null {
  if (!t.bpm) return null;
  if (!now.bpm) return 0;
  const pct = Math.abs(tempoTo(t.bpm, now.bpm));
  if (pct > MAX_TEMPO_PERCENT) return null;
  return keyRank(t.key, now.key) * 4 + pct;
}

/** How much worse than the best a choice may score and still be picked, so a set isn't the same every time. */
export const PICK_SPREAD = 3;

/**
 * The next track: one the tempo slider can bring to the playing one, the key fitting if it can, never the one
 * playing, not one played already while there are others. Chosen at random among the few best, so two sets differ.
 * Null when nothing fits.
 */
export function pickNext(
  tracks: readonly TrackChoice[],
  now: NowPlaying,
  played: ReadonlySet<string>,
  current: string | null,
  random: () => number = Math.random,
): TrackChoice | null {
  const scored = tracks
    .filter((t) => t.id !== current)
    .map((t) => ({ t, score: choiceScore(t, now) }))
    .filter((x): x is { t: TrackChoice; score: number } => x.score !== null);
  const fresh = scored.filter((x) => !played.has(x.t.id));
  const pool = fresh.length ? fresh : scored;
  if (!pool.length) return null;
  const best = Math.min(...pool.map((x) => x.score));
  const near = pool.filter((x) => x.score <= best + PICK_SPREAD);
  return near[Math.min(near.length - 1, Math.floor(random() * near.length))].t;
}

/** The parts the coach moves: a channel's fader or EQ band, or the crossfader. */
export type Part = 'fader' | 'high' | 'mid' | 'low' | 'crossfader';
/** Which deck a move is on: the one playing out, or the one coming in. */
export type Side = 'out' | 'in';
/** Where a move takes its control: a value, or for the crossfader one deck's end or the middle. */
export type Target = number | 'out-end' | 'in-end' | 'centre';

export type Step =
  /** Glide `part` to `to` over `beats` (0: one jump, on the beat). */
  | { at: number; part: Part; side: Side; to: Target; beats: number }
  /** Stop the old track. */
  | { at: number; stop: 'out' };

export type Style = 'blend' | 'wash' | 'cut' | 'ride';

export interface Script {
  style: Style;
  /** The trick it is, as the bubble says it ("Kat! into Night Bus"). */
  words: string;
  /** How the incoming deck waits before it starts: its fader, Low, and where the crossfader sits. */
  prep: { fader: number; low: number; crossfader: 'centre' | 'out-end' };
  steps: Step[];
  /** Beats of the old track the transition plays over, from its start. */
  length: number;
}

/** A channel fader's place when it's up (the fader's default, 80%). */
export const UP = 0.8;

/** Each transition, beats from where the new track starts (beat 1 of a section of the old one). */
export const SCRIPTS: Record<Style, Script> = {
  // Both tracks a while, the new one's bass held back; then the basses swap in one quick turn each, and the old fades.
  blend: {
    style: 'blend',
    words: 'Blenda! + Swop!',
    prep: { fader: 0, low: -1, crossfader: 'centre' },
    steps: [
      { at: 0, part: 'fader', side: 'in', to: UP, beats: 16 },
      { at: 32, part: 'low', side: 'out', to: -1, beats: 1 },
      { at: 33, part: 'low', side: 'in', to: 0, beats: 1 },
      { at: 48, part: 'fader', side: 'out', to: 0, beats: 16 },
      { at: 64, stop: 'out' },
      { at: 65, part: 'low', side: 'out', to: 0, beats: 2 },
    ],
    length: 64,
  },
  // The old track's bass rolled away slowly over two bars and more, the new one's coming in once it's gone.
  wash: {
    style: 'wash',
    words: 'Wosha!',
    prep: { fader: 0, low: -1, crossfader: 'centre' },
    steps: [
      { at: 0, part: 'fader', side: 'in', to: UP, beats: 8 },
      { at: 16, part: 'low', side: 'out', to: -1, beats: 16 },
      { at: 32, part: 'low', side: 'in', to: 0, beats: 1 },
      { at: 40, part: 'fader', side: 'out', to: 0, beats: 8 },
      { at: 48, stop: 'out' },
      { at: 49, part: 'low', side: 'out', to: 0, beats: 2 },
    ],
    length: 48,
  },
  // The new track runs a phrase on the crossfader's far side, then one snap across on the next section.
  cut: {
    style: 'cut',
    words: 'Kat!',
    prep: { fader: UP, low: 0, crossfader: 'out-end' },
    steps: [
      { at: 32, part: 'crossfader', side: 'in', to: 'in-end', beats: 0 },
      { at: 33, stop: 'out' },
      { at: 34, part: 'fader', side: 'out', to: 0, beats: 2 },
      { at: 36, part: 'crossfader', side: 'in', to: 'centre', beats: 8 },
    ],
    length: 33,
  },
  // A ride across on the crossfader, the basses swapped halfway.
  ride: {
    style: 'ride',
    words: 'Raida!',
    prep: { fader: UP, low: -1, crossfader: 'out-end' },
    steps: [
      { at: 0, part: 'crossfader', side: 'in', to: 'centre', beats: 16 },
      { at: 32, part: 'low', side: 'out', to: -1, beats: 1 },
      { at: 33, part: 'low', side: 'in', to: 0, beats: 1 },
      { at: 40, part: 'crossfader', side: 'in', to: 'in-end', beats: 8 },
      { at: 48, stop: 'out' },
      { at: 49, part: 'fader', side: 'out', to: 0, beats: 2 },
      { at: 50, part: 'low', side: 'out', to: 0, beats: 2 },
      { at: 52, part: 'crossfader', side: 'in', to: 'centre', beats: 8 },
    ],
    length: 48,
  },
};

export const STYLES = Object.keys(SCRIPTS) as Style[];

/** Beats the coach wants between deciding and starting, to get the new track ready. */
export const LEAD_BEATS = 8;
/** Beats of the old track left over at its end after the transition, so it never runs out mid-move. */
export const TAIL_BEATS = 2;

/** When the last step of a script has finished, in beats from its start. */
export function scriptEnd(s: Script): number {
  return Math.max(...s.steps.map((x) => x.at + ('beats' in x ? x.beats : 0)));
}

/**
 * Where the transition starts, in beats of the old track: the last section start (every 8 bars from its first
 * beat) that leaves the script's length before the end, at least `LEAD_BEATS` ahead. `late`: none is far enough
 * ahead, so it's the next bar instead (with only a quick cut left time for).
 */
export function startBeat(nowBeat: number, totalBeats: number, length: number): { beat: number; late: boolean } {
  const last = Math.floor((totalBeats - length - TAIL_BEATS) / PHRASE_BEATS) * PHRASE_BEATS;
  if (last >= nowBeat + LEAD_BEATS) return { beat: last, late: false };
  return { beat: Math.ceil((nowBeat + LEAD_BEATS / 2) / 4) * 4, late: true };
}

/**
 * The transition for this mix: a style at random (not the one just used, so the set shows off), and where it starts.
 * Too late in the old track for a phrase, it's a cut on the next bar.
 */
export function planTransition(
  nowBeat: number,
  totalBeats: number,
  last: Style | null,
  random: () => number = Math.random,
): { script: Script; beat: number } {
  const styles = STYLES.filter((s) => s !== last);
  const style = styles[Math.min(styles.length - 1, Math.floor(random() * styles.length))];
  const script = SCRIPTS[style];
  const at = startBeat(nowBeat, totalBeats, script.length);
  if (!at.late) return { script, beat: at.beat };
  return { script: SCRIPTS.cut, beat: startBeat(nowBeat, totalBeats, SCRIPTS.cut.length).beat };
}

/**
 * Which way a held nudge closes the gap between the new deck's beat and the old one's: -1 slows the new one (it's
 * ahead), 1 speeds it up, 0 lets go. `gapMs`: new minus old, signed; starts past `START_MS`, lets go under `STOP_MS`
 * or once it has crossed over.
 */
export const NUDGE_START_MS = 8;
export const NUDGE_STOP_MS = 2;
export function nudgeFor(gapMs: number, holding: -1 | 0 | 1): -1 | 0 | 1 {
  const want: -1 | 1 = gapMs > 0 ? -1 : 1;
  if (holding !== 0) return holding === want && Math.abs(gapMs) > NUDGE_STOP_MS ? holding : 0;
  return Math.abs(gapMs) > NUDGE_START_MS ? want : 0;
}
