import { PitchShifter } from 'soundtouchjs';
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
import { tempoRatio } from './tempo';

export type DeckState = 'empty' | 'loading' | 'ready' | 'playing' | 'error';

export interface DeckPlayer {
  load(file: File): Promise<void>;
  play(): void;
  pause(): void;
  /** Mark the playhead as the cue point; never plays or pauses. */
  setCue(): void;
  /** Move back to the cue point (0:00 if unset); never plays or pauses. */
  jumpToCue(): void;
  seek(seconds: number): void;
  setTempo(percent: number): void;
  /** Temporary tempo bend in percent on top of the slider; 0 restores it. */
  setNudge(percent: number): void;
  /** Move the record by deltaSeconds of track (negative = backwards) and sound it. */
  scratch(deltaSeconds: number): void;
  /** Let go of the record; playback resumes from where it was scratched to. */
  endScratch(): void;
  getPosition(): number;
  getDuration(): number;
  getCuePoint(): number;
  getBuffer(): AudioBuffer | null;
  readonly state: DeckState;
  /** Returns an unsubscribe function. */
  onChange(listener: () => void): () => void;
}

/** The slice of PitchShifter the deck uses; lets tests inject a fake. */
export interface Shifter {
  /** Write-only on soundtouchjs's PitchShifter (no getter: reading it gives undefined). */
  tempo: number;
  pitch: number;
  percentagePlayed: number;
  readonly timePlayed: number;
  connect(node: AudioNode): void;
  disconnect(): void;
}

export type ShifterFactory = (
  ctx: AudioContext,
  buffer: AudioBuffer,
  onEnd: () => void,
) => Shifter;

const BUFFER_SIZE = 4096;
/** Average frames soundtouchjs reads ahead of its output (it tops its input up to 16384). */
const INPUT_LEAD_FRAMES = 12000;
/** How fast the smooth clock eases toward soundtouch's lumpy position. */
const PULL_SECONDS = 4;
/** A gap this big is a jump (end of track, a missed seek), not lumpiness: follow at once. */
const SNAP_SECONDS = 1;

const soundtouchFactory: ShifterFactory = (ctx, buffer, onEnd) =>
  new PitchShifter(ctx, buffer, BUFFER_SIZE, onEnd);

export function createDeckPlayer(
  ctx: AudioContext,
  output: AudioNode,
  createShifter: ShifterFactory = soundtouchFactory,
  createVoice: ScratchVoiceFactory = createScratchVoice,
): DeckPlayer {
  let state: DeckState = 'empty';
  let buffer: AudioBuffer | null = null;
  let shifter: Shifter | null = null;
  let connected = false;
  let cue: CueState = initialCueState;
  let tempoPercent = 0;
  let nudgePercent = 0;
  let loadId = 0;
  let voice: ScratchVoice | null = null;
  let scratching = false;
  let scratchPosition = 0;
  let resumeAfterScratch = false;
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
  const position = () => {
    if (scratching) return scratchPosition;
    if (!shifter) return 0;
    const played = shifter.timePlayed;
    if (!connected) return Number.isNaN(anchor) ? played : anchor;
    const now = ctx.currentTime;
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
    if (on) shifter.connect(output);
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

  function unload() {
    scratching = false;
    voice = null;
    // Stop first: pausing holds the old track's position in the clock, which a new track
    // would then start from (mid-track). Clear the clock only after.
    setAudio(false);
    resetClock();
    shifter = null;
    buffer = null;
    cue = initialCueState;
  }

  function onEnd() {
    // Pause at the end of the track.
    cue = { ...cue, transport: 'paused' };
    setAudio(false);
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
      if (duration() > 0 && position() >= duration()) seekTo(0);
      apply(pressPlay(cue));
    },
    pause() {
      if (isReady()) apply(pressPause(cue));
    },
    setCue() {
      if (!isReady()) return;
      apply(setCue(cue, position()));
      emit(); // the cue point moved even though play / pause did not
    },
    jumpToCue() {
      if (isReady()) apply(jumpToCue(cue));
    },
    seek: seekTo,
    setTempo(percent) {
      position(); // settle the clock at the old tempo first
      tempoPercent = percent;
      if (shifter) shifter.tempo = shifterTempo();
    },
    setNudge(percent) {
      position();
      nudgePercent = percent;
      if (shifter) shifter.tempo = shifterTempo();
    },
    scratch(deltaSeconds) {
      if (!shifter || !buffer) return;
      if (!scratching) {
        scratchPosition = position();
        scratching = true;
        resumeAfterScratch = connected;
        setAudio(false);
        voice = createVoice(ctx, buffer, output);
      }
      const from = scratchPosition;
      scratchPosition = Math.min(Math.max(from + deltaSeconds, 0), duration());
      voice?.move(from, scratchPosition);
    },
    endScratch() {
      if (!scratching) return;
      scratching = false;
      seekTo(scratchPosition);
      if (resumeAfterScratch) setAudio(true);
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
