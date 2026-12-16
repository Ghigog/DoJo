// Auto mix: the coach puts on his shades and mixes by himself, moving the real controls (faders, EQ, crossfader,
// Play, tempo, nudge) so the decks show every move. It reads the same snapshots as the trick engine; what it
// touches comes in as `hands`, so this module stays free of the DOM.
import type { KeyControl } from '../../app/glide';
import { MAX_TEMPO_PERCENT } from '../../audio/deck/tempo';
import { beatAt, other, playingBpm, type ControlEvent, type DeckId, type Snapshot } from '../tricks/signals';
import {
  nudgeFor, pickNext, planTransition, scriptEnd, tempoTo, UP,
  type Part, type Script, type Side, type Style, type Target, type TrackChoice,
} from './plan';

/** What the coach's hands reach: the app wires these to the decks, the mixer panel and the crates. */
export interface AutoMixHands {
  /** Every track the crates know, with its BPM once read. */
  tracks(): TrackChoice[];
  /** Loads a track (by its `TrackChoice.id`) into a deck. */
  load(deck: DeckId, id: string): void;
  /** The control the keys glide: a channel's fader or EQ band, or the crossfader (deck ignored). */
  control(part: Part, deck: DeckId): KeyControl;
  /** Presses the deck's Play / Pause. */
  togglePlay(deck: DeckId): void;
  /** Puts a paused deck's playhead (and cue) at `seconds`. */
  cueAt(deck: DeckId, seconds: number): void;
  /** Moves the tempo slider. */
  setTempo(deck: DeckId, percent: number): void;
  /** Holds a nudge (-1 slower, 1 faster), 0 lets go. */
  nudge(deck: DeckId, direction: -1 | 0 | 1): void;
  /** Runs `fn` in `ms` (a timer): plays and snaps land on the beat, not on the next sample. */
  later(ms: number, fn: () => void): void;
}

export type AutoMixPhase = 'off' | 'begin' | 'first' | 'next' | 'loading' | 'ready' | 'mixing';

export interface AutoMixView {
  on: boolean;
  phase: AutoMixPhase;
  /** One short line for the coach's bubble. */
  line: string;
}

export interface AutoMixOptions {
  hands: AutoMixHands;
  onChange: (view: AutoMixView) => void;
  random?: () => number;
}

/** Seconds a glide of the prep takes (tempo, fader, EQ, crossfader before the new track starts). */
export const PREP_SECONDS = 1.2;
/** A track that hasn't loaded with a BPM in this long is skipped. */
export const LOAD_TIMEOUT = 45;
/** Under this long to a play or a snap, it is timed to the millisecond rather than left to the next sample. */
const TIMED_SECONDS = 0.07;
/** Beats after the new track starts before its beat is lined up by nudges (its clock settles first). */
const SETTLE_BEATS = 1;

interface Glide {
  control: KeyControl;
  from: number;
  to: number;
  start: number;
  seconds: number;
}

export function createAutoMix({ hands, onChange, random = Math.random }: AutoMixOptions) {
  let phase: AutoMixPhase = 'off';
  let line = '';
  /** The deck playing out, and the one the next track goes on. */
  let out: DeckId = 'A';
  let snap: Snapshot | null = null;
  const played = new Set<string>();
  let current: string | null = null;
  let next: TrackChoice | null = null;
  let loadAsked = 0;
  let loadSeen = false;
  let sawReset = false;
  let durationBefore = 0;
  let script: Script | null = null;
  let lastStyle: Style | null = null;
  /** The transition's first beat, on the old track. */
  let startOnOut = 0;
  /** Clock time of the transition's first beat, once the new track is set going. */
  let t0 = 0;
  let beatSecs = 0.5;
  let stepIndex = 0;
  let timed = 0;
  let playAsked = false;
  let nudging: -1 | 0 | 1 = 0;
  let glides: Glide[] = [];
  /** Timers from this run: a stop cancels them by moving the run on. */
  let run = 0;
  let retryAt = 0;

  const inn = () => other(out);
  const deckOf = (side: Side) => (side === 'out' ? out : inn());

  function say(text: string) {
    if (text === line) return;
    line = text;
    emit();
  }

  function emit() {
    onChange({ on: phase !== 'off', phase, line });
  }

  function setPhase(p: AutoMixPhase) {
    phase = p;
    emit();
  }

  function crossfaderValue(to: Target): number {
    if (to === 'centre') return 0;
    if (to === 'out-end') return out === 'A' ? -1 : 1;
    if (to === 'in-end') return inn() === 'A' ? -1 : 1;
    return to;
  }

  /** Glides a control to `to` over `seconds` (0: one jump, with the control's blip). */
  function glide(control: KeyControl, to: number, seconds: number, now: number) {
    glides = glides.filter((g) => g.control !== control);
    const from = control.getValue();
    if (Math.abs(from - to) < 0.005) return;
    if (seconds <= 0) {
      control.jump(to);
      return;
    }
    control.setHeld(true);
    glides.push({ control, from, to, start: now, seconds });
  }

  function moveGlides(now: number) {
    glides = glides.filter((g) => {
      const k = Math.min(1, Math.max(0, (now - g.start) / g.seconds));
      g.control.setValue(g.from + (g.to - g.from) * k);
      if (k < 1) return true;
      g.control.setHeld(false);
      return false;
    });
  }

  function stopGlides() {
    for (const g of glides) g.control.setHeld(false);
    glides = [];
  }

  function letGo() {
    if (nudging !== 0) hands.nudge(inn(), 0);
    nudging = 0;
  }

  /** The tempo slider to `target`, a few steps a second, so it's seen to move. */
  function glideTempo(deck: DeckId, from: number, target: number) {
    const steps = 8;
    const mine = run;
    for (let i = 1; i <= steps; i++) {
      hands.later((PREP_SECONDS * 1000 * i) / steps, () => {
        if (mine === run) hands.setTempo(deck, from + ((target - from) * i) / steps);
      });
    }
  }

  function start() {
    if (phase !== 'off') return;
    run++;
    played.clear();
    lastStyle = null;
    setPhase('begin');
    say('Picking a track…');
  }

  function stop() {
    if (phase === 'off') return;
    run++;
    letGo();
    stopGlides();
    phase = 'off';
    line = '';
    emit();
  }

  /** The first track: one already playing, else one loaded, else a fresh pick on deck A. */
  function begin(s: Snapshot, now: number) {
    const playing = (['A', 'B'] as const).filter((d) => s.decks[d].playing && s.decks[d].bpm);
    if (playing.length) {
      // The one heard most goes on playing; the other deck takes the next track.
      out = playing.length === 2 && s.decks.B.volume > s.decks.A.volume ? 'B' : playing[0];
      if (s.decks[out].volume < 0.2) glide(hands.control('fader', out), UP, PREP_SECONDS, now);
      setPhase('next');
      return;
    }
    const loaded = (['A', 'B'] as const).find((d) => s.decks[d].bpm && (s.decks[d].duration ?? 0) > 0);
    if (loaded) {
      out = loaded;
      goLive(s, now);
      return;
    }
    out = 'A';
    const first = pickNext(hands.tracks(), { bpm: null, key: null }, played, null, random);
    if (!first) {
      say('Load a track to start');
      return;
    }
    setPhase('first');
    askLoad(out, first, s);
  }

  /** The out deck on air: fader up, EQ flat, crossfader in the middle, from its first beat if it's near the end. */
  function goLive(s: Snapshot, now: number) {
    const d = s.decks[out];
    for (const band of ['high', 'mid', 'low'] as const) glide(hands.control(band, out), 0, PREP_SECONDS, now);
    glide(hands.control('fader', out), UP, PREP_SECONDS, now);
    glide(hands.control('crossfader', out), 0, PREP_SECONDS, now);
    if (!d.playing && (!d.duration || d.position > d.duration - 40)) hands.cueAt(out, d.beatOffset);
    if (!d.playing) hands.togglePlay(out);
    setPhase('next');
  }

  function askLoad(deck: DeckId, track: TrackChoice, s: Snapshot) {
    next = track;
    loadAsked = s.t;
    loadSeen = false;
    sawReset = false;
    durationBefore = s.decks[deck].duration ?? 0;
    say(`Loading ${track.title}…`);
    hands.load(deck, track.id);
  }

  /** The asked track is in the deck, with its BPM read. */
  function loadedInto(deck: DeckId, s: Snapshot): boolean | 'failed' {
    const d = s.decks[deck];
    if (loadSeen && d.bpm === null) sawReset = true;
    if (loadSeen && d.bpm && (d.duration ?? 0) > 0 && (sawReset || d.duration !== durationBefore)) return true;
    return s.t - loadAsked > LOAD_TIMEOUT ? 'failed' : false;
  }

  function pickAndLoad(s: Snapshot) {
    const d = s.decks[out];
    const track = pickNext(hands.tracks(), { bpm: playingBpm(d), key: d.key }, played, current, random);
    if (!track) {
      say('No other track in reach to mix into');
      retryAt = s.t + 3;
      return;
    }
    setPhase('loading');
    askLoad(inn(), track, s);
  }

  /** The new track waits at its first beat, matched in tempo, with the prep's fader, Low and crossfader. */
  function prepare(s: Snapshot, now: number) {
    const o = s.decks[out];
    const i = s.decks[inn()];
    if (i.playing) hands.togglePlay(inn());
    const target = o.bpm && i.bpm ? tempoTo(i.bpm, playingBpm(o) ?? o.bpm) : 0;
    glideTempo(inn(), i.tempo - (i.nudge ?? 0), Math.max(-MAX_TEMPO_PERCENT, Math.min(MAX_TEMPO_PERCENT, target)));
    hands.cueAt(inn(), i.beatOffset);
    const outBeat = beatAt(o) ?? 0;
    const total = o.bpm && o.duration ? ((o.duration - o.beatOffset) * o.bpm) / 60 : outBeat + 64;
    const plan = planTransition(outBeat, total, lastStyle, random);
    script = plan.script;
    lastStyle = plan.script.style;
    startOnOut = plan.beat;
    for (const band of ['high', 'mid'] as const) glide(hands.control(band, inn()), 0, PREP_SECONDS, now);
    glide(hands.control('low', inn()), script.prep.low, PREP_SECONDS, now);
    glide(hands.control('crossfader', out), crossfaderValue(script.prep.crossfader), PREP_SECONDS, now);
    // The new deck's fader goes up only once the crossfader has hidden it (a cut or a ride).
    const fader = hands.control('fader', inn());
    if (script.prep.fader > 0) {
      const mine = run;
      hands.later(PREP_SECONDS * 1000, () => {
        if (mine === run && snap) glide(fader, script!.prep.fader, PREP_SECONDS / 2, snap.t);
      });
    } else glide(fader, 0, PREP_SECONDS / 2, now);
    playAsked = false;
    setPhase('ready');
  }

  /** Waits for the transition's first beat; the new track starts on it. */
  function waitForStart(s: Snapshot) {
    const o = s.decks[out];
    const beat = beatAt(o);
    const secs = o.bpm ? 60 / (playingBpm(o) ?? o.bpm) : 0.5;
    if (!o.playing || beat === null) {
      // The old track stopped or ran out before its time: the new one comes straight in.
      startNow(s);
      return;
    }
    const left = (startOnOut - beat) * secs;
    const bars = Math.max(1, Math.ceil((startOnOut - beat) / 4));
    say(`${next?.title ?? 'Next track'} in ${bars} bar${bars === 1 ? '' : 's'}`);
    if (left > TIMED_SECONDS || playAsked) return;
    playAsked = true;
    beatSecs = secs;
    const ms = Math.max(0, left * 1000);
    t0 = s.t + ms / 1000;
    const mine = run;
    const deck = inn();
    hands.later(ms, () => {
      if (mine === run) hands.togglePlay(deck);
    });
    beginMix();
  }

  function startNow(s: Snapshot) {
    const i = s.decks[inn()];
    beatSecs = i.bpm ? 60 / (playingBpm(i) ?? i.bpm) : 0.5;
    t0 = s.t;
    hands.togglePlay(inn());
    // Nothing else to blend with: straight in.
    for (const part of ['fader', 'low'] as const) glide(hands.control(part, inn()), part === 'fader' ? UP : 0, 0.3, s.t);
    glide(hands.control('crossfader', inn()), 0, 0.3, s.t);
    script = { ...script!, steps: script!.steps.filter((x) => 'stop' in x) };
    beginMix();
  }

  function beginMix() {
    stepIndex = 0;
    timed = 0;
    if (next) {
      played.add(next.id);
      current = next.id;
    }
    say(`${script!.words} into ${next?.title ?? 'the next track'}`);
    setPhase('mixing');
  }

  function runStep(step: Script['steps'][number], at: number) {
    if ('stop' in step) {
      letGo();
      if (snap?.decks[out].playing) hands.togglePlay(out);
      return;
    }
    const deck = deckOf(step.side);
    const control = hands.control(step.part, deck);
    const to = step.part === 'crossfader' ? crossfaderValue(step.to) : (step.to as number);
    glide(control, to, step.beats * beatSecs, at);
  }

  function mix(s: Snapshot) {
    const steps = script!.steps;
    const beatNow = (s.t - t0) / beatSecs;
    while (stepIndex < steps.length) {
      const step = steps[stepIndex];
      const at = t0 + step.at * beatSecs;
      const instant = 'stop' in step || step.beats === 0;
      if (instant && at - s.t > TIMED_SECONDS) break;
      if (!instant && at > s.t) break;
      stepIndex++;
      if (instant && at > s.t) {
        const mine = run;
        timed++;
        hands.later((at - s.t) * 1000, () => {
          timed--;
          if (mine === run) runStep(step, at);
        });
      } else runStep(step, Math.max(at, s.t - 0.001));
    }
    lineUp(s, beatNow);
    const done = stepIndex >= steps.length && timed === 0 && !glides.length && beatNow >= scriptEnd(script!);
    if (done) {
      letGo();
      out = inn();
      script = null;
      setPhase('next');
    }
  }

  /** While both play, held nudges keep the new track's kicks on the old one's (the slider can't match exactly). */
  function lineUp(s: Snapshot, beatNow: number) {
    const o = s.decks[out];
    const i = s.decks[inn()];
    const a = beatAt(o);
    const b = beatAt(i);
    if (!o.playing || !i.playing || a === null || b === null || beatNow < SETTLE_BEATS) {
      letGo();
      return;
    }
    const d = b - a;
    const gap = d - Math.round(d);
    const secs = 60 / (playingBpm(i) ?? i.bpm ?? 120);
    const want = nudgeFor(gap * secs * 1000, nudging);
    if (want !== nudging) {
      hands.nudge(inn(), want);
      nudging = want;
    }
  }

  function sample(s: Snapshot) {
    snap = s;
    if (phase === 'off') return;
    moveGlides(s.t);
    switch (phase) {
      case 'begin':
        begin(s, s.t);
        break;
      case 'first': {
        const got = loadedInto(out, s);
        if (got === 'failed') setPhase('begin');
        else if (got) {
          if (next) {
            played.add(next.id);
            current = next.id;
          }
          goLive(s, s.t);
        }
        break;
      }
      case 'next':
        if (s.t >= retryAt) pickAndLoad(s);
        break;
      case 'loading': {
        const got = loadedInto(inn(), s);
        if (got === 'failed') {
          if (next) played.add(next.id);
          setPhase('next');
        } else if (got) prepare(s, s.t);
        break;
      }
      case 'ready':
        waitForStart(s);
        break;
      case 'mixing':
        mix(s);
        break;
    }
  }

  /** The decks' own events: a load the coach asked for has begun. */
  function note(e: ControlEvent) {
    if (phase === 'off' || e.type !== 'load') return;
    const deck = phase === 'first' ? out : inn();
    if (e.deck === deck && (phase === 'first' || phase === 'loading')) loadSeen = true;
  }

  return {
    start,
    stop,
    toggle: () => (phase === 'off' ? start() : stop()),
    isOn: () => phase !== 'off',
    sample,
    note,
    view: (): AutoMixView => ({ on: phase !== 'off', phase, line }),
  };
}

export type AutoMix = ReturnType<typeof createAutoMix>;
