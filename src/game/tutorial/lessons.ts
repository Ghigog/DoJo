import { altKey } from '../../ui/key-hints/modifier';
import { BAND_LABEL, COMBOS, GROUPS, TRICKS, type Band, type ComboId, type Group, type TrickId } from '../tricks/catalog';
import {
  AUDIBLE_GAIN, KILLED, SWAP_GAP_BEATS, SWAP_TURN_BEATS, WASH_BEATS, katWindowBeats, WASH_JUMP, audible, beatAt, faderGain, matched, offBeat, offPhrase, phaseGap, swapCounts, tempoGap, type DeckId, type DeckSnap,
  type Snapshot, type SwapTurns,
} from '../tricks/signals';
import { shortOf, type Short } from './targets';
import { HOLD_WORDS, inSync, LOCK_HOLD_BEATS, phaseWords, steadySpeeds, recordWords, signedPhase, speedWords } from '../tricks/match-words';

/**
 * The tutorial's lessons: one per trick, in the design doc's difficulty order. Each lesson is a list of
 * steps; the coach says a step, waits for its condition, lets the music breathe, then says the next.
 * Pure data and predicates over snapshots, so the pacing lives in `tutor.ts` and tests can drive it.
 */

/** What a step's condition and hint read. `out` is the deck playing alone when the lesson started. */
export interface Ctx {
  s: Snapshot;
  out: DeckId;
  in: DeckId;
  o: DeckSnap;
  i: DeckSnap;
  /** Seconds per beat as the decks play now. */
  beat: number;
  /** A trick line is open in the engine (both decks have been heard together). */
  line: boolean;
  /** Line entry keys the engine awarded in this try ("swop:low", "raida"). */
  got: ReadonlySet<string>;
  /** Sync was pressed on either deck in this try. */
  synced: boolean;
  /** Beats the two decks have played together, matched and in phase, in this try. */
  blendBeats: number;
  /** The outgoing deck's lesson band on its way down since it was last up, or null while it sits up. */
  wash: Wash | null;
  /**
   * Seconds of track the step's record has been scratched through since this step began: the incoming deck's, or in
   * a Basics lesson the lesson's own deck (`out`).
   */
  scratched?: number;
  /** Seconds of track the step's record has been pushed on or held back (two-finger scroll while it plays). */
  pushed?: number;
  /** Basics: the snapshot when the open step came up. */
  entry?: Snapshot;
  /** Basics: the furthest `out`'s playhead got past its cue point (seconds) since the open step came up. */
  pastCue?: number;
  /** Basics: `out`'s record is pressed and held right now. */
  pressed?: boolean;
  /** Basics: seconds `out`'s record has been held still under the press (0 while it moves or isn't held). */
  heldStill?: number;
  /** Each outgoing band's wash, like `wash` for every band (a Weeva! washes all three). */
  washes?: Partial<Record<Band, Wash | null>>;
  /** Each band's last swap in this try (out's knob down, in's up), once both knobs have turned. */
  swaps?: Partial<Record<Band, SwapTurns>>;
  /** The incoming deck's record is under the hand right now. */
  holding?: boolean;
  /** The last let-go of the incoming deck's record that didn't make a Scratcha!, read two beats on. */
  letGo?: LetGo | null;
}

/** Why a let-go of the record wasn't a Scratcha!, read when the engine judges it (two beats after). */
export interface LetGo {
  /** What kept the incoming deck out when the record was let go (its fader, the crossfader), or null. */
  closed: Short | null;
  /** The last moves were a spin back (a Backwud!), not a scratch. */
  spun: boolean;
  /** Beats the incoming deck's kick sits off the outgoing deck's (positive: ahead), or null when the speeds are apart. */
  off: number | null;
  /** Seconds per beat as it was read. */
  beat: number;
}

/** A band being washed out: beats since it left "up", its biggest fall within one beat, and whether it got down. */
export interface Wash {
  beats: number;
  drop: number;
  down: boolean;
}

export interface Step {
  id: string;
  say: (c: Ctx) => string;
  /** Met when this holds (for `holdBeats` beats, if set). */
  done: (c: Ctx) => boolean;
  holdBeats?: number;
  /**
   * Bars of music to let play after the step is met before the next instruction (default 0).
   * A step already met when it comes up is passed at once, without a pause.
   */
  breathe?: number;
  /** What the coach says while the music breathes. */
  praise?: string;
  /** Live coaching while the step is open: the coach's read of what the DJ is doing. */
  hint?: (c: Ctx) => string | null;
  /** Show a count to the outgoing deck's next phrase start. */
  countdown?: boolean;
  /**
   * What must stay true once the step is met (default: `done`). If the DJ undoes it before the mix starts
   * (stops a track, moves a control back), the coach goes back to this step.
   */
  keep?: (c: Ctx) => boolean;
  /** What the coach says when it goes back here ("Deck B stopped."). */
  undone?: (c: Ctx) => string;
  /**
   * Earlier steps this one undoes on purpose (opening a fader that a step pulled down), so they no longer
   * have to hold from here on; 'all' for the trick itself and the landing, where the DJ moves everything.
   */
  frees?: readonly string[] | 'all';
  /**
   * Something the app does for the DJ when the step opens and isn't met yet (`onAct`), so a lesson can set
   * itself up: 'detune-in' knocks the incoming deck's tempo off the match.
   */
  act?: StepAct;
  /** A step that only shows something: it moves on by itself after this many beats. */
  wait?: number;
}

export type StepAct = 'detune-in';

export interface Lesson {
  /**
   * The trick the lesson is about; for a combo lesson, the part its last steps point at (for the control marks); for
   * a Basics lesson, just the sticker it wears.
   */
  trick: TrickId;
  /**
   * A Basics lesson: no trick to land and nothing to fail. It is done, ★★★, once its last step is met, on one
   * deck (`out`: the one playing, else A), and the engine's lines don't end it.
   */
  basics?: { title: string };
  /** A combo lesson: it lands with the named combo. */
  combo?: ComboId;
  band?: Band;
  /** The line entry key the lesson is about ("swop:low"). */
  key: string;
  intro: string;
  steps: Step[];
  /** Sync isn't allowed: pressing it (or a nudge, from the align step on) starts the try again. */
  noSync?: boolean;
  /** Both basses stay up on purpose (no EQ in the lesson): the engine calls no Rank! (Nico, the Raida! lesson). */
  mudOk?: boolean;
  /** Marsta! lands on its own, no transition: the lesson ends once the kicks are matched by hand (Nico). */
  soloMarsta?: boolean;
  /** Why a try that landed without the trick missed, from what the tutor measured. */
  miss?: (m: Measure) => string;
}

/** What the tutor measures during a try, for the coach's notes on a miss. */
export interface Measure {
  /** Beats from both decks heard to the outgoing deck gone. */
  rideBeats: number | null;
  /** The lesson band's last swap: how long each knob's turn took and the gap between them. */
  swap: SwapTurns | null;
  /** Seconds the crossfader's last trip from the outgoing end to the incoming end took. */
  cutSeconds: number | null;
  /** Beats off the beat when the incoming deck got louder on that trip (negative: early). */
  cutBeats: number | null;
  /** Seconds per beat of the outgoing deck as it plays now. */
  beatSeconds: number;
  /** Line entry keys the engine awarded in this try. */
  got?: ReadonlySet<string>;
  /** The incoming deck. */
  inId?: DeckId;
  /** The last let-go of the record that missed a Scratcha!, if any. */
  letGo?: LetGo | null;
}

/** A Kat! is a crossfader move under 150 ms; one sample (30 a second) of slack for how it was measured. */
const KAT_SECONDS = 0.15 + 1 / 30;

/** Why a snap of the crossfader wasn't a Kat!. */
export function katMiss(m: Measure): string {
  if (m.cutSeconds !== null && m.cutSeconds > KAT_SECONDS) {
    return `Took ${m.cutSeconds.toFixed(1)} s. Snap it under 0.15 s: press ${altKey('A')} / ${altKey('D')}.`;
  }
  if (m.cutSeconds !== null && m.cutBeats !== null && Math.abs(m.cutBeats) > katWindowBeats(m.beatSeconds)) {
    const ms = Math.round(Math.abs(m.cutBeats) * m.beatSeconds * 1000);
    const window = Math.round(katWindowBeats(m.beatSeconds) * m.beatSeconds * 1000);
    return `Quick enough, but ${ms} ms ${m.cutBeats < 0 ? 'early' : 'late'} (a Kat! has ${window} ms either side). Snap as a square lights.`;
  }
  return 'Snap it across in one go, on a beat.';
}

/** Why a let-go of the record missed, in the coach's words. */
export function letGoWords(g: LetGo, inId: DeckId): string {
  if (g.closed?.fader && g.closed.crossfader) return `Deck ${inId}'s fader and the crossfader were shut when you let go. Open both, then scratch again.`;
  if (g.closed?.crossfader) return `The crossfader kept deck ${inId} out when you let go. Centre it (C), then scratch again.`;
  if (g.closed) return `Deck ${inId}'s fader was down when you let go. Open it, then scratch again.`;
  if (g.spun) return 'That was a spin back. Small moves, then let go.';
  if (g.off === null) return 'The speeds are apart. Press Sync, then scratch again.';
  const ms = Math.round(Math.abs(g.off) * g.beat * 1000);
  return `Deck ${inId} landed ${ms} ms ${g.off > 0 ? 'ahead of' : 'behind'} the beat. Scratch again: hold it with the playhead blue, let go as a square lights.`;
}

/** The coach's read of a scratch-in: while the record is held, whether it sits on a beat; after a missed let-go, why. */
export function scratchHint(c: Ctx): string | null {
  if (c.got.has('scratcha')) return null;
  if (c.holding) {
    if (faderGain(c.s, c.in) <= AUDIBLE_GAIN) return `Deck ${c.in}'s fader up while you scratch.`;
    const b = beatAt(c.i);
    if (b === null) return null;
    return offBeat(b) <= 1 / 8 ? 'Playhead blue: let go as a square lights.' : 'Move the record till the playhead turns blue.';
  }
  return c.letGo ? letGoWords(c.letGo, c.in) : null;
}

/** Why a try with no Scratcha! missed. */
const scratchMiss = (m: Measure, inId: DeckId) =>
  (m.letGo ? letGoWords(m.letGo, inId) : 'Scratch with the fader open, then let go on the beat.');

const UP = -0.1;
const DOWN = -0.7;

export { signedPhase };

/** Beats to the outgoing deck's next phrase start (1..32), or null without a grid. */
export function beatsToPhrase(o: DeckSnap): number | null {
  const b = beatAt(o);
  if (b === null) return null;
  const into = ((b % 32) + 32) % 32;
  return Math.ceil(32 - into);
}

/** The coach's read of the tempo and phase between the decks. */
export function matchHint(c: Ctx): string | null {
  if (tempoGap(c.o, c.i) === null) return null;
  return speedWords(c.o, c.i, c.in) ?? phaseHint(c);
}

/** How far deck in's kicks sit from out's, live in ms, and which nudge key closes the gap. */
export function phaseHint(c: Ctx): string | null {
  if (!c.i.playing || signedPhase(c.o, c.i) === null) return null;
  return phaseWords(c.o, c.i, c.in, c.beat) ?? 'Locked.';
}

const inSilent = (c: Ctx) => faderGain(c.s, c.in) <= AUDIBLE_GAIN;
// Locked = the app's one "synced" rule (`inSync`: speeds steady, no nudge held, kicks within ±20 ms), held 4 beats
// by the align step, like the header's "Synced!".
const locked = (c: Ctx) => inSync(c.o, c.i, c.beat);
const atCue = (d: DeckSnap) => !d.playing && Math.abs(d.position - d.cue) < 0.08;

// Steps the lessons share. Setup steps pass without a pause; the music breathes after the ones that change
// what the room hears or that took the DJ some work.

const faderDown: Step = {
  id: 'fader-down',
  // Met by either control: the fader down, or the crossfader over on the other deck's side.
  say: (c) => `Deck ${c.in} fader down.`,
  done: inSilent,
  undone: (c) => `Deck ${c.in}'s fader came up.`,
};

const playIn: Step = {
  id: 'play-in',
  say: (c) => `Play deck ${c.in}.`,
  done: (c) => c.i.playing,
  undone: (c) => `Deck ${c.in} stopped.`,
};

const sync: Step = {
  id: 'sync',
  say: (c) => `Sync deck ${c.in}.`,
  // Close enough not to drift apart before the lesson ends (`steadySpeeds`), not just `matched`.
  done: (c) => steadySpeeds(c.o, c.i),
  undone: (c) => `Deck ${c.in}'s tempo moved.`,
  hint: matchHint,
};

const align: Step = {
  id: 'align',
  say: (c) => `Nudge deck ${c.in} (, or .) till the kicks lock.`,
  done: locked,
  // Looser than lined up, so the coach only goes back when the beats have really drifted apart (Minging!'s quarter beat).
  keep: (c) => {
    const g = phaseGap(c.o, c.i);
    return c.i.playing && matched(c.o, c.i) && g !== null && g <= 1 / 4;
  },
  undone: (c) => (c.i.playing ? 'The beats drifted apart.' : `Deck ${c.in} stopped.`),
  // Held there, like the sync status's "Synced!": sweeping past the spot isn't a lock (Nico).
  holdBeats: LOCK_HOLD_BEATS,
  breathe: 1,
  praise: 'Locked.',
  // In the spot but not held 4 beats yet: "Hold it there.", as the header says (the step's praise says "Locked.").
  hint: (c) => holding(phaseHint(c)),
};

const holding = (hint: string | null) => (hint === 'Locked.' ? HOLD_WORDS : hint);

/** The by-ear lessons' align: on the record, as a nudge counts as a sync (no Marsta!). */
const alignByHand: Step = {
  ...align,
  id: 'align-hand',
  say: (c) => `Line deck ${c.in}'s kicks up on its record. No nudge.`,
  hint: (c) => holding(recordHint(c)),
};

/** `matchHint` for the by-ear lessons: once the speeds match, the kicks' fix is on the record, not a nudge. */
export function matchByEarHint(c: Ctx): string | null {
  if (tempoGap(c.o, c.i) === null) return null;
  return speedWords(c.o, c.i, c.in) ?? recordHint(c);
}

/** How far deck in's kicks sit from out's, live in ms, and which way to move its record. */
export function recordHint(c: Ctx): string | null {
  if (!c.i.playing || signedPhase(c.o, c.i) === null) return null;
  return recordWords(c.o, c.i, c.in, c.beat) ?? 'Locked.';
}

/** The playing deck's EQ bands still down once a lesson's mix has landed. */
export const bandsDown = (d: DeckSnap): Band[] => (['low', 'mid', 'high'] as const).filter((b) => d.eq[b] < UP);

/**
 * After the mix lands, what puts the deck left playing back to a full sound (Nico: Backwud! left the new track
 * playing with no bass): "Deck B Low up.", or with more than one band down, the whole EQ back to flat (Q / E).
 */
export function eqUpWords(id: DeckId, down: readonly Band[]): string {
  if (down.length === 1) return `Deck ${id} ${BAND_LABEL[down[0]].replace(/s$/, '')} up.`;
  return `Deck ${id} EQ back to flat (${id === 'A' ? 'Q' : 'E'}).`;
}

const killInLow: Step = {
  id: 'kill-in-low',
  say: (c) => `Kill deck ${c.in}'s Low.`,
  done: (c) => c.i.eq.low <= DOWN,
  undone: (c) => `Deck ${c.in}'s Low came back up.`,
};

const inLowUp: Step = {
  id: 'in-low-up',
  say: (c) => `Deck ${c.in} Low up.`,
  done: (c) => c.i.eq.low >= UP,
  undone: (c) => `Deck ${c.in}'s Low went down.`,
};

/** Before a drop: the old track's bass makes room for the new one's. */
const killOutLow: Step = {
  id: 'kill-out-low',
  say: (c) => `Kill deck ${c.out}'s Low.`,
  done: (c) => c.o.eq.low <= DOWN,
  undone: (c) => `Deck ${c.out}'s Low came back up.`,
};

/**
 * What still holds the incoming deck out, named (Nico: a step names the control that's short, never a fader that's
 * already up): "Deck B fader up.", "Crossfader to centre (C).", or both; null once it's in. The crossfader goes to the
 * middle, not over to deck in's end, which would cut the old track out of the blend.
 */
export function bringInWords(c: Ctx): string | null {
  const short = shortOf(c.s, c.in);
  if (!short) return null;
  if (short.fader && short.crossfader) return `Deck ${c.in} fader up, crossfader to centre (C).`;
  return short.fader ? `Deck ${c.in} fader up.` : 'Crossfader to centre (C).';
}

// "In" is what the room hears: the channel fader and the crossfader together, so either one can hold a deck out;
// the step says (and the coach rings) whichever is short.
const bringInUp: Step = {
  id: 'bring-in-up',
  say: (c) => bringInWords(c) ?? `Bring deck ${c.in} in.`,
  done: (c) => audible(c.s, c.in) && faderGain(c.s, c.in) >= 0.5,
  frees: ['fader-down'],
  breathe: 1,
  praise: 'Both in.',
  hint: phaseHint,
};

const cueIn = (onPhrase = false): Step => ({
  id: onPhrase ? 'cue-phrase' : 'cue-beat',
  say: (c) => onPhrase
    ? `Cue deck ${c.in} on a section start (S).`
    : `Cue deck ${c.in} on a beat (S).`,
  done: (c) => {
    if (!atCue(c.i)) return false;
    const b = beatAt(c.i);
    if (b === null) return true;
    return onPhrase ? offPhrase(b) <= 1 / 8 : offBeat(b) <= 1 / 8;
  },
  undone: (c) => (c.i.playing ? `Deck ${c.in} is playing.` : `Deck ${c.in} moved off its cue.`),
  hint: (c) => {
    if (c.i.playing) return `Pause deck ${c.in} first.`;
    const b = beatAt(c.i);
    if (b === null || !atCue(c.i)) return null;
    const off = onPhrase ? offPhrase(b) : offBeat(b);
    return off <= 1 / 8 ? null : `Cue is ${off.toFixed(2)} beats off.`;
  },
});

const openPausedFader: Step = {
  id: 'open-paused',
  say: (c) => bringInWords(c) ?? `Open deck ${c.in}.`,
  done: (c) => !c.i.playing && faderGain(c.s, c.in) >= 0.5,
  undone: (c) => (c.i.playing ? `Deck ${c.in} is playing.` : `Deck ${c.in} went quiet.`),
  frees: ['fader-down'],
};

const xfadeOut: Step = {
  id: 'xfade-out',
  say: (c) => `Crossfader to deck ${c.out}.`,
  done: (c) => (c.out === 'A' ? -c.s.crossfader : c.s.crossfader) >= 0.95,
  undone: () => 'The crossfader moved.',
};

const inFaderUp: Step = {
  id: 'in-volume-up',
  say: (c) => `Deck ${c.in} fader up.`,
  done: (c) => c.i.volume >= 0.8,
  undone: (c) => `Deck ${c.in}'s fader came down.`,
};

const landIt = (text: (c: Ctx) => string): Step => ({
  id: 'land', say: text, done: (c) => c.got.has('landed'), frees: 'all',
});

const finishBlend = landIt(
  (c) => `Swap the Lows, then fade deck ${c.out} out.`,
);

const awaits = (key: string, say: (c: Ctx) => string, extra: Partial<Step> = {}): Step => ({
  id: `do-${key}`,
  say,
  done: (c) => c.got.has(key),
  frees: 'all',
  breathe: 1,
  ...extra,
});

const name = (id: TrickId) => TRICKS[id].name;

/** Why a swap the DJ made didn't count, or null when it did (or none was made yet). */
export function swapMiss(t: SwapTurns | null | undefined, beat: number): string | null {
  if (!t || swapCounts(t, beat)) return null;
  const slow = Math.max(t.downTook, t.upTook) / beat;
  if (slow > SWAP_TURN_BEATS) return `Each turn took up to ${slow.toFixed(1)} beats: turn each knob in one quick move.`;
  return `${(t.gap / beat).toFixed(1)} beats between the two knobs: turn the second within ${SWAP_GAP_BEATS} beats of the first.`;
}

/** The coach's read of a swap step: why the last one didn't count, or that the new knob isn't all the way up. */
export const swapHint = (band: Band) => (c: Ctx): string | null => {
  if (c.got.has(`swop:${band}`)) return null;
  const knob = BAND_LABEL[band].replace(/s$/, '');
  const miss = swapMiss(c.swaps?.[band], c.beat);
  if (miss && c.o.eq[band] <= -0.7 && c.i.eq[band] >= -0.1) return `That didn't count. ${miss} Put the ${knob}s back and swap again.`;
  if (miss) return miss;
  if (c.o.eq[band] <= -0.7 && c.i.eq[band] > -0.7 && c.i.eq[band] < -0.1) return `Deck ${c.in}'s ${knob} all the way up.`;
  return null;
};

/** Scratch the incoming deck in with its fader open and let go on the beat, read live by `scratchHint`. */
/** Scratching the new deck in: says whichever of its fader and the crossfader still holds it out. */
const scratchInWords = (c: Ctx): string => {
  const short = shortOf(c.s, c.in);
  if (short?.fader && short.crossfader) return `Deck ${c.in} fader up, crossfader to centre. Scratch it in on the beat.`;
  if (short?.crossfader) return `Crossfader to centre, scratching deck ${c.in}. Let go on the beat.`;
  if (short) return `Deck ${c.in} fader up, scratching its record. Let go on the beat.`;
  return `Scratch deck ${c.in} in. Let go on the beat.`;
};

const scratchIn = awaits('scratcha', scratchInWords, {
  countdown: true,
  praise: name('scratcha'),
  hint: scratchHint,
});

/** The coach's read of a wash out as it happens, and what to fix when it missed. */
export const washHint = (band: Band) => (c: Ctx): string | null => {
  const w = c.washes ? c.washes[band] : c.wash;
  if (!w || c.got.has(`wosha:${band}`)) return null;
  const again = `Turn deck ${c.out}'s ${BAND_LABEL[band].replace(/s$/, '')} back up, then down again`;
  if (w.drop > WASH_JUMP) return `That jumped. ${again}, smoothly.`;
  if (w.down && w.beats < WASH_BEATS) return `Too quick: ${w.beats.toFixed(1)} beats. ${again} over ${WASH_BEATS} beats or more.`;
  if (w.down) return `${again}, with both decks playing.`;
  return w.beats < WASH_BEATS ? `Slowly. ${Math.floor(w.beats)} of ${WASH_BEATS} beats.` : 'Keep going.';
};

export const LESSONS: readonly Lesson[] = [
  {
    trick: 'raida',
    key: 'raida',
    intro: 'Fade one track into the next.',
    // Faders only, so both basses play through the ride: no Rank! here (Nico).
    mudOk: true,
    steps: [
      // Faders only: no EQ in this one.
      xfadeOut, inFaderUp, playIn, sync, align,
      awaits('raida', (c) => `Slide the crossfader to deck ${c.in} over 2 bars.`, {
        praise: name('raida'),
      }),
      landIt((c) => `Let deck ${c.in} play on.`),
    ],
    miss: (m) => m.rideBeats !== null && m.rideBeats < 8
      ? `${Math.max(1, Math.round(m.rideBeats))} beats. Take 8 or more.`
      : 'Keep moving one way.',
  },
  {
    trick: 'blenda',
    key: 'blenda',
    intro: 'Play both tracks together.',
    steps: [
      faderDown, playIn, sync, align, killInLow,
      { ...bringInUp, breathe: 0 },
      awaits('blenda', () => 'Hold both together a bar.', {
        praise: name('blenda'),
        hint: (c) => `${Math.min(4, Math.floor(c.blendBeats))} / 4 beats${phaseHint(c) === 'Locked.' ? '' : `. ${phaseHint(c) ?? ''}`}`,
      }),
      finishBlend,
    ],
    miss: () => 'Hold both together a full bar.',
  },
  {
    trick: 'swop',
    band: 'low',
    key: 'swop:low',
    intro: 'Hand the bass over in one move.',
    steps: [
      faderDown, playIn, sync, align, killInLow,
      { ...bringInUp, praise: 'Both in.' },
      awaits('swop:low', (c) => `On the count, swap the Low from deck ${c.out} to deck ${c.in}.`, {
        countdown: true,
        praise: name('swop'),
        hint: swapHint('low'),
      }),
      landIt((c) => `Fade deck ${c.out} out to land it.`),
    ],
    miss: (m) => swapMiss(m.swap, m.beatSeconds) ?? 'Swap them together, both decks playing.',
  },
  {
    trick: 'drop',
    key: 'drop',
    // The new track comes in bass and all, so the drop is what you hear (Nico: with its Low killed and a bass swap
    // after it, the lesson sounded like a Swop!). The old track's bass makes room first.
    intro: 'Drop the new track in on the beat, bass and all.',
    steps: [
      cueIn(), sync, killOutLow, openPausedFader, inLowUp,
      awaits('drop', (c) => `Play deck ${c.in} on the count.`, {
        countdown: true,
        praise: name('drop'),
      }),
      { ...landIt((c) => `Fade deck ${c.out} out.`), hint: phaseHint },
    ],
    miss: () => 'Play it right on a beat.',
  },
  {
    trick: 'kat',
    key: 'kat',
    intro: 'Cut to the new track in one snap.',
    steps: [
      xfadeOut, inFaderUp,
      playIn, sync, align,
      awaits('kat', (c) => `On the count, snap to deck ${c.in} (${altKey(c.in === 'A' ? 'A' : 'D')}).`, {
        countdown: true,
        praise: name('kat'),
      }),
      landIt((c) => `Leave deck ${c.out} out.`),
    ],
    miss: katMiss,
  },
  {
    trick: 'wosha',
    band: 'high',
    key: 'wosha:high',
    intro: 'Fade one band of the old track away.',
    steps: [
      faderDown, playIn, sync, align, killInLow, bringInUp,
      awaits('wosha:high', (c) => `Slowly turn deck ${c.out}'s High down over 2 bars.`, {
        praise: name('wosha'),
        hint: washHint('high'),
      }),
      finishBlend,
    ],
    miss: () => 'Slower and smoother: 8 beats or more.',
  },
  {
    trick: 'marsta',
    key: 'marsta',
    noSync: true,
    // Marsta! is just the sync by hand (Nico): it lands on its own once matched and held, no bring-in or fade.
    soloMarsta: true,
    intro: 'Beatmatch by ear. No Sync.',
    steps: [
      faderDown,
      {
        id: 'tempo-off',
        say: (c) => `Deck ${c.in}'s tempo is off now.`,
        done: (c) => !matched(c.o, c.i),
        // The app moves the slider, so a match the DJ finds early (before play) never sends them back here.
        keep: () => true,
        act: 'detune-in',
      },
      playIn,
      {
        id: 'match-ear',
        say: (c) => `Match deck ${c.in}'s tempo slider by ear.`,
        done: (c) => steadySpeeds(c.o, c.i),
        undone: (c) => `Deck ${c.in}'s tempo moved.`,
        frees: ['tempo-off'],
        holdBeats: 2,
        breathe: 1,
        praise: 'Matched.',
        hint: matchByEarHint,
      },
      alignByHand,
      awaits('marsta', () => 'Keep the kicks locked a bar.', { id: 'hold-marsta', praise: name('marsta'), hint: recordHint }),
    ],
    miss: () => 'Match by slider, lock the kicks on the record (no nudge), hold a bar.',
  },
  {
    trick: 'backwud',
    key: 'backwud',
    intro: 'Spin the old track back and out.',
    steps: [
      faderDown, playIn, sync, align, killInLow, bringInUp,
      awaits('backwud', (c) => `Spin deck ${c.out} back, then its fader down.`, {
        praise: name('backwud'),
      }),
      landIt((c) => `Let deck ${c.in} play on.`),
    ],
    miss: () => 'Spin back harder, then cut within 2 beats.',
  },
  {
    trick: 'chop',
    band: 'low',
    key: 'chop:low',
    intro: 'Cut a band in and out on the beat.',
    steps: [
      faderDown, playIn, sync, align, killInLow, bringInUp,
      awaits('chop:low', (c) => `Chop deck ${c.out}'s Low on the beat, 4 times in 2 bars (${altKey('N')} / ${altKey('M')}).`, {
        praise: name('chop'),
      }),
      finishBlend,
    ],
    miss: () => 'Four fast kills in 2 bars, each on a beat.',
  },
  {
    trick: 'scratcha',
    key: 'scratcha',
    intro: 'Scratch the new track in.',
    steps: [
      faderDown, playIn, sync, align, killInLow,
      scratchIn,
      finishBlend,
    ],
    miss: (m) => scratchMiss(m, m.inId ?? 'B'),
  },
  {
    trick: 'dabbul',
    key: 'dabbul',
    intro: 'Drop both tracks together, basses and all.',
    steps: [
      faderDown, cueIn(true), sync, openPausedFader,
      {
        id: 'in-low-up',
        say: (c) => `Deck ${c.in} Low up.`,
        done: (c) => c.i.eq.low >= UP,
        undone: (c) => `Deck ${c.in}'s Low went down.`,
      },
      awaits('dabbul', (c) => `Play deck ${c.in} on the count.`, {
        countdown: true,
        praise: name('dabbul'),
      }),
      {
        // Two bass lines can only share the room for a moment: hand it to the new track before it turns to mud.
        id: 'out-low-down',
        say: (c) => `Kill deck ${c.out}'s Low.`,
        done: (c) => c.o.eq.low <= DOWN,
        frees: 'all',
        hint: phaseHint,
      },
      landIt((c) => `Fade deck ${c.out} out.`),
    ],
    miss: () => 'Play on the count, both basses up a bar.',
  },
];

/** The arrow key that selects a deck. */
const arrow = (d: DeckId) => (d === 'A' ? '←' : '→');
/** The crossfader key that sends it to a deck's end. */
const xfadeKey = (d: DeckId) => (d === 'A' ? 'A' : 'D');
/** The key that puts a deck's whole EQ back to flat. */
const flatKey = (d: DeckId) => (d === 'A' ? 'Q' : 'E');
/** The tempo slider's own setting, without a held nudge. */
const slider = (d: DeckSnap) => d.tempo - (d.nudge ?? 0);
/** Toward deck `d`'s end of the crossfader, -1..1 (1: all the way there). */
const xfadeToward = (c: Ctx, d: DeckId) => (d === 'A' ? -c.s.crossfader : c.s.crossfader);

/** Every Basics lesson starts with its deck playing, so each move is heard; passed at once if it already plays. */
const playOut: Step = {
  id: 'play-out',
  say: (c) => `Play deck ${c.out}.`,
  done: (c) => c.o.playing,
};

/** Picking a deck: the one the keys act on. The coach doesn't pick it for the DJ on these steps (`PICK_STEPS`). */
const pickIn: Step = {
  id: 'pick-in',
  say: (c) => `Pick deck ${c.in}: click it, or press ${arrow(c.in)}.`,
  done: (c) => c.s.selected === undefined || c.s.selected === c.in,
};

const pickOut: Step = {
  id: 'pick-out',
  say: (c) => `Back to deck ${c.out}: press ${arrow(c.out)}.`,
  done: (c) => c.s.selected === undefined || c.s.selected === c.out,
};

/**
 * The Basics: one lesson per set of controls, each tried every way it can be moved (mouse, scroll, key). They come
 * first in Teach me and give the yellow belt. Each runs on one deck, `out`.
 */
export const BASICS_LESSONS: readonly Lesson[] = [
  {
    trick: 'drop',
    basics: { title: 'Play & cue' },
    key: 'basics:play',
    intro: 'Start, stop and mark a spot.',
    steps: [
      { id: 'b-play', say: (c) => `Play deck ${c.out}: click ▶ or press Space.`, done: (c) => c.o.playing },
      { id: 'b-stop', say: () => 'Stop it: Space again.', done: (c) => !c.o.playing },
      {
        id: 'b-cue',
        say: () => 'Press Cue (S) to mark this spot.',
        done: (c) => !!c.entry && Math.abs(c.o.cue - c.entry.decks[c.out].cue) > 0.01,
      },
      {
        id: 'b-to-cue',
        say: () => 'Play on, then To cue (X) jumps back.',
        done: (c) => (c.pastCue ?? 0) >= 0.5 && Math.abs(c.o.position - c.o.cue) < 0.3,
        hint: (c) => (c.o.playing ? null : `Play deck ${c.out} first.`),
      },
      pickIn,
      pickOut,
    ],
  },
  {
    trick: 'raida',
    basics: { title: 'Faders & crossfader' },
    key: 'basics:faders',
    intro: 'Turn a deck up and down.',
    steps: [
      playOut,
      { id: 'b-fader-down', say: (c) => `Pull deck ${c.out}'s fader down with the mouse.`, done: (c) => c.o.volume <= 0.05 },
      { id: 'b-fader-up', say: () => 'Tap ↑ to bring it back up.', done: (c) => c.o.volume >= 0.8 },
      {
        id: 'b-xfade-in',
        say: (c) => `The crossfader: slide it to deck ${c.in}, or press ${xfadeKey(c.in)}.`,
        done: (c) => xfadeToward(c, c.in) >= 0.95,
      },
      {
        id: 'b-xfade-out',
        say: (c) => `Back to deck ${c.out}: press ${xfadeKey(c.out)}.`,
        done: (c) => xfadeToward(c, c.out) >= 0.95,
      },
      { id: 'b-xfade-centre', say: () => 'Centre it: press C.', done: (c) => Math.abs(c.s.crossfader) <= 0.05 },
    ],
  },
  {
    trick: 'swop',
    basics: { title: 'EQ knobs' },
    key: 'basics:eq',
    intro: 'Take the bass out and bring it back.',
    steps: [
      playOut,
      { id: 'b-eq-drag', say: (c) => `These are deck ${c.out}'s EQ knobs. Drag the Low down.`, done: (c) => c.o.eq.low <= -0.3 },
      { id: 'b-eq-scroll', say: () => 'Scroll on it to bring it back up.', done: (c) => c.o.eq.low >= UP },
      { id: 'b-eq-key', say: () => 'Tap N to turn it down.', done: (c) => c.o.eq.low <= DOWN },
      {
        id: 'b-eq-flat',
        say: (c) => `${flatKey(c.out)} puts deck ${c.out}'s EQ back to flat.`,
        done: (c) => Math.max(...Object.values(c.o.eq).map(Math.abs)) <= 0.02,
      },
    ],
  },
  {
    trick: 'scratcha',
    basics: { title: 'The record' },
    key: 'basics:record',
    intro: 'Scratch it, stop it, let it go.',
    steps: [
      playOut,
      { id: 'b-scratch-drag', say: (c) => `Drag deck ${c.out}'s record round to scratch.`, done: (c) => (c.scratched ?? 0) >= 0.5 },
      // Two fingers on a trackpad push the playing record on (Nico's Push); a mouse wheel scratches it.
      {
        id: 'b-scratch-scroll',
        say: () => 'Now scroll on it: it speeds up or slows down.',
        done: (c) => (c.scratched ?? 0) >= 0.3 || (c.pushed ?? 0) >= 0.1,
      },
      {
        id: 'b-hold',
        say: () => 'Press and hold it: the music stops.',
        done: (c) => (c.heldStill ?? 0) >= c.beat,
        // Pressed but still moving it: that's a scratch.
        hint: (c) => (c.pressed && (c.heldStill ?? 0) < 0.2 && (c.scratched ?? 0) > 0.05 ? 'Keep it still.' : null),
      },
      { id: 'b-let-go', say: () => 'Let go: it plays on.', done: (c) => !c.pressed && c.o.playing },
    ],
  },
  {
    trick: 'marsta',
    basics: { title: 'Tempo & nudge' },
    key: 'basics:tempo',
    intro: 'Speed a track up, then put it back.',
    steps: [
      playOut,
      { id: 'b-tempo-up', say: (c) => `Slide deck ${c.out}'s tempo up, to the right.`, done: (c) => slider(c.o) >= 2 },
      { id: 'b-tempo-reset', say: () => 'Right-click it to reset.', done: (c) => Math.abs(slider(c.o)) < 0.05 },
      { id: 'b-nudge', say: () => 'Hold . to nudge it ahead.', done: (c) => (c.o.nudge ?? 0) > 0, holdBeats: 1 },
    ],
  },
];

const comboName = (id: ComboId) => COMBOS.find((c) => c.id === id)!.name;

/**
 * All three of in's bands down, for the three swaps. Its Mid stops just short of the bottom: a deck with its Low
 * and Mid both killed isn't heard at all, and the swaps need both decks heard.
 */
const killInAll: Step = {
  id: 'kill-in-all',
  say: (c) => `Kill deck ${c.in}'s Low and High, Mid almost down.`,
  done: (c) => c.i.eq.low <= DOWN && c.i.eq.mid <= DOWN && c.i.eq.mid > KILLED && c.i.eq.high <= DOWN,
  hint: (c) => (c.i.eq.mid <= KILLED ? `Mid up a touch.` : null),
  undone: (c) => `One of deck ${c.in}'s EQs came back up.`,
};

const swapBand = (band: Band, first: boolean) => awaits(`swop:${band}`, (c) => {
  const knob = BAND_LABEL[band].replace(/s$/, '');
  return `${first ? 'On a beat' : 'A bar later'}, swap the ${knob} from deck ${c.out} to deck ${c.in}.`;
}, { countdown: true, praise: `${name('swop')} ${BAND_LABEL[band]}`, hint: swapHint(band) });

const washBand = (band: Band, say: (c: Ctx) => string) => awaits(`wosha:${band}`, say, {
  praise: `${name('wosha')} ${BAND_LABEL[band]}`,
  hint: washHint(band),
});

/**
 * Combo lessons, after Dabbul Drop! in the gold lesson: each walks through its parts one at a time, and lands
 * with the named combo.
 */
export const COMBO_LESSONS: readonly Lesson[] = [
  {
    trick: 'raida',
    combo: 'kickflip',
    key: 'combo:kickflip',
    intro: 'Swap the Lows, then fade out.',
    steps: [
      faderDown, playIn, sync, align, killInLow, bringInUp, swapBand('low', true),
      awaits('raida', (c) => `Fade deck ${c.out} out over 2 bars.`, {
        id: 'do-raida-fader',
        praise: comboName('kickflip'),
      }),
      landIt((c) => `Let deck ${c.in} play on.`),
    ],
    miss: () => 'Swap, then a slow 2-bar fade.',
  },
  {
    trick: 'swop',
    combo: 'trippul',
    key: 'combo:trippul',
    intro: 'Swap all three EQs, a bar apart.',
    steps: [
      faderDown, playIn, sync, align, killInAll, bringInUp,
      // The Mids last: once the old track's Low and Mid are both down it's no longer heard, and the mix lands.
      swapBand('low', true), swapBand('high', false), swapBand('mid', false),
      landIt((c) => `Fade deck ${c.out} out to land it.`),
    ],
    miss: () => 'Each swap on a beat, a bar apart.',
  },
  {
    trick: 'wosha',
    combo: 'weeva',
    key: 'combo:weeva',
    intro: 'The slow Trippul Swop!: wash all three EQs out.',
    steps: [
      faderDown, playIn, sync, align, killInLow, bringInUp,
      washBand('high', (c) => `Slowly turn deck ${c.out}'s High down over 2 bars.`),
      washBand('mid', (c) => `Now deck ${c.out}'s Mid, slowly over 2 bars.`),
      // The Low last: once the old track's Low and Mid are both down it's no longer heard, and the mix lands.
      washBand('low', (c) => `Last, deck ${c.out}'s Low over 2 bars, deck ${c.in}'s Low up as it goes.`),
      landIt((c) => `Deck ${c.in}'s Low up.`),
    ],
    miss: () => 'Wash each EQ out slowly, over 2 bars or more.',
  },
  {
    trick: 'backwud',
    combo: 'pull-up',
    key: 'combo:pull-up',
    intro: 'Drop in, then spin the old track out.',
    steps: [
      cueIn(), sync, killInLow, openPausedFader,
      awaits('drop', (c) => `Play deck ${c.in} on the count.`, { countdown: true, praise: name('drop') }),
      awaits('backwud', (c) => `Spin deck ${c.out} back, then its fader down.`, {
        praise: comboName('pull-up'),
      }),
      landIt((c) => `Let deck ${c.in} play on.`),
    ],
    miss: () => 'Drop on a beat, spin back, cut within 2 beats.',
  },
  {
    trick: 'chop',
    band: 'low',
    combo: 'tea',
    key: 'combo:tea',
    intro: 'Chop the old Low, then swap the Lows.',
    steps: [
      faderDown, playIn, sync, align, killInLow, bringInUp,
      // A real swap after the chops (Nico): the old bass back in, then traded for the new one on a beat, not the
      // last chop left down with only the new Low brought up.
      awaits('chop:low', (c) => `Snap deck ${c.out}'s Low down on the beat, 4 times in 2 bars.`, {
        praise: name('chop'),
      }),
      {
        id: 'out-low-back-up',
        say: (c) => `Deck ${c.out}'s Low back up.`,
        done: (c) => c.o.eq.low >= UP,
        frees: 'all',
      },
      swapBand('low', true),
      landIt((c) => `Fade deck ${c.out} out to land it.`),
    ],
    miss: () => 'Four chops, old Low back up, then swap on a beat.',
  },
  {
    trick: 'marsta',
    combo: 'old-skool',
    key: 'combo:old-skool',
    noSync: true,
    intro: 'Match by ear, then hold the blend.',
    steps: [
      faderDown,
      {
        id: 'tempo-off',
        say: (c) => `Deck ${c.in}'s tempo is off now.`,
        done: (c) => !matched(c.o, c.i),
        keep: () => true,
        act: 'detune-in',
      },
      playIn,
      {
        id: 'match-ear',
        say: (c) => `Match deck ${c.in}'s tempo slider by ear.`,
        done: (c) => steadySpeeds(c.o, c.i),
        undone: (c) => `Deck ${c.in}'s tempo moved.`,
        frees: ['tempo-off'],
        holdBeats: 2,
        breathe: 1,
        praise: 'Matched.',
        hint: matchByEarHint,
      },
      alignByHand, killInLow,
      awaits('marsta', (c) => bringInWords(c) ?? `Bring deck ${c.in} in.`, { praise: name('marsta'), hint: recordHint }),
      awaits('blenda', () => 'Hold both together a bar.', { praise: comboName('old-skool') }),
      finishBlend,
    ],
    miss: () => 'No Sync, then hold a bar.',
  },
  {
    trick: 'dabbul',
    combo: 'trabbul',
    key: 'combo:trabbul',
    intro: 'Double drop, then swap the Lows.',
    steps: [
      faderDown, cueIn(true), sync, openPausedFader, inLowUp,
      awaits('dabbul', (c) => `Play deck ${c.in} on the count.`, {
        countdown: true,
        praise: name('dabbul'),
      }),
      {
        id: 'in-low-down',
        say: (c) => `Kill deck ${c.in}'s Low.`,
        done: (c) => c.i.eq.low <= DOWN,
        frees: 'all',
      },
      swapBand('low', true),
      landIt((c) => `Fade deck ${c.out} out to land it.`),
    ],
    miss: () => 'Drop on the count, then swap.',
  },
  {
    trick: 'kat',
    combo: 'kat-froat',
    key: 'combo:kat-froat',
    intro: 'Scratch in, then cut the old track out.',
    steps: [
      faderDown, playIn, sync, align, killInLow,
      scratchIn,
      // The snap is the Kat! lesson's: a crossfader jump (Alt+A / Alt+D). A channel fader can't be slammed in 150 ms by hand.
      awaits('kat', (c) => `On the count, snap to deck ${c.in} (${altKey(c.in === 'A' ? 'A' : 'D')}).`, {
        countdown: true,
        praise: comboName('kat-froat'),
      }),
      landIt((c) => `Leave deck ${c.out} out.`),
    ],
    miss: (m) => (m.got?.has('scratcha') ? katMiss(m) : `No Scratcha! first. ${scratchMiss(m, m.inId ?? 'B')}`),
  },
];

/** A lesson's group: Basics, its trick's, or Combos & specials for a combo lesson. */
export const lessonGroup = (l: Lesson): Group => (l.basics ? 'basics' : l.combo ? 'special' : TRICKS[l.trick].group);

/** The tutorial in the picker's order: Basics, Fade, EQ, Deck, then Combos & specials (Dabbul Drop!, then every combo). */
export const TUTORIAL: readonly Lesson[] = GROUPS.flatMap((g) =>
  [...BASICS_LESSONS, ...LESSONS, ...COMBO_LESSONS].filter((l) => lessonGroup(l) === g));

/** The lesson's title: a Basics lesson's own, the trick with its band for banded tricks ("Swop! (Lows)"), or the combo's name. */
export const lessonTitle = (l: Lesson) =>
  l.basics ? l.basics.title : l.combo ? comboName(l.combo) : `${TRICKS[l.trick].name}${l.band ? ` (${BAND_LABEL[l.band]})` : ''}`;
