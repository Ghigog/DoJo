import { BAILS, BANDS, GROUP_LABEL, MODS, TRICKS, type BailId, type Band, type ComboId, type Group, type ModId, type Stars, type TrickId } from '../tricks/catalog';
import type { TrickEvent } from '../tricks/engine';
import {
  AUDIBLE_GAIN, audible, beatAt, beatSeconds, biggestDrop, faderGain, katWindowBeats, matched, other, phaseGap, swapTurns, WASH_UP, washSpan, washStart,
  type ControlEvent, type DeckId, type SwapTurns,
  type Snapshot,
} from '../tricks/signals';
import {
  bandsDown, beatsToPhrase, eqUpWords, lessonGroup, lessonTitle, letGoWords, TUTORIAL, type Ctx, type Lesson, type LetGo, type Measure, type Step, type StepAct, type Wash,
} from './lessons';
import { signedPhase } from '../tricks/match-words';
import { shortOf, type Short } from './targets';

/** Spun back this far (seconds of track) within a beat is a Backwud!'s spin, not a scratch: the engine's rule. */
const SPIN_BACK_SECONDS = 1.5;

const freshWashes = () => Object.fromEntries(BANDS.map((b) => [b, []])) as unknown as Record<Band, { t: number; v: number }[]>;
const freshSwaps = () => Object.fromEntries(BANDS.map((b) => [b, { lastUp: null, lastDown: null, down: null, up: null }])) as
  Record<Band, { lastUp: number | null; lastDown: number | null; down: [number, number] | null; up: [number, number] | null }>;

/**
 * The tutorial's coach: walks the DJ through every trick, one lesson at a time, without ever touching
 * the music. It reads the same snapshots and engine events as the scoring HUD, says one instruction at a
 * time, waits for it to be met, and praises the big steps in passing (never an OK mid-mix). A try ends when
 * the engine lands or bails the line; the coach scores the lesson (stars) or says what to fix and goes again.
 */

export type Tone = 'say' | 'praise' | 'fix' | 'result' | 'done';

export interface LessonResult {
  key: string;
  tries: number;
  landed: boolean;
  mods: ModId[];
  /** 0 to 3: the best stars the lesson's trick landed with (a combo or a special, gold, counts 3). */
  stars: number;
}

/**
 * What the coach needs read while nothing is mixing: a lesson's intro, its result and why a try failed. It
 * shows in the coach's bubble and waits for OK. Never mid-mix: praise after a step is said, not carded.
 */
export interface TutorCard {
  kind: 'intro' | 'result' | 'fail';
  /** The nasty on a fail card: the bail's own sticker, or the one closest to the miss. */
  nasty?: BailId;
  /** The trick the card is about, when it isn't the open lesson's: a result shows after the next lesson is up. */
  trick?: TrickId;
  /** The combo, on a combo lesson's card. */
  combo?: ComboId;
  /** "Rank!", the lesson's name, "Nice!" or the stars. */
  title: string;
  /** Small print under the title: "Mud", "No Swop! (Lows)", "Lesson 3 of 11". */
  term: string;
  text: string;
}

export interface TutorView {
  on: boolean;
  /** Lesson index, 0-based. */
  lesson: number;
  total: number;
  title: string;
  trick: TrickId | null;
  /** A combo lesson's combo (its sticker), else null. */
  combo: ComboId | null;
  /** The lesson's group (Fade, EQ, Deck, Combos & specials). */
  group: Group | null;
  text: string;
  /** Live read of what the DJ is doing ("Deck B is a touch ahead"), or what to set up first. */
  hint: string | null;
  tone: Tone;
  /** Beats to the outgoing deck's next phrase, when the step is timed to it. */
  countdown: number | null;
  /** On a timed step, the beat of the bar the outgoing deck is on (0..3) as it is heard, for the beat squares. */
  pulse: number | null;
  /** The open step's id ("align", "do-swop:low"), or null outside a try. */
  stepId: string | null;
  /** The deck playing alone when the try started (the incoming one is the other), or null outside a try. */
  out: DeckId | null;
  /** Step within the lesson, 0-based, and how many. */
  step: number;
  steps: number;
  /** Stars per lesson, or null where not done yet. */
  stars: (number | null)[];
  /** Per lesson, true where it was skipped and not landed since. */
  skipped?: boolean[];
  /** The card waiting for OK, or null. */
  card: TutorCard | null;
  /**
   * The try's steps as a checklist, in order (no show-only steps): what each
   * asks, and whether it is done, open now or still to come. Empty outside a try.
   */
  plan?: PlanItem[];
}

export interface PlanItem {
  text: string;
  state: 'done' | 'now' | 'next';
}

export type TutorMood = 'cheer' | 'celebrate' | 'hmm';

export interface TutorOptions {
  onChange?: (view: TutorView) => void;
  onMood?: (mood: TutorMood) => void;
  /**
   * A try failed (a bail, a miss, Sync in a by-ear lesson): set the decks up fresh for the next try. The app
   * restarts both tracks from the top: `out` plays with its fader up, the other waits at its start, faders
   * down, EQs flat, crossfader centred. The only time the tutor changes what the room hears.
   */
  onRetry?: (out: DeckId) => void;
  /** A step with an `act` opened unmet: the app does it (detunes deck `deck`), once per try. */
  onAct?: (act: StepAct, deck: DeckId) => void;
  /**
   * The next lesson opens after a landed or skipped one, with the music still going: the app puts the knobs
   * the last lesson moved back to their start (EQs flat, FX off) so the new lesson begins clean.
   */
  onNextLesson?: () => void;
  storage?: Pick<Storage, 'getItem' | 'setItem'>;
  lessons?: readonly Lesson[];
}

const DEFAULT_BEAT = 0.5;
/** How much of the outgoing band's history the wash out's read keeps: past an 8-bar wash at 60 BPM. */
const WASH_KEEP_SECONDS = 40;
/** v2: lessons by group, and stars are the trick's own (v1 scored landed / first try / modifier). */
export const STORAGE_KEY = 'dojo.tutorial.v2';

type Phase = 'off' | 'intro' | 'step' | 'breathe' | 'between' | 'failed' | 'done';

/** A lesson's stars: the best its trick landed with in the try, or 3 for a gold one (a combo or a special). */
export function starsFor(landed: boolean, best: Stars | 'gold' | 0): number {
  if (!landed) return 0;
  return best === 'gold' ? 3 : Math.max(1, best);
}

/**
 * Why a lesson's start is waiting, or null once one deck plays alone and the other has a track. A Basics lesson
 * (`basics`) needs only a track on one deck.
 */
export function gateText(s: Snapshot | null, lineOpen: boolean, basics = false): string | null {
  if (basics) return !s || !(['A', 'B'] as const).some((id) => s.decks[id].bpm) ? 'Load a track on a deck to start.' : null;
  if (!s) return 'Load a track on each deck to start.';
  const missing = (['A', 'B'] as const).filter((id) => !s.decks[id].bpm);
  if (missing.length) return missing.length === 2 ? 'Load a track on each deck to start.' : `Load a track on deck ${missing[0]}.`;
  const heard = (['A', 'B'] as const).filter((id) => audible(s, id));
  if (lineOpen || heard.length === 2) return 'Finish this mix first: bring one deck all the way down.';
  if (!heard.length) return 'Press play on a deck and bring its fader up.';
  return null;
}

/** Why a press of Play at the Drop! step wasn't a Drop!: how far off the beat it was, or what else to check. */
export function dropMiss(off: number | null, beat: number): string {
  if (off !== null && Math.abs(off) > katWindowBeats(beat)) {
    return `${Math.round(Math.abs(off) * beat * 1000)} ms ${off < 0 ? 'early' : 'late'}. Press Play right on a beat.`;
  }
  return 'Play from the cue, with the fader open, on a beat.';
}

export function createTutor({
  onChange = () => {}, onMood = () => {}, onRetry = () => {}, onAct = () => {}, onNextLesson = () => {}, storage, lessons = TUTORIAL,
}: TutorOptions = {}) {
  const saved = load();
  let index = Math.min(saved.lesson, lessons.length);
  const results: Record<string, LessonResult> = saved.results;
  const skippedKeys = new Set<string>(Array.isArray(saved.skipped) ? saved.skipped : []);

  let phase: Phase = 'off';
  /** The group being taught: the lessons run through it, then stop. Null runs every lesson. */
  let group: Group | null = null;
  /** The best stars the lesson's trick landed with in this try. */
  let best: Stars | 'gold' | 0 = 0;
  let last: Snapshot | null = null;
  let lineOpen = false;
  /** The open line is a Marsta! landing on its own (no transition): it banks at once and ends no lesson but its own. */
  let soloLine = false;
  let text = '';
  let tone: Tone = 'say';
  let card: TutorCard | null = null;

  // The try in progress.
  let out: DeckId = 'A';
  let stepIndex = 0;
  let metSinceEntry = true;
  let holdSince: number | null = null;
  /** When the open step came up, for a step that waits (`Step.wait`). */
  let enteredAt = 0;
  let got = new Set<string>();
  let synced = false;
  /** Seconds of track the incoming deck's record was scratched through since the open step began. */
  let scratched = 0;
  /** Seconds of track the same record was pushed through (two-finger scroll while it plays). */
  let pushed = 0;
  let blendBeats = 0;
  let tries = 0;
  let mods: ModId[] = [];
  let lineStart: number | null = null;
  let outGoneAt: number | null = null;
  /**
   * Each band's swap in this try: the outgoing band's last turn from up to down and the incoming band's from down to
   * up (each `from` its last moment up / down, `at` where it crossed), and the two read as a swap once both are in.
   */
  let swapRead: Record<Band, { lastUp: number | null; lastDown: number | null; down: [number, number] | null; up: [number, number] | null }> =
    freshSwaps();
  /** The outgoing band since it was last up (its first sample), and whether it has reached the bottom. */
  let washSamples = freshWashes();
  /**
   * The outgoing deck's heard level on its way down: when the fall began, from what level, and beats off its beat
   * (negative: early) where it fell through half. By any control, from anywhere: the engine judges Kat! the same way.
   */
  let fall: { t: number; from: number; beats: number | null } | null = null;
  /** The incoming deck's record: the last scratch move, the recent moves, and the last spin back. */
  let lastScratchAt = -Infinity;
  let scratchMoves: { t: number; delta: number }[] = [];
  let spunAt = -Infinity;
  /** A let-go of the incoming record waiting for its read two beats on, as the engine judges Scratcha!. */
  let letGoAt: { t: number; closed: Short | null; spun: boolean } | null = null;
  /** The last let-go that didn't make a Scratcha!. */
  let letGo: LetGo | null = null;
  let cut: { seconds: number; beats: number | null } | null = null;
  let lastView = '';
  /** Why the coach went back to the open step ("Deck B stopped."), until it's met again. */
  let backNote: string | null = null;
  /** Steps whose `act` the app already did in this try. */
  let acted = new Set<string>();
  /** The incoming deck was started at a Drop! step: when, and how far off the outgoing deck's beat (beats, signed). */
  let playAt: { t: number; off: number | null; beat: number } | null = null;
  /** When the music has breathed long enough after a praised step (setup only; never once the mix is live). */
  let breatheUntil = 0;
  /** Praise said in front of the next step, once the mix is live: no pause, no OK. */
  let praiseNote: { text: string; until: number } | null = null;
  /** The lesson's mix landed with the deck left playing still missing a band: the coach has it put back first. */
  let restoring = false;
  /** The step id the coach marks while `restoring` (the playing deck's EQ, `targets.ts`). */
  const RESTORE_STEP = 'eq-up';
  /** Basics: the snapshot when the open step came up, and how far past its cue `out` has played since. */
  let entrySnap: Snapshot | null = null;
  let pastCue = 0;
  /** Basics: `out`'s record under a press: when it was pressed, and when it last moved. */
  let press: { at: number; moved: number } | null = null;

  function load(): { lesson: number; results: Record<string, LessonResult>; skipped?: string[] } {
    try {
      const raw = storage?.getItem(STORAGE_KEY);
      const data = raw ? JSON.parse(raw) : null;
      if (data && typeof data.lesson === 'number' && data.results && typeof data.results === 'object') return data;
    } catch {
      // A broken save starts the tutorial over.
    }
    return { lesson: 0, results: {} };
  }
  function save() {
    try {
      storage?.setItem(STORAGE_KEY, JSON.stringify({ lesson: index, results, skipped: [...skippedKeys] }));
    } catch {
      // Private mode or full storage: progress just isn't kept.
    }
  }

  const lesson = (): Lesson | null => lessons[index] ?? null;
  const beatNow = (s: Snapshot) => beatSeconds(s.decks[out]) ?? beatSeconds(s.decks[other(out)]) ?? DEFAULT_BEAT;

  function ctx(s: Snapshot): Ctx {
    const incoming = other(out);
    return {
      s, out, in: incoming, o: s.decks[out], i: s.decks[incoming], beat: beatNow(s),
      line: lineOpen, got, synced, blendBeats, wash: washRead(s, lesson()?.band), washes: Object.fromEntries(BANDS.map((b) => [b, washRead(s, b)])), scratched, pushed, swaps: swaps(),
      holding: s.t - lastScratchAt <= 0.3, letGo,
      entry: entrySnap ?? s, pastCue, pressed: !!press, heldStill: press ? Math.max(0, s.t - Math.max(press.at, press.moved)) : 0,
    };
  }

  /** The bands whose two turns have both happened in this try, read as a swap. */
  function swaps(): Partial<Record<Band, SwapTurns>> {
    const read: Partial<Record<Band, SwapTurns>> = {};
    for (const band of BANDS) {
      const { down, up } = swapRead[band];
      if (down && up) read[band] = swapTurns(down[0], down[1], up[0], up[1]);
    }
    return read;
  }

  function washRead(s: Snapshot, band: Band | undefined): Wash | null {
    const samples = band ? washSamples[band] : [];
    if (samples.length < 2) return null;
    const beat = beatNow(s);
    const span = washSpan(samples, beat);
    const now = samples[samples.length - 1];
    const from = span?.from ?? (now.v < WASH_UP ? washStart(samples) : null);
    if (from === null) return null;
    const to = span?.to ?? s.t;
    const turn = samples.filter((x) => x.t >= from && x.t <= to);
    // One sample of slack, as the engine allows.
    return { beats: (to - from + 1 / 30) / beat, drop: biggestDrop(turn, beat), down: !!span };
  }

  function startLesson(again: boolean) {
    card = null;
    restoring = false;
    phase = lesson() ? 'intro' : 'done';
    if (lesson() && group && lessonGroup(lesson()!) !== group) phase = 'done';
    if (phase === 'done') {
      text = doneText();
      tone = 'done';
      onMood('celebrate');
      return;
    }
    const l = lesson()!;
    if (!again) {
      tries = 0;
      text = `${lessonTitle(l)} ${l.intro}`;
      tone = 'say';
      const part = partOf(index);
      card = { kind: 'intro', title: lessonTitle(l), term: `${GROUP_LABEL[lessonGroup(l)]} ${part.n} of ${part.of}`, text: l.intro };
    } else {
      text = `Let's go again: ${lessonTitle(l)}.`;
      tone = 'say';
    }
  }

  const basics = () => !!lesson()?.basics;
  /** The deck a lesson's scratches are read on: the incoming one, or a Basics lesson's own. */
  const scratchDeck = () => (basics() ? out : other(out));

  function beginTry(s: Snapshot) {
    restoring = false;
    // A Basics lesson runs on the deck that plays, else on one with a track, A first.
    const loaded = (id: DeckId) => !!s.decks[id].bpm;
    out = basics()
      ? (['A', 'B'] as const).find((id) => audible(s, id) && s.decks[id].playing) ?? (loaded('A') || !loaded('B') ? 'A' : 'B')
      : audible(s, 'A') ? 'A' : 'B';
    press = null;
    tries += 1;
    stepIndex = 0;
    acted = new Set();
    playAt = null;
    praiseNote = null;
    got = new Set();
    synced = false;
    scratched = 0;
    pushed = 0;
    blendBeats = 0;
    mods = [];
    best = 0;
    lineStart = null;
    outGoneAt = null;
    swapRead = freshSwaps();
    washSamples = freshWashes();
    fall = null;
    lastScratchAt = -Infinity;
    scratchMoves = [];
    spunAt = -Infinity;
    letGoAt = null;
    letGo = null;
    cut = null;
    backNote = null;
    enterStep();
  }

  function enterStep() {
    phase = 'step';
    card = null;
    metSinceEntry = true;
    holdSince = null;
    enteredAt = last?.t ?? 0;
    scratched = 0;
    pushed = 0;
    entrySnap = last;
    pastCue = 0;
    const step = lesson()!.steps[stepIndex];
    tone = 'say';
    text = last ? step.say(ctx(last)) : '';
  }


  function finishLesson(landed: boolean, skipped = false) {
    const l = lesson()!;
    const stars = starsFor(landed, best);
    const prev = results[l.key];
    if (!skipped && (!prev || stars >= prev.stars)) results[l.key] = { key: l.key, tries, landed, mods: [...mods], stars };
    if (skipped && !results[l.key]) skippedKeys.add(l.key);
    if (!skipped) skippedKeys.delete(l.key);
    index += 1;
    save();
    if (skipped) return;
    const modNames = mods.map((m) => MODS[m].name).join(' ');
    const star = '★'.repeat(stars) + '☆'.repeat(3 - stars);
    // Short of ★★★: the coach says how to get the next star (try the lesson again from the picker).
    const tip = best !== 'gold' && stars < 3 ? TRICKS[l.trick].next?.[stars - 1] ?? '' : '';
    phase = 'between';
    tone = 'result';
    const said = [stars === 3 && !l.basics ? 'Top marks.' : '', modNames ? `With ${modNames}.` : '', tip].filter(Boolean).join(' ');
    const how = l.basics ? 'done' : 'landed';
    text = `${star} ${lessonTitle(l)} ${how}.${said ? ` ${said}` : ''}`;
    card = {
      kind: 'result', trick: l.trick, ...(l.combo ? { combo: l.combo } : {}), title: star, term: `${lessonTitle(l)} ${how}`,
      text: said || (l.basics ? 'Nice.' : 'Landed.'),
    };
  }

  /** The mix ended without the lesson's trick: say why, from what was measured. */
  function missLesson(s: Snapshot) {
    const l = lesson()!;
    const title = lessonTitle(l);
    missTry('naff', `No ${title}`, `Landed, but no ${title}. ${l.miss?.(measure(s)) ?? ''}`.trim());
  }

  function missTry(nasty: BailId, term: string, message: string) {
    onMood('hmm');
    failTry({ nasty, title: BAILS[nasty].name, term, text: message });
  }

  /** Shows what to fix on a card over a fresh start of both tracks; the coach goes again once it's dismissed. */
  function failTry(f: Omit<TutorCard, 'kind'>) {
    phase = 'failed';
    card = { kind: 'fail', ...f };
    text = `${f.title} ${f.text}`;
    tone = 'fix';
    onRetry(out);
  }

  function measure(s: Snapshot): Measure {
    const beat = beatNow(s);
    const band = lesson()?.band;
    return {
      rideBeats: lineStart !== null && outGoneAt !== null ? (outGoneAt - lineStart) / beat : null,
      swap: band !== undefined ? (swaps()[band] ?? null) : null,
      cutSeconds: cut?.seconds ?? null,
      cutBeats: cut?.beats ?? null,
      beatSeconds: beat,
      got,
      inId: other(out),
      letGo,
    };
  }

  const running = () => phase === 'step' || phase === 'breathe';

  /** Feed the engine's events here, after the engine has seen the snapshot. */
  function trick(e: TrickEvent) {
    const s = last;
    switch (e.type) {
      case 'open':
        lineOpen = true;
        soloLine = e.solo === true;
        if (running() && s && !soloLine) lineStart = s.t;
        break;
      case 'trick': {
        if (!running()) break;
        const l = lesson()!;
        for (const entry of e.entries) {
          got.add(entry.key);
          if (entry.key === l.key) {
            mods = [...new Set([...mods, ...entry.mods])];
            best = entry.stars ? (best === 'gold' ? best : Math.max(best, entry.stars) as Stars) : 'gold';
            if (!e.upgrade) onMood('cheer');
          }
        }
        break;
      }
      case 'land': {
        lineOpen = false;
        const solo = soloLine;
        soloLine = false;
        // A Basics lesson has no trick: a mix that lands or bails along the way doesn't end it.
        if (!running() || !s || basics()) break;
        // A Marsta! that landed on its own (matching in the headphones) isn't the lesson's mix ending: it ends
        // the Marsta! lessons, and any other lesson just carries on (it used to fail them as a miss).
        if (solo) {
          if (got.has(lesson()!.key)) finishLesson(true);
          break;
        }
        got.add('landed');
        if (!got.has(lesson()!.key)) missLesson(s);
        // Landed, but the deck left playing is still missing a band (a Low killed to bring it in): put it back
        // before the result, so no lesson leaves a track playing with no bass.
        else if (bandsDown(s.decks[other(out)]).length) restoring = true;
        else finishLesson(true);
        break;
      }
      case 'bail':
        lineOpen = false;
        if (!running() || !s || basics()) break;
        // Kicks apart after a let-go that missed: the let-go is what to fix, not the drift it left.
        if (e.id === 'minging' && letGo && !got.has('scratcha') && lesson()!.steps[stepIndex]?.id === 'do-scratcha') {
          failTry({ nasty: e.id, title: BAILS[e.id].name, term: 'Let go off the beat', text: letGoWords(letGo, other(out)) });
        } else failTry({ nasty: e.id, title: BAILS[e.id].name, term: BAILS[e.id].term, text: e.detail ?? BAILS[e.id].tip });
        break;
      case 'cancel':
        lineOpen = false;
        if (!running() || !s || basics()) break;
        // The old track left with no trick at all: that's a miss of this lesson's trick, not a pull-out.
        if (e.empty) missLesson(s);
        else missTry('naff', 'Pulled out', 'The new track went quiet again before the old one left.');
        break;
    }
    emit();
  }

  /** Feed control events (Sync, play, load) here too. */
  function note(e: ControlEvent) {
    if (e.type === 'play' && running() && last && e.deck === other(out) && lesson()!.steps[stepIndex]?.id === 'do-drop') {
      const o = last.decks[out];
      const beat = beatSeconds(o) ?? beatNow(last);
      const b = beatAt(o);
      const at = b === null ? null : b + (o.playing ? Math.max(0, e.t - last.t) / beat : 0);
      playAt = { t: e.t, off: at === null ? null : at - Math.round(at), beat };
      return;
    }
    if (e.type === 'push' && running() && e.deck === scratchDeck()) {
      pushed += Math.abs(e.delta);
      return;
    }
    if (e.type === 'scratch' && running() && e.deck === scratchDeck()) {
      scratched += Math.abs(e.delta);
      // A press holds the record still (a scratch of 0); the hold lasts until the let-go.
      if (basics()) {
        press ??= { at: e.t, moved: -Infinity };
        if (Math.abs(e.delta) > 1e-4) press.moved = e.t;
      }
      lastScratchAt = e.t;
      const beat = last ? beatNow(last) : 0.5;
      scratchMoves = [...scratchMoves, { t: e.t, delta: e.delta }].filter((x) => e.t - x.t <= Math.max(beat, 0.25));
      if (scratchMoves.reduce((sum, x) => sum + Math.min(0, x.delta), 0) <= -SPIN_BACK_SECONDS) spunAt = e.t;
      return;
    }
    if (e.type === 'scratch-end' && running() && e.deck === scratchDeck()) press = null;
    if (e.type === 'scratch-end' && running() && last && e.deck === other(out) && e.t - lastScratchAt < 2) {
      letGoAt = { t: e.t, closed: shortOf(last, e.deck, AUDIBLE_GAIN), spun: e.t - spunAt <= 1 };
      return;
    }
    // A nudge lines the kicks up for you, so in a by-ear lesson it counts as a Sync, from the align step on.
    if (e.type === 'nudge' && running() && lesson()?.noSync) {
      const l = lesson()!;
      const at = l.steps.findIndex((st) => st.id === 'align-hand');
      if (at >= 0 && stepIndex >= at) missTry('minging', 'Nudged', 'No nudge in this one: it counts as synced. Hold the record back, or push it on, till the kicks lock.');
      return emit();
    }
    if (e.type !== 'sync' || !running()) return;
    synced = true;
    if (lesson()?.noSync) missTry('minging', 'Sync pressed', 'No Sync in this one: your ears do the matching.');
    emit();
  }

  function sample(s: Snapshot) {
    const prev = last;
    last = s;
    if (phase === 'off' || phase === 'done') return emit();

    if (running()) track(s, prev);
    // Started at the Drop! step but the engine saw no Drop!: say how far off the beat the press was.
    if (running() && playAt && s.t - playAt.t > 0.6) {
      const p = playAt;
      playAt = null;
      if (!got.has('drop')) {
        missTry('minging', 'No Drop!', dropMiss(p.off, p.beat));
        return emit();
      }
    }

    // The intro, the praise and the result wait on their card's OK.
    if (phase === 'intro' && !card && !gateText(s, lineOpen, basics())) beginTry(s);
    if (running() && basics()) pastCue = Math.max(pastCue, s.decks[out].position - s.decks[out].cue);
    if (running() && rewind(s)) return emit();
    if (phase === 'breathe' && s.t >= breatheUntil) advance(s);
    if (phase === 'step') check(s);
    emit();
  }

  /**
   * Before the mix starts, the setup has to stay done: if the DJ stops the playing deck, the coach waits for it,
   * and if they undo a step they already met (stop a track, move a control back), the coach goes back to that
   * step. Steps met from there on pass at once again. True while the coach is holding on the outgoing deck.
   */
  function rewind(s: Snapshot): boolean {
    // A Basics lesson stops and starts the deck on purpose, and has no mix to set up.
    if (lineOpen || basics()) return false;
    const l = lesson()!;
    const reached = l.steps.slice(0, stepIndex + 1);
    if (reached.some((st) => st.frees === 'all')) return false;
    const c = ctx(s);
    if (!c.o.playing) {
      phase = 'step';
      card = null;
      metSinceEntry = true;
      holdSince = null;
      text = `Deck ${out} stopped. Press play on deck ${out} to carry on.`;
      tone = 'fix';
      return true;
    }
    const freed = new Set(reached.flatMap((st) => (Array.isArray(st.frees) ? st.frees : [])));
    // The open step's own condition is checked as usual; once it's met and the music breathes, it must hold too.
    const upTo = phase === 'breathe' ? stepIndex : stepIndex - 1;
    for (let k = 0; k <= upTo; k++) {
      const st = l.steps[k];
      if (freed.has(st.id) || (st.keep ?? st.done)(c)) continue;
      stepIndex = k;
      enterStep();
      backNote = st.undone?.(c) ?? 'That came undone.';
      break;
    }
    return false;
  }

  /** What the coach measures during a try: blend beats, the ride, the band swap. */
  function track(s: Snapshot, prev: Snapshot | null) {
    const c = ctx(s);
    const g = phaseGap(c.o, c.i);
    if (prev && audible(s, out) && audible(s, c.in) && matched(c.o, c.i) && g !== null && g <= 1 / 16) {
      blendBeats += (s.t - prev.t) / c.beat;
    }
    if (lineOpen && lineStart !== null && outGoneAt === null && !audible(s, out)) outGoneAt = s.t;
    // The outgoing deck's last fall to silent, for Kat!'s notes: how long it took and where it fell through half.
    if (prev) {
      const was = faderGain(prev, out);
      const now = faderGain(s, out);
      if (now >= was - 1e-6) fall = null;
      else {
        fall ??= { t: prev.t, from: was, beats: null };
        if (fall.beats === null && now <= fall.from / 2) {
          const b = beatAt(c.o);
          if (b !== null) fall.beats = b - Math.round(b);
        }
        if (now < AUDIBLE_GAIN && was >= AUDIBLE_GAIN) cut = { seconds: s.t - fall.t, beats: fall.beats };
      }
    }
    // A let-go of the incoming record, read two beats on like the engine: if no Scratcha! came, why.
    if (letGoAt && s.t - letGoAt.t >= 2 * c.beat) {
      const g = letGoAt;
      letGoAt = null;
      if (!got.has('scratcha')) {
        letGo = { closed: g.closed, spun: g.spun, off: matched(c.o, c.i) ? signedPhase(c.o, c.i) : null, beat: c.beat };
      }
    }
    if (s.t - lastScratchAt <= 0.3) letGo = null;
    // Every band's swap, like the engine reads it: the latest turn of each knob, from its last moment at rest.
    for (const b of BANDS) {
      const r = swapRead[b];
      const ov = c.o.eq[b];
      const iv = c.i.eq[b];
      if (prev && prev.decks[out].eq[b] > -0.7 && ov <= -0.7) r.down = [r.lastUp ?? s.t, s.t];
      if (prev && prev.decks[c.in].eq[b] < -0.1 && iv >= -0.1) r.up = [r.lastDown ?? s.t, s.t];
      if (ov >= -0.1) r.lastUp = s.t;
      if (iv <= -0.7) r.lastDown = s.t;
    }
    // Each outgoing band's last stretch, for the wash out's read: measured over the whole turn, like the engine.
    for (const b of BANDS) {
      const w = washSamples[b];
      w.push({ t: s.t, v: c.o.eq[b] });
      while (w.length && s.t - w[0].t > WASH_KEEP_SECONDS) w.shift();
    }
  }

  function advance(s: Snapshot) {
    const l = lesson()!;
    backNote = null;
    stepIndex = Math.min(stepIndex + 1, l.steps.length - 1);
    enterStep();
    text = l.steps[stepIndex].say(ctx(s));
  }

  /** Checks the open step; steps already met when they come up pass at once, so setup flows. */
  function check(s: Snapshot) {
    const l = lesson()!;
    if (restoring) {
      const down = bandsDown(s.decks[other(out)]);
      if (!down.length) {
        restoring = false;
        onMood('cheer');
        finishLesson(true);
        return;
      }
      text = eqUpWords(other(out), down);
      tone = 'say';
      return;
    }
    for (let guard = 0; guard < l.steps.length && phase === 'step'; guard++) {
      const step: Step = l.steps[stepIndex];
      const c = ctx(s);
      // A step that only shows something: a moment to look, then on.
      if (step.wait !== undefined) {
        text = step.say(c);
        tone = 'say';
        if (s.t - enteredAt < step.wait * c.beat) return;
        advance(s);
        continue;
      }
      const praised = praiseNote && s.t < praiseNote.until ? praiseNote.text : null;
      text = backNote ? `${backNote} ${step.say(c)}` : praised ? `${praised} ${step.say(c)}` : step.say(c);
      tone = backNote ? 'fix' : praised ? 'praise' : 'say';
      if (!step.done(c)) {
        if (step.act && !acted.has(step.id)) {
          acted.add(step.id);
          onAct(step.act, c.in);
        }
        metSinceEntry = false;
        holdSince = null;
        return;
      }
      holdSince ??= s.t;
      // A step met from the moment it came up needs no hold: setup the DJ already did passes at once.
      if (step.holdBeats && !metSinceEntry && s.t - holdSince < step.holdBeats * c.beat) return;
      // The last step ends with the engine's land; a Basics lesson, with the step itself, every star.
      if (stepIndex >= l.steps.length - 1) {
        if (l.basics) {
          best = 'gold';
          onMood('celebrate');
          finishLesson(true);
        }
        return;
      }
      // The DJ just did what the step asked (it wasn't already done when it came up): the coach is pleased.
      if (!metSinceEntry) onMood('cheer');
      if (!metSinceEntry && step.breathe) {
        const praise = step.praise ?? 'Nice.';
        // Once both decks are live the next step may be a fix the mix needs now (a Low down after a drop):
        // say the praise in front of it and carry straight on.
        if (lineOpen) {
          praiseNote = { text: praise, until: s.t + 3 };
          advance(s);
          continue;
        }
        // Setup: let the music breathe a moment, then the next step on its own. Nothing waits for an OK.
        phase = 'breathe';
        breatheUntil = s.t + step.breathe * 4 * c.beat;
        text = praise;
        tone = 'praise';
        return;
      }
      advance(s);
    }
  }

  /** Where lesson `i` sits in its group: "2 of 4". */
  function partOf(i: number) {
    const g = lessonGroup(lessons[i]);
    const inGroup = lessons.map((l, k) => [l, k] as const).filter(([l]) => lessonGroup(l) === g);
    return { n: inGroup.findIndex(([, k]) => k === i) + 1, of: inGroup.length };
  }

  function doneText() {
    const set = group ? lessons.filter((l) => lessonGroup(l) === group) : lessons;
    const total = set.reduce((n, l) => n + (results[l.key]?.stars ?? 0), 0);
    if (group) return `That's the ${GROUP_LABEL[group]} lesson. ${total} of ${set.length * 3} stars. Pick another from Teach me.`;
    return `That's every trick. ${total} of ${set.length * 3} stars. The decks are all yours.`;
  }

  function view(): TutorView {
    const l = lesson();
    const s = last;
    let hint: string | null = null;
    let countdown: number | null = null;
    let pulse: number | null = null;
    let plan: PlanItem[] = [];
    if ((phase === 'step' || phase === 'breathe' || phase === 'intro') && s && l) {
      const c = ctx(s);
      plan = l.steps
        .map((st, k) => [st, k] as const)
        .filter(([st]) => st.wait === undefined)
        .map(([st, k]) => ({
          text: st.say(c),
          state: phase === 'intro' || k > stepIndex ? 'next' : k < stepIndex || phase === 'breathe' ? 'done' : 'now',
        }));
    }
    if (phase === 'intro' && s) hint = gateText(s, lineOpen, !!l?.basics);
    if (phase === 'intro' && !s) hint = gateText(null, false);
    if (phase === 'step' && s && l) {
      const step = l.steps[stepIndex];
      const c = ctx(s);
      hint = restoring ? null : step.hint?.(c) ?? null;
      if (!restoring && step.countdown && c.o.playing) {
        countdown = beatsToPhrase(c.o);
        const b = beatAt(c.o);
        // Lit from just before each beat, so the square and the beat land together.
        if (b !== null) pulse = ((Math.floor(b + 0.05) % 4) + 4) % 4;
      }
    }
    // While a result waits for OK the next lesson is already up, but the bubble is still about the one just landed.
    const at = phase === 'between' && index > 0 ? index - 1 : index;
    const shown = lessons[at] ?? null;
    return {
      on: phase !== 'off',
      lesson: at,
      total: lessons.length,
      title: shown && phase !== 'done' ? lessonTitle(shown) : 'All done',
      trick: shown && phase !== 'done' ? shown.trick : null,
      combo: shown && phase !== 'done' ? shown.combo ?? null : null,
      group: group ?? (shown ? lessonGroup(shown) : null),
      text,
      hint,
      tone,
      countdown,
      pulse,
      stepId: phase === 'step' && l ? (restoring ? RESTORE_STEP : l.steps[stepIndex].id) : null,
      out: phase === 'step' && l ? out : null,
      step: phase === 'intro' ? 0 : stepIndex + 1,
      steps: l ? l.steps.length : 0,
      stars: lessons.map((x) => results[x.key]?.stars ?? null),
      skipped: lessons.map((x) => skippedKeys.has(x.key)),
      card: phase === 'off' ? null : card,
      plan,
    };
  }

  function emit() {
    const v = view();
    const key = JSON.stringify(v);
    if (key === lastView) return;
    lastView = key;
    onChange(v);
  }

  return {
    sample,
    trick,
    note,
    view,
    isOn: () => phase !== 'off',
    /** The lesson running keeps both basses up on purpose (`Lesson.mudOk`): the engine should call no Rank!. */
    mudOk: () => phase !== 'off' && !!lesson()?.mudOk,
    /** The lesson running lets Marsta! land on its own (`Lesson.soloMarsta`). */
    soloMarsta: () => phase !== 'off' && !!lesson()?.soloMarsta,
    /** Starts (or resumes) the tutorial at the saved lesson; after the last one, starts over. */
    start() {
      if (index >= lessons.length) index = 0;
      group = null;
      startLesson(false);
      emit();
    },
    /**
     * Starts one group's lesson (the picker): at lesson `at` if given, else its first lesson short of ★★★ (its
     * first if all have them). It runs through the group's lessons in order, then stops.
     */
    startGroup(g: Group, at?: number) {
      const inGroup = lessons.map((l, k) => [l, k] as const).filter(([l]) => lessonGroup(l) === g).map(([, k]) => k);
      if (!inGroup.length) return;
      group = g;
      // Carry on: the first lesson not done yet, then the first short of ★★★, else the top.
      const starsOf = (k: number) => results[lessons[k].key]?.stars ?? 0;
      index = at !== undefined && inGroup.includes(at)
        ? at
        : inGroup.find((k) => !starsOf(k)) ?? inGroup.find((k) => starsOf(k) < 3) ?? inGroup[0];
      save();
      startLesson(false);
      emit();
    },
    /** Best stars per lesson, and the lessons in order, for the picker while the tutorial is off. */
    progress: () => lessons.map((l) => ({ key: l.key, title: lessonTitle(l), group: lessonGroup(l), trick: l.trick, combo: l.combo ?? null, band: l.band ?? null, stars: results[l.key]?.stars ?? null })),
    stop() {
      phase = 'off';
      emit();
    },
    /** OK on the coach's card: after a fail it goes again, after the result the next lesson, else on. */
    dismiss() {
      if (!card || phase === 'off') return;
      card = null;
      if (phase === 'failed') startLesson(true);
      else if (phase === 'between') {
        startLesson(false);
        if (lesson()) onNextLesson();
      }
      emit();
    },
    /** Skips the current lesson, unscored. */
    skip() {
      if (phase === 'off' || phase === 'done' || !lesson()) return;
      if (last) finishLesson(false, true);
      else {
        if (!results[lesson()!.key]) skippedKeys.add(lesson()!.key);
        index += 1;
        save();
      }
      startLesson(false);
      if (lesson()) onNextLesson();
      emit();
    },
    /** Starts the current lesson again from its intro, as new (the app puts the decks back at the top). */
    reset() {
      if (phase === 'off') return;
      startLesson(false);
      emit();
    },
    /** Jumps to a lesson (a skipped one, or one to try again) from its intro, as new; the app resets the decks. */
    goTo(lessonIndex: number) {
      if (phase === 'off' || lessonIndex < 0 || lessonIndex >= lessons.length) return;
      index = lessonIndex;
      if (group) group = lessonGroup(lessons[index]);
      save();
      startLesson(false);
      emit();
    },
    /** Starts the group (or the tutorial) over from its first lesson, keeping the best stars. */
    restart() {
      index = group ? lessons.findIndex((l) => lessonGroup(l) === group) : 0;
      save();
      startLesson(false);
      emit();
    },
  };
}

export type Tutor = ReturnType<typeof createTutor>;
