import type { DeckPlayer } from '../../audio/deck/deck';
import type { MixerState } from '../../audio/mixer/mixer';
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
export type SampledPlayer = Pick<DeckPlayer, 'state' | 'getPosition' | 'getCuePoint'> & { getNudge(): number };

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
    const behind = playing ? (src.latency?.() ?? 0) * (1 + tempo / 100) : 0;
    return {
      playing,
      position: Math.max(0, p.getPosition() - behind),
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
 * Taps a player in place so the engine hears what the DJ's hands did (load, play, scratch, let go)
 * and the sampler can read the nudge. Returns the player as the sampler reads it.
 */
export function tapPlayer(player: DeckPlayer, id: DeckId, note: TrickEngine['note'], now: () => number): SampledPlayer {
  let nudge = 0;
  const { load, play, scratch, endScratch, setNudge } = player;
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
    note({ t: now(), deck: id, type: 'scratch', delta });
  };
  player.endScratch = () => {
    endScratch.call(player);
    note({ t: now(), deck: id, type: 'scratch-end' });
  };
  player.setNudge = (percent) => {
    nudge = percent;
    setNudge.call(player, percent);
  };
  return {
    get state() {
      return player.state;
    },
    getPosition: () => player.getPosition(),
    getCuePoint: () => player.getCuePoint(),
    getNudge: () => nudge,
  };
}

/** Snapshots per second. */
export const SAMPLE_HZ = 30;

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
): () => void {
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
  return () => cancel(handle);
}
