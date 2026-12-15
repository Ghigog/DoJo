import type { DeckPlayer } from '../../audio/deck/deck';
import type { Mixer, MixerState } from '../../audio/mixer/mixer';
import type { TrickEngine } from './engine';
import type { DeckId, DeckSnap, Snapshot } from './signals';

/** What the sampler reads from a deck panel. */
export interface SampledDeck {
  getBpm(): number | null;
  getBeatOffset(): number;
  getTempoPercent(): number;
  getKey(): string | null;
}

/** What the sampler reads from a player, plus the nudge it was last given. */
export type SampledPlayer = Pick<DeckPlayer, 'state' | 'getPosition' | 'getCuePoint'> & Partial<Pick<DeckPlayer, 'getDuration'>> & {
  getNudge(): number;
  /** A hand is on the record: what it plays is heard at once (no latency behind), as the deck draws it. */
  isScratching?(): boolean;
};

export interface SamplerSources {
  players: Record<DeckId, SampledPlayer>;
  decks: Record<DeckId, SampledDeck>;
  mixer: { getState(): MixerState; getLevel(): number };
  /**
   * Seconds from the audio clock to the speakers (the context's base and output latency). A playing deck's
   * position is read back by this much, so beats are judged where the DJ hears them, not where they're made.
   */
  latency?: () => number;
  /** The selected deck (the one the deck keys act on). */
  selected?: () => DeckId;
}

/** One snapshot of the decks and the mixer at time `t`, as the trick engine reads them. */
export function snapshotOf(src: SamplerSources, t: number): Snapshot {
  const mix = src.mixer.getState();
  const deck = (id: DeckId): DeckSnap => {
    const p = src.players[id];
    const d = src.decks[id];
    const ch = mix.channels[id];
    const playing = p.state === 'playing';
    const tempo = d.getTempoPercent() + p.getNudge();
    const behind = playing && !p.isScratching?.() ? (src.latency?.() ?? 0) * (1 + tempo / 100) : 0;
    return {
      playing,
      position: Math.max(0, p.getPosition() - behind),
      duration: p.getDuration?.() ?? 0,
      cue: p.getCuePoint(),
      bpm: d.getBpm(),
      beatOffset: d.getBeatOffset(),
      tempo,
      nudge: p.getNudge(),
      key: d.getKey(),
      volume: ch.volume,
      eq: { ...ch.eq },
    };
  };
  const snap: Snapshot = { t, decks: { A: deck('A'), B: deck('B') }, crossfader: mix.crossfader, level: src.mixer.getLevel() };
  if (src.selected) snap.selected = src.selected();
  return snap;
}

/**
 * Taps a player in place so the engine hears what the DJ's hands did (load, play, scratch, push, let go)
 * and the sampler can read the nudge. Returns the player as the sampler reads it.
 */
export function tapPlayer(player: DeckPlayer, id: DeckId, note: TrickEngine['note'], now: () => number): SampledPlayer {
  let nudge = 0;
  let scratching = false;
  const { load, play, scratch, endScratch, push, setNudge } = player;
  player.load = (file) => {
    note({ t: now(), deck: id, type: 'load' });
    return load.call(player, file);
  };
  player.play = () => {
    const was = player.state;
    play.call(player);
    if (was !== 'playing' && player.state === 'playing') note({ t: now(), deck: id, type: 'play' });
  };
  player.scratch = (delta) => {
    scratch.call(player, delta);
    scratching = true;
    note({ t: now(), deck: id, type: 'scratch', delta });
  };
  player.endScratch = (ago) => {
    endScratch.call(player, ago);
    scratching = false;
    note({ t: now(), deck: id, type: 'scratch-end' });
  };
  player.push = (delta) => {
    push.call(player, delta);
    note({ t: now(), deck: id, type: 'push', delta });
  };
  player.setNudge = (percent) => {
    nudge = percent;
    if (percent) note({ t: now(), deck: id, type: 'nudge' });
    setNudge.call(player, percent);
  };
  return {
    get state() {
      return player.state;
    },
    getPosition: () => player.getPosition(),
    getCuePoint: () => player.getCuePoint(),
    getDuration: () => player.getDuration(),
    getNudge: () => nudge,
    isScratching: () => scratching,
  };
}

/** Snapshots per second. */
export const SAMPLE_HZ = 30;

/** A mixer move at least this big in one step (an Alt snap, a flick, a slam) is sampled the moment it happens. */
export const JUMP_STEP = 0.3;

/**
 * Wraps the mixer's crossfader, channel faders and EQs in place so a jump (a move of `JUMP_STEP` or more in one
 * step) is sampled right before and right after it: snapshots come 1/30 s apart, so without this a snap is only
 * known to have happened somewhere in that gap, and timing it halfway is up to 16 ms off either way (half of
 * Kat!'s ★★★ window). Smaller moves (glides, slow drags) are read on the usual samples.
 */
export function tapMixer(mixer: Pick<Mixer, 'setCrossfader' | 'channel' | 'getState'>, around: (apply: () => void) => void): void {
  const setCrossfader = mixer.setCrossfader.bind(mixer);
  mixer.setCrossfader = (x) => {
    const jump = Math.abs(x - mixer.getState().crossfader) >= JUMP_STEP;
    if (jump) around(() => setCrossfader(x));
    else setCrossfader(x);
  };
  for (const id of ['A', 'B'] as const) {
    const ch = mixer.channel(id);
    const { setVolume, setEq } = ch;
    ch.setVolume = (v) => {
      const jump = Math.abs(v - mixer.getState().channels[id].volume) >= JUMP_STEP;
      if (jump) around(() => setVolume.call(ch, v));
      else setVolume.call(ch, v);
    };
    ch.setEq = (band, v) => {
      const jump = Math.abs(v - mixer.getState().channels[id].eq[band]) >= JUMP_STEP;
      if (jump) around(() => setEq.call(ch, band, v));
      else setEq.call(ch, band, v);
    };
  }
}

/**
 * Feeds the engine about 30 snapshots a second from animation frames (they stop while the tab is
 * hidden). Cheap: reads control values and the master level only. Returns a stop function.
 */
export function startSampler(
  engine: Pick<TrickEngine, 'sample'>,
  src: SamplerSources,
  now: () => number = () => performance.now() / 1000,
  frame: (cb: () => void) => number = (cb) => requestAnimationFrame(cb),
  cancel: (handle: number) => void = (h) => cancelAnimationFrame(h),
): (() => void) & { around(apply: () => void): void } {
  let lastAt = -Infinity;
  let handle = 0;
  const tick = () => {
    const t = now();
    if (t - lastAt >= 1 / SAMPLE_HZ - 0.002) {
      lastAt = t;
      engine.sample(snapshotOf(src, t));
    }
    handle = frame(tick);
  };
  handle = frame(tick);
  /** Samples right before and right after `apply` (a control jump), so the engine sees exactly when it moved. */
  const around = (apply: () => void) => {
    const t = now();
    if (t > lastAt) engine.sample(snapshotOf(src, t));
    apply();
    lastAt = Math.max(now(), t + 0.0005);
    engine.sample(snapshotOf(src, lastAt));
  };
  return Object.assign(() => cancel(handle), { around });
}
