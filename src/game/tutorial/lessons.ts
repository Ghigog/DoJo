import { altKey } from '../../ui/key-hints/modifier';
import { BAND_LABEL, TRICKS, type Band, type TrickId } from '../tricks/catalog';
import {
  AUDIBLE_GAIN, WASH_BEATS, katWindowBeats, WASH_JUMP, audible, beatAt, faderGain, matched, offBeat, offPhrase, phaseGap, tempoGap, type DeckId, type DeckSnap,
  type Snapshot,
} from '../tricks/signals';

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
}

export type StepAct = 'detune-in';

export interface Lesson {
  trick: TrickId;
  band?: Band;
  /** The line entry key the lesson is about ("swop:low"). */
  key: string;
  intro: string;
  steps: Step[];
  /** Sync isn't allowed: pressing it starts the try again. */
  noSync?: boolean;
  /** Why a try that landed without the trick missed, from what the tutor measured. */
  miss?: (m: Measure) => string;
}

/** What the tutor measures during a try, for the coach's notes on a miss. */
export interface Measure {
  /** Beats from both decks heard to the outgoing deck gone. */
  rideBeats: number | null;
  /** Beats between the outgoing band going down and the incoming band coming up. */
  bandGapBeats: number | null;
  /** Seconds the crossfader's last trip from the outgoing end to the incoming end took. */
  cutSeconds: number | null;
  /** Beats off the beat when the incoming deck got louder on that trip (negative: early). */
  cutBeats: number | null;
  /** Seconds per beat of the outgoing deck as it plays now. */
  beatSeconds: number;
}

/** A Kat! is a crossfader move under 150 ms; one sample (30 a second) of slack for how it was measured. */
const KAT_SECONDS = 0.15 + 1 / 30;

/** Why a snap of the crossfader wasn't a Kat!. */
export function katMiss(m: Measure): string {
  if (m.cutSeconds !== null && m.cutSeconds > KAT_SECONDS) {
    return `That move took ${m.cutSeconds.toFixed(1)} s. A Kat! is under 0.15 s: click the A or D at the crossfader's end (or press ${altKey('A')} / ${altKey('D')}) instead of dragging it.`;
  }
  if (m.cutSeconds !== null && m.cutBeats !== null && Math.abs(m.cutBeats) > katWindowBeats(m.beatSeconds)) {
    const ms = Math.round(Math.abs(m.cutBeats) * m.beatSeconds * 1000);
    const window = Math.round(katWindowBeats(m.beatSeconds) * m.beatSeconds * 1000);
    return `Quick enough, but ${ms} ms ${m.cutBeats < 0 ? 'early' : 'late'} (a Kat! has ${window} ms either side). Watch the beat squares and snap as one lights.`;
  }
  return 'Snap it all the way across in one go, on a beat, with the tempos matched.';
}

const UP = -0.1;
const DOWN = -0.7;
const LOCKED = 1 / 16;

/** Beats deck `i` sits ahead of deck `o` (negative: behind), −0.5..0.5, or null without both grids. */
export function signedPhase(o: DeckSnap, i: DeckSnap): number | null {
  const x = beatAt(o);
  const y = beatAt(i);
  if (x === null || y === null) return null;
  const d = y - x;
  return d - Math.round(d);
}

/** Beats to the outgoing deck's next phrase start (1..32), or null without a grid. */
export function beatsToPhrase(o: DeckSnap): number | null {
  const b = beatAt(o);
  if (b === null) return null;
  const into = ((b % 32) + 32) % 32;
  return Math.ceil(32 - into);
}

const pct = (x: number) => `${(Math.abs(x) * 100).toFixed(1)}%`;

/** The coach's read of the tempo and phase between the decks. */
export function matchHint(c: Ctx): string | null {
  const gap = tempoGap(c.o, c.i);
  if (gap === null) return null;
  if (!matched(c.o, c.i)) {
    const faster = (c.i.bpm ?? 0) * (1 + c.i.tempo / 100) > (c.o.bpm ?? 0) * (1 + c.o.tempo / 100);
    return `Deck ${c.in} runs ${pct(gap)} ${faster ? 'fast' : 'slow'}.`;
  }
  return phaseHint(c);
}

export function phaseHint(c: Ctx): string | null {
  if (!c.i.playing) return null;
  const p = signedPhase(c.o, c.i);
  if (p === null) return null;
  if (Math.abs(p) <= LOCKED) return 'Locked.';
  const beats = Math.abs(p) >= 0.25 ? 'a long way' : 'a touch';
  return p > 0
    ? `Deck ${c.in} is ${beats} ahead: hold , to slow it.`
    : `Deck ${c.in} is ${beats} behind: hold . to push it.`;
}

const inSilent = (c: Ctx) => faderGain(c.s, c.in) <= AUDIBLE_GAIN;
const locked = (c: Ctx) => {
  const g = phaseGap(c.o, c.i);
  return c.i.playing && matched(c.o, c.i) && g !== null && g <= LOCKED;
};
const atCue = (d: DeckSnap) => !d.playing && Math.abs(d.position - d.cue) < 0.08;

// Steps the lessons share. Setup steps pass without a pause; the music breathes after the ones that change
// what the room hears or that took the DJ some work.

const faderDown: Step = {
  id: 'fader-down',
  say: (c) => `Pull deck ${c.in}'s fader all the way down.`,
  done: inSilent,
  undone: (c) => `Deck ${c.in}'s fader came up.`,
};

const playIn: Step = {
  id: 'play-in',
  say: (c) => `Press play on deck ${c.in}. The room still only hears deck ${c.out}.`,
  done: (c) => c.i.playing,
  undone: (c) => `Deck ${c.in} stopped.`,
};

const sync: Step = {
  id: 'sync',
  say: (c) => `Press Sync on deck ${c.in} (-) to match its tempo to deck ${c.out}.`,
  done: (c) => matched(c.o, c.i),
  undone: (c) => `Deck ${c.in}'s tempo moved.`,
  hint: matchHint,
};

const align: Step = {
  id: 'align',
  say: (c) => `Now line the beats up. Hold , or . to nudge deck ${c.in} until I say locked.`,
  done: locked,
  // Looser than locked, so the coach only goes back when the beats have really drifted apart.
  keep: (c) => {
    const g = phaseGap(c.o, c.i);
    return c.i.playing && matched(c.o, c.i) && g !== null && g <= 1 / 8;
  },
  undone: (c) => (c.i.playing ? 'The beats drifted apart.' : `Deck ${c.in} stopped.`),
  holdBeats: 2,
  breathe: 1,
  praise: 'Locked in. Have a listen.',
  hint: phaseHint,
};

const killInLow: Step = {
  id: 'kill-in-low',
  say: (c) => `Turn deck ${c.in}'s Low all the way down (${altKey('N')} on deck ${c.in}) so the basses won't clash.`,
  done: (c) => c.i.eq.low <= DOWN,
  undone: (c) => `Deck ${c.in}'s Low came back up.`,
};

const bringInUp: Step = {
  id: 'bring-in-up',
  say: (c) => `Bring deck ${c.in}'s fader up. Both decks play now.`,
  done: (c) => audible(c.s, c.in) && faderGain(c.s, c.in) >= 0.5,
  frees: ['fader-down'],
  breathe: 1,
  praise: 'Hear them together.',
  hint: phaseHint,
};

const cueIn = (onPhrase = false): Step => ({
  id: onPhrase ? 'cue-phrase' : 'cue-beat',
  say: (c) => onPhrase
    ? `Pause deck ${c.in} and set its cue on the first beat of a phrase, like the track's very first beat (S sets the cue).`
    : `Pause deck ${c.in} and set its cue right on a beat (S sets the cue, X jumps back to it).`,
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
    return off <= 1 / 8 ? null : `Your cue sits ${off.toFixed(2)} beats off. Move it closer.`;
  },
});

const openPausedFader: Step = {
  id: 'open-paused',
  say: (c) => `Open deck ${c.in}'s fader. It's paused, so nothing changes yet.`,
  done: (c) => !c.i.playing && faderGain(c.s, c.in) >= 0.5,
  undone: (c) => (c.i.playing ? `Deck ${c.in} is playing.` : `Deck ${c.in}'s fader came down.`),
  frees: ['fader-down'],
};

const xfadeOut: Step = {
  id: 'xfade-out',
  say: (c) => `Put the crossfader all the way over to deck ${c.out}'s side.`,
  done: (c) => (c.out === 'A' ? -c.s.crossfader : c.s.crossfader) >= 0.95,
  undone: () => 'The crossfader moved.',
};

const inFaderUp: Step = {
  id: 'in-volume-up',
  say: (c) => `Bring deck ${c.in}'s fader up. The crossfader keeps it out of the room.`,
  done: (c) => c.i.volume >= 0.8,
  undone: (c) => `Deck ${c.in}'s fader came down.`,
};

const landIt = (text: (c: Ctx) => string): Step => ({
  id: 'land', say: text, done: (c) => c.got.has('landed'), frees: 'all',
});

const finishBlend = landIt(
  (c) => `Now finish: bring deck ${c.in}'s Low up as deck ${c.out}'s goes down, then fade deck ${c.out} out.`,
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

/** The coach's read of a wash out as it happens, and what to fix when it missed. */
export const washHint = (band: Band) => (c: Ctx): string | null => {
  const w = c.wash;
  if (!w || c.got.has(`wosha:${band}`)) return null;
  const again = `Turn deck ${c.out}'s ${BAND_LABEL[band].replace(/s$/, '')} back up, then down again`;
  if (w.drop > WASH_JUMP) return `That jumped. ${again}, smoothly.`;
  if (w.down && w.beats < WASH_BEATS) return `Too quick: ${w.beats.toFixed(1)} beats. ${again} over ${WASH_BEATS} beats or more.`;
  if (w.down) return `${again}, with both decks playing.`;
  return w.beats < WASH_BEATS ? `Slowly. ${Math.floor(w.beats)} of ${WASH_BEATS} beats.` : 'Slow and steady. Keep going down.';
};

export const LESSONS: readonly Lesson[] = [
  {
    trick: 'raida',
    key: 'raida',
    intro: 'The fader ride. Fade one track into the next, slow and smooth.',
    steps: [
      xfadeOut, inFaderUp, playIn, sync, align, killInLow,
      awaits('raida', (c) => `Ride it: over two bars, slide the crossfader across to deck ${c.in}. No turning back.`, {
        praise: `${name('raida')} Smooth.`,
      }),
      landIt((c) => `Bring deck ${c.in}'s Low back up and let it play on its own to land it.`),
    ],
    miss: (m) => m.rideBeats !== null && m.rideBeats < 8
      ? `That ride took ${Math.max(1, Math.round(m.rideBeats))} beats. Take 8 or more, about two bars.`
      : 'Keep the crossfader moving one way, toward the new track.',
  },
  {
    trick: 'blenda',
    key: 'blenda',
    intro: 'The long blend. Two tracks playing together, locked, for 8 bars.',
    steps: [
      faderDown, playIn, sync, align, killInLow, { ...bringInUp, breathe: 0 },
      awaits('blenda', () => 'Keep both playing together. Ride it out for 32 beats.', {
        praise: `${name('blenda')} That's a blend.`,
        hint: (c) => `${Math.min(32, Math.floor(c.blendBeats))} / 32 beats${phaseHint(c) === 'Locked.' ? '' : `. ${phaseHint(c) ?? ''}`}`,
      }),
      finishBlend,
    ],
    miss: () => 'Hold both decks together, beats lined up, for the full 32 beats before fading out.',
  },
  {
    trick: 'swop',
    band: 'low',
    key: 'swop:low',
    intro: 'The bass swap. Hand the bass line from one track to the other in one move.',
    steps: [
      faderDown, playIn, sync, align, killInLow,
      { ...bringInUp, praise: 'Hear them together. The basses wait their turn.' },
      awaits('swop:low', (c) => `On the next phrase, swap the basses: deck ${c.out}'s Low down and deck ${c.in}'s Low up, at the same moment.`, {
        countdown: true,
        praise: `${name('swop')} Bass handed over.`,
      }),
      landIt((c) => `Fade deck ${c.out} out to land it.`),
    ],
    miss: (m) => m.bandGapBeats !== null && m.bandGapBeats > 1
      ? `The two Lows moved ${m.bandGapBeats.toFixed(1)} beats apart. Turn them together, within a beat.`
      : 'Turn one Low down and the other up together, with both decks playing.',
  },
  {
    trick: 'drop',
    key: 'drop',
    intro: 'The drop-in. Start the new track from its cue, right on the beat.',
    steps: [
      cueIn(), sync, killInLow, openPausedFader,
      awaits('drop', (c) => `Press play on deck ${c.in} right on a beat. On the phrase start for a Peng!`, {
        countdown: true,
        praise: `${name('drop')} Right in.`,
      }),
      { ...finishBlend, hint: phaseHint },
    ],
    miss: () => 'Play it from the cue, with its fader already open, right on one of the beats.',
  },
  {
    trick: 'kat',
    key: 'kat',
    intro: 'The quick cut. Switch tracks in one snap of the crossfader.',
    steps: [
      xfadeOut, inFaderUp,
      playIn, sync, align,
      awaits('kat', (c) => `Now snap the crossfader across to deck ${c.in}, right on a beat: click the ${c.in === 'A' ? 'A' : 'D'} at its end or press ${altKey(c.in === 'A' ? 'A' : 'D')}. Don't drag.`, {
        countdown: true,
        praise: `${name('kat')} Sharp.`,
      }),
      landIt((c) => `Leave deck ${c.out} out to land it.`),
    ],
    miss: katMiss,
  },
  {
    trick: 'wosha',
    band: 'high',
    key: 'wosha:high',
    intro: 'The wash out. Let the old track fade away one band at a time.',
    steps: [
      faderDown, playIn, sync, align, killInLow, bringInUp,
      awaits('wosha:high', (c) => `Wash deck ${c.out}'s Highs out: turn its High down slowly and steadily, over two bars or more.`, {
        praise: `${name('wosha')} Washed out.`,
        hint: washHint('high'),
      }),
      finishBlend,
    ],
    miss: () => `Turn the outgoing deck's High down slowly, over 8 beats or more, without big jumps.`,
  },
  {
    trick: 'marsta',
    key: 'marsta',
    noSync: true,
    intro: 'The beatmatch by ear. Match the speed and line up the beats like on vinyl, no Sync this time.',
    steps: [
      faderDown,
      {
        id: 'tempo-off',
        say: (c) => `The coach knocks deck ${c.in}'s tempo off. You'll find the match yourself.`,
        done: (c) => !matched(c.o, c.i),
        // The app moves the slider, so a match the DJ finds early (before play) never sends them back here.
        keep: () => true,
        act: 'detune-in',
      },
      playIn,
      {
        id: 'match-ear',
        say: (c) => `Move deck ${c.in}'s tempo slider until it matches deck ${c.out}. Don't press Sync.`,
        done: (c) => matched(c.o, c.i),
        undone: (c) => `Deck ${c.in}'s tempo moved.`,
        frees: ['tempo-off'],
        holdBeats: 2,
        breathe: 1,
        praise: 'Matched by ear. Lovely.',
        hint: matchHint,
      },
      align, killInLow,
      awaits('marsta', (c) => `Bring deck ${c.in}'s fader up.`, { praise: `${name('marsta')} Proper skills.` }),
      finishBlend,
    ],
    miss: () => 'Match the speed with the slider alone (no Sync), line the kicks up and hold them a bar before you bring the new track in.',
  },
  {
    trick: 'backwud',
    key: 'backwud',
    intro: 'The rewind. Spin the old track back and it\'s gone.',
    steps: [
      faderDown, playIn, sync, align, killInLow, bringInUp,
      awaits('backwud', (c) => `Spin deck ${c.out} back: drag its record hard backwards, then pull its fader straight down.`, {
        praise: `${name('backwud')} Pull up!`,
      }),
      landIt((c) => `Let deck ${c.in} carry on to land it.`),
    ],
    miss: () => 'Drag the old record back hard (a second and a half of track in under a beat), then cut it within two beats.',
  },
  {
    trick: 'chop',
    band: 'low',
    key: 'chop:low',
    intro: 'The chop. Cut a band in and out, on the beat.',
    steps: [
      faderDown, playIn, sync, align, killInLow, bringInUp,
      awaits('chop:low', (c) => `Chop deck ${c.out}'s Low: kill it and bring it back on the beat, four times in two bars (${altKey('N')} kills it, ${altKey('M')} brings it back to Flat).`, {
        praise: `${name('chop')} Choppy.`,
      }),
      finishBlend,
    ],
    miss: () => 'Kill the Low fast (all the way down in a blink) four times in two bars, each one on a beat.',
  },
  {
    trick: 'scratcha',
    key: 'scratcha',
    intro: 'The scratch-in. Bring the new track in with your hand on the record.',
    steps: [
      faderDown, playIn, sync, align, killInLow,
      awaits('scratcha', (c) => `Open deck ${c.in}'s fader and scratch its record back and forth, then let go on a beat of deck ${c.out} while deck ${c.in}'s playhead is blue.`, {
        praise: `${name('scratcha')} Clean landing.`,
      }),
      finishBlend,
    ],
    miss: () => 'Let go of the record so it carries on right on the other deck\'s beat, with the tempos matched.',
  },
  {
    trick: 'dabbul',
    key: 'dabbul',
    intro: 'The double drop. Both tracks hit a phrase at once, basses and all.',
    steps: [
      faderDown, cueIn(true), sync, openPausedFader,
      {
        id: 'in-low-up',
        say: (c) => `Keep deck ${c.in}'s Low up for this one. Both basses hit together on the drop, then you take deck ${c.out}'s out.`,
        done: (c) => c.i.eq.low >= UP,
        undone: (c) => `Deck ${c.in}'s Low went down.`,
      },
      awaits('dabbul', (c) => `Press play on deck ${c.in} exactly as deck ${c.out} hits its next phrase. I'll count you in.`, {
        countdown: true,
        praise: `${name('dabbul')} Big.`,
      }),
      {
        // Two bass lines can only share the room for a moment: hand it to the new track before it turns to mud.
        id: 'out-low-down',
        say: (c) => `Two basses now. Turn deck ${c.out}'s Low all the way down (${altKey('N')} on deck ${c.out}) so deck ${c.in}'s bass carries on alone.`,
        done: (c) => c.o.eq.low <= DOWN,
        frees: 'all',
        hint: phaseHint,
      },
      landIt((c) => `Now fade deck ${c.out} out to land it.`),
    ],
    miss: () => 'Start the new track on its phrase start right as the old one reaches a phrase, and keep both basses up for a bar.',
  },
];

/** The lesson's title, with its band for banded tricks ("Swop! (Lows)"). */
export const lessonTitle = (l: Lesson) => `${TRICKS[l.trick].name}${l.band ? ` (${BAND_LABEL[l.band]})` : ''}`;
