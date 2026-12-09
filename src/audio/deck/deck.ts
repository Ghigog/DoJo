import { PitchShifter } from 'soundtouchjs';
import {
  initialCueState,
  pressCue,
  pressPause,
  pressPlay,
  pressPlayFromCue,
  releaseCue,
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
  /** Jump to the cue point (0:00 if unset) and play. */
  playFromCue(): void;
  cueDown(): void;
  cueUp(): void;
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
  // timePlayed only moves once per BUFFER_SIZE samples; between updates we extrapolate
  // from the audio clock so the disc, playhead and readout move smoothly.
  let sample = Number.NaN;
  let stamp = 0;
  const resetStamp = () => {
    sample = Number.NaN;
  };
  const position = () => {
    if (scratching) return scratchPosition;
    if (!shifter) return 0;
    const played = shifter.timePlayed;
    if (!connected) {
      resetStamp();
      return played;
    }
    if (played !== sample) {
      sample = played;
      stamp = ctx.currentTime;
      return played;
    }
    // Not shifter.tempo: PitchShifter only has a setter, so reading it is undefined (NaN times).
    const tempo = shifterTempo();
    const ahead = Math.min(
      Math.max(ctx.currentTime - stamp, 0) * tempo,
      (BUFFER_SIZE / (buffer?.sampleRate ?? ctx.sampleRate)) * tempo,
    );
    return Math.min(played + ahead, duration());
  };

  function setAudio(on: boolean) {
    resetStamp();
    if (!shifter || connected === on) return;
    if (on) shifter.connect(output);
    else shifter.disconnect();
    connected = on;
  }

  function seekTo(seconds: number) {
    resetStamp();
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
    resetStamp();
    scratching = false;
    voice = null;
    setAudio(false);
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
    playFromCue() {
      if (isReady()) apply(pressPlayFromCue(cue));
    },
    cueDown() {
      if (isReady()) apply(pressCue(cue, position()));
    },
    cueUp() {
      if (isReady()) apply(releaseCue(cue));
    },
    seek: seekTo,
    setTempo(percent) {
      tempoPercent = percent;
      resetStamp();
      if (shifter) shifter.tempo = shifterTempo();
    },
    setNudge(percent) {
      nudgePercent = percent;
      resetStamp();
      if (shifter) shifter.tempo = shifterTempo();
    },
    scratch(deltaSeconds) {
      if (!shifter || !buffer) return;
      resetStamp();
      if (!scratching) {
        scratching = true;
        scratchPosition = shifter.timePlayed;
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
      resetStamp();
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
