import {
  initialCueState,
  jumpToCue,
  pressPause,
  pressPlay,
  setCue,
  type CueResult,
  type CueState,
} from './cue';
import { createScratchVoice, type ScratchVoice, type ScratchVoiceFactory } from './scratch';
import {
  BUFFER_SIZE,
  createSoundtouchShifter,
  type Shifter,
  type ShifterFactory,
} from './shifter';
import { tempoRatio } from './tempo';

export type { Shifter, ShifterFactory } from './shifter';

export type DeckState = 'empty' | 'loading' | 'ready' | 'playing' | 'error';

export interface DeckPlayer {
  load(file: File): Promise<void>;
  play(): void;
  pause(): void;
  /** Mark the playhead (or `at`, seconds of track) as the cue point; never plays or pauses. */
  setCue(at?: number): void;
  /** Move back to the cue point (0:00 if unset); never plays or pauses. */
  jumpToCue(): void;
  seek(seconds: number): void;
  setTempo(percent: number): void;
  /** Temporary tempo bend in percent on top of the slider; 0 restores it. */
  setNudge(percent: number): void;
  /** Move the record by deltaSeconds of track (negative = backwards) and sound it. */
  scratch(deltaSeconds: number): void;
  /**
   * Let go of the record; playback resumes from where it was scratched to. `agoSeconds`: the
   * hand left a record held still that long ago, so it plays on from where it would be by now.
   */
  endScratch(agoSeconds?: number): void;
  /**
   * Push a playing record on by `deltaSeconds` of track (negative holds it back) without stopping it: the motor
   * keeps turning and the record speeds up or slows down for a moment, like a finger on the label or the platter's
   * edge (Nico: two-finger scroll on a trackpad). Does nothing on a paused deck or with a hand on the record.
   */
  push(deltaSeconds: number): void;
  /** The pushes stopped: the time-stretcher takes over again from where the record is. */
  endPush(): void;
  getPosition(): number;
  getDuration(): number;
  getCuePoint(): number;
  getBuffer(): AudioBuffer | null;
  readonly state: DeckState;
  /** Returns an unsubscribe function. */
  onChange(listener: () => void): () => void;
}

/** Average frames soundtouchjs reads ahead of its output (it tops its input up to 16384). */
const INPUT_LEAD_FRAMES = 12000;
/** How fast the smooth clock eases toward soundtouch's lumpy position. */
const PULL_SECONDS = 4;
/** A gap this big is a jump (end of track, a missed seek), not lumpiness: follow at once. */
const SNAP_SECONDS = 1;

/** Wheel or drag moves closer together than this are one gesture; the hand glides between them. */
const MAX_SPREAD = 0.1;
const MIN_SPREAD = 0.008;
/** Spread for the first move of a scratch, before there is a gap to measure. */
const FIRST_SPREAD = 0.03;
/** Crossfades between the time-stretcher and the scratched record, in seconds. */
const GRAB_FADE = 0.006;
/** After letting go: the stretcher's block starts, then the crossfade back to it. */
const HANDOFF_DELAY = 0.004;
const HANDOFF_FADE = 0.015;
/** The most a Play start is moved on to make up for the output latency (see `startFromRecord`). */
const MAX_START_LEAD = 0.3;
/** A record let go on a paused deck coasts to its spot, then falls quiet. */
const PAUSED_SETTLE = 0.12;
/**
 * Stretcher blocks to wait for the record to report before starting without it. The record
 * normally reports within one; this only matters if the AudioWorklet never runs.
 */
const HANDOFF_PATIENCE = 8;

export function createDeckPlayer(
  ctx: AudioContext,
  output: AudioNode,
  createShifter: ShifterFactory = createSoundtouchShifter,
  createVoice: ScratchVoiceFactory = createScratchVoice,
  now: () => number = () => performance.now() / 1000,
): DeckPlayer {
  let state: DeckState = 'empty';
  let buffer: AudioBuffer | null = null;
  let shifter: Shifter | null = null;
  let connected = false;
  let cue: CueState = initialCueState;
  let tempoPercent = 0;
  let nudgePercent = 0;
  let loadId = 0;
  // The time-stretcher plays through its own gain, so a scratch can crossfade with it.
  const shifterGain = ctx.createGain();
  shifterGain.connect(output);
  // The record under the hand: one per deck, given each track as it loads.
  let voice: ScratchVoice | null = null;
  // A hand is on the record (wheel or drag).
  let scratching = false;
  // Fingers are pushing the turning record (the motor still runs it).
  let pushing = false;
  // Where the hand is taking the record, and when it last moved.
  let handTarget = 0;
  let lastMoveAt = 0;
  // Playing again after the scratch: the record is let go and the stretcher takes over.
  let resumeAfterScratch = false;
  // Let go while playing; waiting for the stretcher's next block to take over.
  let handingOff = false;
  // Context time the stretcher took over; the record's position is shown until then.
  let handoffAt = 0;
  let handoffWaits = 0;
  const listeners = new Set<() => void>();

  const emit = () => listeners.forEach((l) => l());
  const setState = (next: DeckState) => {
    if (next === state) return;
    state = next;
    emit();
  };

  const duration = () => buffer?.duration ?? 0;
  const shifterTempo = () => tempoRatio(tempoPercent) * (1 + nudgePercent / 100);
  // timePlayed is the source position soundtouch has *read*, not what is heard: it jumps
  // 16384 frames (~0.37 s) every 3 to 5 buffers, a few times a second. So the disc,
  // playhead and readout follow a smooth clock instead: the audio clock times the tempo,
  // anchored at play or seek, gently pulled toward timePlayed minus its average lead.
  let anchor = Number.NaN; // position at anchorTime; while paused, the held position
  let anchorTime = 0;
  const resetClock = () => {
    anchor = Number.NaN;
  };
  const leadSeconds = () =>
    (INPUT_LEAD_FRAMES + BUFFER_SIZE * shifterTempo()) / ctx.sampleRate;
  const voiceHasIt = () =>
    voice !== null && (scratching || pushing || handingOff || ctx.currentTime < handoffAt);
  const position = () => {
    if (voiceHasIt()) return Math.min(Math.max(voice!.position(), 0), duration());
    if (!shifter) return 0;
    const played = shifter.timePlayed;
    if (!connected) return Number.isNaN(anchor) ? played : anchor;
    const now = ctx.currentTime;
    if (shifter.heardAt) {
      // The stretcher says what its blocks play when: follow that exactly. Before its first
      // block is heard, the deck still sounds where it was.
      const heard = shifter.heardAt(now);
      if (heard === null) return Number.isNaN(anchor) ? Math.min(played, duration()) : anchor;
      anchor = Math.min(heard, duration());
      anchorTime = now;
      return anchor;
    }
    if (Number.isNaN(anchor)) {
      anchor = played;
      anchorTime = now;
      return Math.min(played, duration());
    }
    const dt = Math.max(now - anchorTime, 0);
    let next = anchor + dt * shifterTempo();
    const target = Math.max(played - leadSeconds(), 0);
    const error = target - next;
    // Ease toward the target; a gap far bigger than soundtouch's lumps means it jumped.
    next = Math.abs(error) > SNAP_SECONDS ? target : next + error * (1 - Math.exp(-dt / PULL_SECONDS));
    anchor = Math.min(next, duration());
    anchorTime = now;
    return anchor;
  };

  function setAudio(on: boolean) {
    if (!shifter || connected === on) return;
    // Pausing holds where the disc is; playing again carries on from there.
    if (!on) anchor = position();
    else if (!Number.isNaN(anchor)) anchorTime = ctx.currentTime;
    if (on) shifter.connect(shifterGain);
    else shifter.disconnect();
    connected = on;
  }

  function seekTo(seconds: number) {
    resetClock();
    if (!shifter || duration() <= 0) return;
    const clamped = Math.min(Math.max(seconds, 0), duration());
    shifter.percentagePlayed = clamped / duration(); // setter takes a fraction
  }

  function apply({ state: next, effect }: CueResult) {
    cue = next;
    if (effect.seekTo !== undefined) seekTo(effect.seekTo);
    if (effect.audio) setAudio(effect.audio === 'play');
    setState(cue.transport === 'paused' ? 'ready' : 'playing');
  }

  const fadeShifter = (to: number, from: number, length: number, fromValue = 1 - to) => {
    const g = shifterGain.gain;
    g.cancelScheduledValues(from);
    g.setValueAtTime(fromValue, from);
    g.linearRampToValueAtTime(to, from + length);
  };

  /** Take the hand off and silence the record at once (a button or seek overrides the scratch). */
  function dropScratch() {
    if (!voiceHasIt() || !voice) return;
    const at = position();
    const t = ctx.currentTime;
    voice.release(0);
    voice.fadeOut(t, GRAB_FADE);
    scratching = false;
    pushing = false;
    handingOff = false;
    handoffAt = 0;
    if (shifter) {
      shifter.beforeBlock = null;
      shifter.silent = false;
    }
    fadeShifter(1, t, GRAB_FADE, shifterGain.gain.value);
    seekTo(at);
  }

  /**
   * Runs on the stretcher's audio callback after a let-go: seek it to where the record will
   * be when this block is heard, and crossfade from the record to it, sample-aligned.
   */
  function handOff(playbackTime: number) {
    if (!shifter || !voice || !handingOff) return;
    const start = playbackTime + HANDOFF_DELAY;
    let at = voice.positionAt(start);
    if (at === null) {
      // The audio thread has not let go yet: stay silent one more block, unless it never will.
      if (++handoffWaits < HANDOFF_PATIENCE) return;
      at = voice.position();
    }
    const rate = shifterTempo();
    const from = Math.min(Math.max(at - rate * HANDOFF_DELAY, 0), duration());
    resetClock();
    shifter.startBlockAt(from);
    shifter.silent = false;
    shifter.beforeBlock = null;
    handingOff = false;
    handoffAt = start;
    anchor = from;
    anchorTime = playbackTime;
    fadeShifter(1, start, HANDOFF_FADE);
    voice.fadeOut(start, HANDOFF_FADE);
  }

  /**
   * Start playing at once. The stretcher's first block is heard two ScriptProcessor buffers after
   * play is pressed (about 190 ms, nearly half a beat), so a track dropped on the beat would land
   * late. The record starts it instead, on the next audio quantum, already turning at tempo, and
   * the stretcher takes over from it, sample-aligned, the way it does after a scratch.
   *
   * The DJ presses Play on a beat they hear, which left the context the output latency ago, and the
   * record can only start on the next audio quantum: started from `from` it would be heard that late
   * (a drop on the beat landing 40 ms or more behind, a Bluetooth one a whole Minging! behind). So it
   * starts as if from the moment that was heard: the latency (up to `MAX_START_LEAD`) further on.
   */
  /** Context to speakers, as the DJ hears it (up to `MAX_START_LEAD`). */
  const startLead = () => Math.min(MAX_START_LEAD, Math.max(0, (ctx.baseLatency || 0) + (ctx.outputLatency || 0)));

  function startFromRecord(from: number) {
    if (!shifter || !voice?.ready()) return;
    voice.start(from, shifterTempo(), ctx.currentTime - startLead());
    fadeShifter(0, ctx.currentTime, 0, 0);
    shifter.silent = true;
    resumeAfterScratch = true;
    handingOff = true;
    handoffWaits = 0;
    handoffAt = 0;
    shifter.beforeBlock = handOff;
  }

  function unload() {
    dropScratch();
    // Stop first: pausing holds the old track's position in the clock, which a new track
    // would then start from (mid-track). Clear the clock only after.
    setAudio(false);
    resetClock();
    shifter = null;
    buffer = null;
    cue = initialCueState;
  }

  function onEnd() {
    // Pause at the end of the track, and hold the playhead there: the heard clock still trails
    // the last blocks by the output latency, which would leave it a fraction short of the end
    // and make the next Play run out again at once instead of starting the track over.
    cue = { ...cue, transport: 'paused' };
    setAudio(false);
    anchor = duration();
    setState('ready');
  }

  const isReady = () => shifter !== null;

  return {
    async load(file) {
      const id = ++loadId;
      unload();
      setState('loading');
      try {
        const decoded = await ctx.decodeAudioData(await file.arrayBuffer());
        if (id !== loadId) return; // a newer load superseded this one
        buffer = decoded;
        shifter = createShifter(ctx, decoded, onEnd);
        voice ??= createVoice(ctx, output);
        voice.load(decoded);
        shifter.tempo = shifterTempo();
        shifter.pitch = 1;
        setState('ready');
      } catch {
        if (id !== loadId) return;
        unload();
        setState('error');
      }
    },
    play() {
      if (!isReady()) return;
      dropScratch();
      // Play on a finished track starts it again from the top.
      if (duration() > 0 && position() >= duration()) seekTo(0);
      const from = position();
      const starting = cue.transport === 'paused';
      apply(pressPlay(cue));
      if (starting) startFromRecord(from);
    },
    pause() {
      if (!isReady()) return;
      dropScratch();
      apply(pressPause(cue));
    },
    setCue(at) {
      if (!isReady()) return;
      const where = at === undefined || !Number.isFinite(at) ? position() : Math.min(duration(), Math.max(0, at));
      apply(setCue(cue, where));
      emit(); // the cue point moved even though play / pause did not
    },
    jumpToCue() {
      if (!isReady()) return;
      dropScratch();
      apply(jumpToCue(cue));
    },
    seek(seconds) {
      dropScratch();
      seekTo(seconds);
    },
    setTempo(percent) {
      position(); // settle the clock at the old tempo first
      tempoPercent = percent;
      if (shifter) shifter.tempo = shifterTempo();
      if (handingOff || pushing) voice?.release(shifterTempo());
    },
    setNudge(percent) {
      position();
      nudgePercent = percent;
      if (shifter) shifter.tempo = shifterTempo();
      if (handingOff || pushing) voice?.release(shifterTempo());
    },
    scratch(deltaSeconds) {
      if (!shifter || !buffer || !voice) return;
      const t = now();
      pushing = false; // a hand on the record stops it, pushed or not
      if (!scratching) {
        // Grab the record where it is heard, even mid-handoff from the last scratch.
        handTarget = position();
        if (!voiceHasIt()) resumeAfterScratch = connected;
        voice.grab(handTarget);
        // Cut the stretcher at once (its queued blocks too) and hold it still.
        fadeShifter(0, ctx.currentTime, GRAB_FADE, shifterGain.gain.value);
        shifter.silent = true;
        handingOff = false;
        handoffAt = 0;
        shifter.beforeBlock = null;
        scratching = true;
        lastMoveAt = Number.NaN;
      }
      const gap = t - lastMoveAt;
      const spread = Number.isNaN(gap) ? FIRST_SPREAD : Math.min(Math.max(gap, MIN_SPREAD), MAX_SPREAD);
      lastMoveAt = t;
      handTarget = Math.min(Math.max(handTarget + deltaSeconds, 0), duration());
      voice.move(handTarget, spread);
    },
    endScratch(agoSeconds = 0) {
      if (!scratching || !voice || !shifter) return;
      scratching = false;
      if (resumeAfterScratch && connected) {
        // The motor takes the record on at the deck's tempo at once; the stretcher picks
        // up from it on its next block, so there is no gap. Let go on a beat the DJ hears: a record held
        // still starts as if let go that long ago, like a Play (see `startFromRecord`).
        voice.release(shifterTempo(), ctx.currentTime - startLead() - Math.max(0, agoSeconds));
        handingOff = true;
        handoffWaits = 0;
        shifter.beforeBlock = handOff;
      } else {
        voice.release(0);
        voice.fadeOut(ctx.currentTime + PAUSED_SETTLE, GRAB_FADE * 4);
        shifter.silent = false;
        fadeShifter(1, ctx.currentTime, GRAB_FADE, shifterGain.gain.value);
        seekTo(handTarget);
      }
    },
    push(deltaSeconds) {
      if (!shifter || !buffer || !voice) return;
      if (scratching || !connected) return; // a hand holds it, or it isn't turning: the disc scratches instead
      const t = now();
      if (!pushing) {
        if (!voice.ready()) return;
        // The record takes over, turning at tempo from where the stretcher is now, and the stretcher fades out under
        // it, seamlessly: both positions are what leaves the graph now (no Play-style lead: the DJ is moving the
        // record, not starting it on a beat). Already on the record (a let-go still handing back): it carries on.
        const from = voiceHasIt() ? voice.position() : position();
        voice.start(from, shifterTempo(), ctx.currentTime);
        fadeShifter(0, ctx.currentTime, GRAB_FADE, shifterGain.gain.value);
        shifter.silent = true;
        shifter.beforeBlock = null;
        handingOff = false;
        handoffAt = 0;
        resumeAfterScratch = true;
        pushing = true;
        lastMoveAt = Number.NaN;
      }
      const gap = t - lastMoveAt;
      const spread = Number.isNaN(gap) ? FIRST_SPREAD : Math.min(Math.max(gap, MIN_SPREAD), MAX_SPREAD);
      lastMoveAt = t;
      voice.push(deltaSeconds, spread);
    },
    endPush() {
      if (!pushing || !voice || !shifter) return;
      pushing = false;
      // The motor has been turning it all along: the stretcher picks up from it on its next block, like a let-go.
      handingOff = true;
      handoffWaits = 0;
      shifter.beforeBlock = handOff;
    },
    getPosition: position,
    getDuration: duration,
    getCuePoint: () => cue.cuePoint,
    getBuffer: () => buffer,
    get state() {
      return state;
    },
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
