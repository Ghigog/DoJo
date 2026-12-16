// Two DJs on one screen, player 1 on deck A, player 2 on deck B, taking turns, in one of two formats:
// - Co-op (Nico's version, O): whoever's track is playing picks the other's next track; the other then has the whole
//   desk to mix into it before the old one ends. A Nasty on your own turn costs one of three lives; lose the last and
//   the floor is the other's. After MIX_CAP mixes the most points wins.
// - Battle (Paul's club format, B): each DJ picks their own next track on their own deck and mixes it into the
//   other's. The crowd judges: yays for the tricks and the mix, boos for a Nasty; every third yay blows the whistle,
//   BOO_LIMIT boos and you leave the dancefloor. After MIX_CAP mixes the most yays wins.
// Pure and clock-free: the app feeds it snapshots, the trick engine's events and the players' choices (all events,
// so a player online can plug in later), and does what `hands` asks (load a pick, park a deck, stop the music, the
// crowd's sounds).

import { harmonicMatch } from '../../audio/key/key';
import { MAX_TEMPO_PERCENT } from '../../audio/deck/tempo';
import type { BailId } from '../tricks/catalog';
import type { TrickEvent } from '../tricks/engine';
import type { LineEntry } from '../tricks/scoring';
import { other, type DeckId, type DeckSnap, type Snapshot } from '../tricks/signals';

/** Lives each player starts with (Nico: three). */
export const LIVES = 3;
/** Mixes in a battle, both players together; then the most points wins. */
export const MIX_CAP = 10;
/** Seconds the picker has before the coach picks for them. */
export const PICK_SECONDS = 30;
/** Boos that send a DJ off the dancefloor in a Battle (Paul: 5 to 10). */
export const BOO_LIMIT = 5;
/** Boos for a Nasty in a Battle. */
export const NASTY_BOOS = 2;
/** Yays per whistle: Paul's "whistle at 3 yays". */
export const YAYS_PER_WHISTLE = 3;

/** Co-op: pick for each other, three lives. Battle: pick your own, the crowd judges. */
export type BattleFormat = 'coop' | 'battle';

/** Seconds a new track must be heard alone, with the old one gone, to count as mixed in (no line banked). */
const TAKEOVER_SECONDS = 4;

/** Sync in a battle: one each per battle (Nico's pick), none, or as in free play. */
export type SyncRule = 'one' | 'off' | 'on';
export const SYNC_RULES: readonly { id: SyncRule; label: string }[] = [
  { id: 'one', label: 'One Sync each' },
  { id: 'off', label: 'No Sync (by ear)' },
  { id: 'on', label: 'Sync on' },
];

/** How hard a pick is to mix from the playing track, and what it multiplies the mixer's points by. */
export interface Dare {
  level: 0 | 1 | 2;
  name: 'Easy' | 'Tricky' | 'Dare';
  mult: number;
}
export const DARES: readonly Dare[] = [
  { level: 0, name: 'Easy', mult: 1 },
  { level: 1, name: 'Tricky', mult: 1.2 },
  { level: 2, name: 'Dare', mult: 1.5 },
];

/** A track the picker may hand over: from any crate, with its BPM and key when known. */
export interface BattleTrack {
  id: string;
  title: string;
  bpm: number | null | undefined;
  key?: string | null;
}

/** A pick on the card: the track, how far the slider has to go, its Dare, or why it can't be picked. */
export interface PickOption {
  track: BattleTrack;
  /** Tempo gap to the playing track, in percent of the pick's own BPM (what the mixer's slider has to cover). */
  gap: number | null;
  dare: Dare;
  /** Why it can't be picked: played already, out of the slider's reach, or no BPM yet. */
  blocked?: 'played' | 'reach' | 'bpm';
}

/**
 * The Dare of a pick: a point for a tempo gap over 3%, another over 6%, and one for keys that clash (both known,
 * neither the same nor next door on the Camelot wheel). 0 is Easy, 1 Tricky, 2 or more Dare.
 */
export function dareFor(nowBpm: number | null, nowKey: string | null | undefined, bpm: number | null | undefined, key?: string | null): Dare {
  let level = 0;
  if (nowBpm && bpm) {
    const gap = Math.abs(nowBpm / bpm - 1) * 100;
    if (gap > 3) level++;
    if (gap > 6) level++;
  }
  if (nowKey && key && harmonicMatch(nowKey, key) === null) level++;
  return DARES[Math.min(2, level)];
}

/** A track name for matching a deck's title to a crate's ("harbour-lights.mp3" and "Harbour Lights" are one). */
export const sameName = (name: string) =>
  name.toLowerCase().replace(/\.(mp3|wav|flac|ogg|opus|m4a|aac|aiff?)$/, '').replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * The pick card's list: every track, easiest first, then its title; ones that can't be picked (played, out of the
 * tempo slider's reach, BPM not read yet) last. `nowBpm` is the playing track as heard (its tempo applied).
 */
export function pickOptions(
  tracks: readonly BattleTrack[], nowBpm: number | null, nowKey: string | null, played: ReadonlySet<string>,
  onDecks: readonly string[] = [],
): PickOption[] {
  const loaded = new Set(onDecks.map(sameName));
  const options = tracks.map((track): PickOption => {
    const gap = nowBpm && track.bpm ? (nowBpm / track.bpm - 1) * 100 : null;
    const dare = dareFor(nowBpm, nowKey, track.bpm, track.key);
    const blocked = played.has(track.id) || loaded.has(sameName(track.title)) ? 'played' : !track.bpm ? 'bpm' : gap !== null && Math.abs(gap) > MAX_TEMPO_PERCENT ? 'reach' : undefined;
    return blocked ? { track, gap, dare, blocked } : { track, gap, dare };
  });
  return options.sort(
    (a, b) => Number(!!a.blocked) - Number(!!b.blocked) ||
      (a.blocked ? 0 : a.dare.level - b.dare.level || Math.abs(a.gap ?? 99) - Math.abs(b.gap ?? 99)) ||
      a.track.title.localeCompare(b.track.title),
  );
}

export type BattlePhase =
  /** No battle. */
  | 'off'
  /** The setup card: names and the Sync rule. */
  | 'setup'
  /** The opener plays a track on their own deck (in a Battle, the one they picked); nothing scores yet. */
  | 'opening'
  /** Co-op: the player whose track is playing picks the other's next track. Battle: the mixer picks their own. */
  | 'pick'
  /** "Dad's turn": pass the keyboard; waits for Go (Co-op: after the pick; Battle: before it). */
  | 'handover'
  /** The mixer has the whole desk: bring the pick in and take the old track out. */
  | 'mix'
  /** The win card. */
  | 'over';

export interface BattlePlayer {
  deck: DeckId;
  name: string;
  lives: number;
  /** Syncs left (rule 'one'); Infinity with Sync on, 0 with it off. */
  syncs: number;
  points: number;
  mixes: number;
  /** Battle: the crowd's yays and boos for them. */
  yays: number;
  boos: number;
  /** The best trick landed on their turns, by its points. */
  best: { name: string; stars?: 1 | 2 | 3; points: number } | null;
}

export interface BattleNasty {
  deck: DeckId;
  id: BailId;
  detail?: string;
  /** Lives left after it (Co-op). */
  lives: number;
  /** Boos after it (Battle). */
  boos: number;
}

/** The crowd's last reaction (Battle): yays or boos just given, for the turn bubble. */
export interface BattleCrowd {
  deck: DeckId;
  yays: number;
  boos: number;
  /** Counts up with every reaction, so the same numbers twice still show. */
  n: number;
}

export interface BattleView {
  format: BattleFormat;
  phase: BattlePhase;
  players: Record<DeckId, BattlePlayer>;
  syncRule: SyncRule;
  /** Whose turn it is: the opener, the picker or the mixer, by phase; null when off, in setup or over. */
  turn: DeckId | null;
  /** The player choosing in 'pick'; the one who chose in 'handover' and 'mix'. */
  picker: DeckId | null;
  /** The player mixing in 'handover' and 'mix'. */
  mixer: DeckId | null;
  /** Seconds left to pick ('pick'). */
  pickLeft: number;
  /** The pick being mixed in ('handover', 'mix'); in a Battle its Dare is only how hard it is (no multiplier). */
  pick: { title: string; dare: Dare } | null;
  /** Battle: the opener's own first pick ('pick' before 'opening'). */
  first: boolean;
  /** Battle: the crowd's last reaction. */
  crowd: BattleCrowd | null;
  /** Seconds left of the old track as heard ('mix'), null when unknown. */
  timeLeft: number | null;
  mixesDone: number;
  /** The last Nasty, while its notice stands, and on the win card. */
  nasty: BattleNasty | null;
  /** 'over': who won (null: a draw) and why: out of lives (Co-op), booed off (Battle), or the mixes are done. */
  winner: DeckId | null;
  reason: 'lives' | 'boos' | 'cap' | null;
}

/** What the battle asks of the app. */
export interface BattleHands {
  /** Every track in every crate, for the pick card and the coach's pick. */
  tracks(): BattleTrack[];
  /** What the decks have loaded, by title: the track playing (and the one before) can't be picked again. */
  loaded?(): string[];
  /** Loads `id` onto `deck`, paused at the top: the mixer still has to cue it. */
  load(deck: DeckId, id: string): void;
  /** A Nasty mid-mix: the coach pulls `deck` out (fader down) and parks it at the top, paused. */
  park(deck: DeckId): void;
  /** The old track is gone without a mix: the coach plays `deck` in from the top, alone. */
  takeOver(deck: DeckId): void;
  /** The battle is over: both decks stop. */
  stopAll(): void;
  /**
   * The crowd: a whistle (Co-op: a ★★★ trick or a combo; Battle: every third yay), the air horn for a mix banked On
   * fire, boos for a Nasty in a Battle.
   */
  sound(kind: 'whistle' | 'horn' | 'boo'): void;
}

export interface BattleOptions {
  hands: BattleHands;
  onChange?: (view: BattleView) => void;
  /** Who opens; a coin toss by default. */
  coin?: () => DeckId;
  /** For the coach's pick; Math.random by default. */
  random?: () => number;
  pickSeconds?: number;
}

const heardLeft = (d: DeckSnap): number | null =>
  d.duration ? Math.max(0, (d.duration - d.position) / (1 + d.tempo / 100)) : null;
/** The playing track as heard: its BPM with the tempo slider applied. */
const heardBpm = (d: DeckSnap): number | null => (d.bpm ? d.bpm * (1 + d.tempo / 100) : null);

function newPlayer(deck: DeckId, name: string, rule: SyncRule): BattlePlayer {
  return {
    deck, name, lives: LIVES, syncs: rule === 'one' ? 1 : rule === 'on' ? Infinity : 0, points: 0, mixes: 0, yays: 0,
    boos: 0, best: null,
  };
}

export function createBattle({
  hands, onChange = () => {}, coin = () => (Math.random() < 0.5 ? 'A' : 'B'), random = Math.random,
  pickSeconds = PICK_SECONDS,
}: BattleOptions) {
  let phase: BattlePhase = 'off';
  let format: BattleFormat = 'coop';
  let first = false;
  let crowd: BattleCrowd | null = null;
  let rule: SyncRule = 'one';
  let players: Record<DeckId, BattlePlayer> = { A: newPlayer('A', 'Player 1', rule), B: newPlayer('B', 'Player 2', rule) };
  let turn: DeckId | null = null;
  let picker: DeckId | null = null;
  let mixer: DeckId | null = null;
  let pickUntil = 0;
  let pick: { id: string; title: string; dare: Dare } | null = null;
  let played = new Set<string>();
  let nasty: BattleNasty | null = null;
  let winner: DeckId | null = null;
  let reason: BattleView['reason'] = null;
  let mixesDone = 0;
  let now = 0;
  let last: Snapshot | null = null;
  /** The line the engine has open, and whether it is the mix: out = the old deck, in = the mixer's. */
  let line: { out?: DeckId; in?: DeckId; solo?: true } | null = null;
  /** Since when the mixer's track has played alone with the old one gone (no line banked), for a bare takeover. */
  let aloneSince: number | null = null;

  function view(): BattleView {
    const timeLeft = phase === 'mix' && mixer && last ? heardLeft(last.decks[other(mixer)]) : null;
    return {
      format,
      phase,
      players: { A: { ...players.A }, B: { ...players.B } },
      syncRule: rule,
      turn,
      picker,
      mixer,
      pickLeft: phase === 'pick' ? Math.max(0, pickUntil - now) : 0,
      pick: pick ? { title: pick.title, dare: pick.dare } : null,
      first,
      crowd,
      timeLeft,
      mixesDone,
      nasty,
      winner,
      reason,
    };
  }

  let lastSent = '';
  function send(force = false) {
    const v = view();
    const key = JSON.stringify([v.phase, v.turn, Math.ceil(v.pickLeft), v.timeLeft === null ? null : Math.ceil(v.timeLeft), v.players, v.nasty, v.pick, v.crowd]);
    if (!force && key === lastSent) return;
    lastSent = key;
    onChange(v);
  }

  /** The pick card: Co-op, `by` picks for the other; Battle, `by` picks their own next track. */
  function toPick(by: DeckId) {
    phase = 'pick';
    picker = by;
    mixer = format === 'coop' ? other(by) : by;
    turn = by;
    pick = null;
    pickUntil = now + pickSeconds;
    line = null;
    aloneSince = null;
    send(true);
  }

  /** The next turn: `to` mixes next. Co-op: the one whose track is on picks for them now; Battle: pass the keyboard. */
  function nextTurn(to: DeckId) {
    if (format === 'coop') {
      toPick(other(to));
      return;
    }
    phase = 'handover';
    picker = mixer = turn = to;
    pick = null;
    line = null;
    aloneSince = null;
    send(true);
  }

  /** The track the pick is mixed into, as heard; none for a Battle's opening pick. */
  function nowPlaying(): { bpm: number | null; key: string | null } {
    if (!mixer || !last || first) return { bpm: null, key: null };
    const d = last.decks[other(mixer)];
    return { bpm: heardBpm(d), key: d.key };
  }

  function choose(id: string): boolean {
    if (phase !== 'pick' || !mixer) return false;
    const { bpm, key } = nowPlaying();
    const option = pickOptions(hands.tracks(), bpm, key, played, hands.loaded?.() ?? []).find((o) => o.track.id === id);
    if (!option || option.blocked) return false;
    pick = { id, title: option.track.title, dare: option.dare };
    played.add(id);
    hands.load(mixer, id);
    if (format === 'coop') {
      phase = 'handover';
      turn = mixer;
    } else if (first) {
      phase = 'opening';
      first = false;
    } else {
      phase = 'mix';
      nasty = null;
    }
    send(true);
    return true;
  }

  /** Time's up on the pick card: the coach picks at random among what can be picked. */
  function coachPick() {
    const { bpm, key } = nowPlaying();
    const open = pickOptions(hands.tracks(), bpm, key, played, hands.loaded?.() ?? []).filter((o) => !o.blocked);
    if (!open.length) {
      // Nothing left to pick: the battle ends on points.
      end(null, 'cap');
      return;
    }
    choose(open[Math.floor(random() * open.length)].track.id);
  }

  /** Battle: the crowd reacts to `deck`'s turn. Every third yay blows the whistle; too many boos and they're off. */
  function cheer(deck: DeckId, yays: number, boos = 0) {
    if (format !== 'battle' || (!yays && !boos)) return;
    const p = players[deck];
    const before = Math.floor(p.yays / YAYS_PER_WHISTLE);
    p.yays += yays;
    p.boos += boos;
    crowd = { deck, yays, boos, n: (crowd?.n ?? 0) + 1 };
    if (boos) hands.sound('boo');
    else if (Math.floor(p.yays / YAYS_PER_WHISTLE) > before) hands.sound('whistle');
  }

  /**
   * A mix banked (or the old track left with the new one heard): Co-op, points × Dare; Battle, the points and a yay
   * from the crowd (two for a mix banked Hot or On fire). Then the next turn.
   */
  function mixDone(points: number, tier?: string) {
    if (!mixer) return;
    const p = players[mixer];
    p.points += Math.round(points * (format === 'coop' ? pick?.dare.mult ?? 1 : 1));
    p.mixes++;
    mixesDone++;
    if (points > 0) cheer(mixer, tier === 'Hot' || tier === 'On fire' ? 2 : 1);
    if (mixesDone >= MIX_CAP) {
      end(null, 'cap');
      return;
    }
    nextTurn(other(mixer));
  }

  function end(loser: DeckId | null, why: 'lives' | 'boos' | 'cap') {
    phase = 'over';
    reason = why;
    if (loser) winner = other(loser);
    else {
      // Battle: the crowd decides (most yays, then fewest boos), then points; Co-op: points.
      const crowdSays = format === 'battle' ? players.A.yays - players.B.yays || players.B.boos - players.A.boos : 0;
      const d = crowdSays || players.A.points - players.B.points;
      winner = d > 0 ? 'A' : d < 0 ? 'B' : null;
    }
    turn = null;
    line = null;
    hands.stopAll();
    send(true);
  }

  /** A battle is being played (not just set up, and not over): the free-play coach and scores step aside. */
  const isLive = () => phase === 'opening' || phase === 'pick' || phase === 'handover' || phase === 'mix';

  return {
    view,
    isOn: () => phase !== 'off',
    isLive,
    /** Opens the setup card. */
    setup(f: BattleFormat = format) {
      format = f;
      phase = 'setup';
      send(true);
    },
    /**
     * Starts: names, the Sync rule, the format; the coin picks the opener. Co-op: the opener plays whatever is on
     * their deck; Battle: they pick their own first track, then play it.
     */
    start(names: Record<DeckId, string>, syncRule: SyncRule = 'one', f: BattleFormat = format) {
      format = f;
      rule = syncRule;
      players = { A: newPlayer('A', names.A || 'Player 1', rule), B: newPlayer('B', names.B || 'Player 2', rule) };
      played = new Set();
      nasty = null;
      winner = null;
      reason = null;
      mixesDone = 0;
      pick = null;
      picker = null;
      mixer = null;
      line = null;
      crowd = null;
      const opener = coin();
      if (format === 'battle') {
        first = true;
        toPick(opener);
        return;
      }
      first = false;
      turn = opener;
      phase = 'opening';
      send(true);
    },
    stop() {
      if (phase === 'off') return;
      phase = 'off';
      turn = picker = mixer = null;
      send(true);
    },
    /** The picker hands over a track; false when it can't be picked. */
    choose,
    /** The pick card's list for the picker now. */
    options(): PickOption[] {
      const { bpm, key } = nowPlaying();
      return pickOptions(hands.tracks(), bpm, key, played, hands.loaded?.() ?? []);
    },
    /** The mixer is at the keyboard: go (Co-op: mix; Battle: pick your track). */
    go() {
      if (phase !== 'handover') return;
      if (format === 'battle') {
        toPick(turn as DeckId);
        return;
      }
      phase = 'mix';
      nasty = null;
      aloneSince = null;
      send(true);
    },
    /**
     * Sync pressed on a deck: whether it may sync. Only the mixer, mid-mix, and with rule 'one' it spends their Sync.
     * Outside a battle it always may.
     */
    trySync(): boolean {
      if (!isLive()) return true;
      if (phase !== 'mix' || !mixer) return false;
      const p = players[mixer];
      if (p.syncs <= 0) return false;
      if (Number.isFinite(p.syncs)) p.syncs--;
      send(true);
      return true;
    },
    /** Whether Sync works now (for the buttons' look). */
    canSync(): boolean {
      if (!isLive()) return true;
      return phase === 'mix' && !!mixer && players[mixer].syncs > 0;
    },
    /** About 30 times a second. */
    sample(snap: Snapshot) {
      now = snap.t;
      last = snap;
      if (phase === 'opening' && turn && snap.decks[turn].playing) nextTurn(other(turn));
      else if (phase === 'pick' && now >= pickUntil) coachPick();
      else if (phase === 'mix' && mixer) {
        // The old track gone and the new one playing on its own for a few seconds, with no line banked: a mix too.
        const old = snap.decks[other(mixer)];
        const mine = snap.decks[mixer];
        if (!old.playing && mine.playing && mine.volume > 0) {
          aloneSince ??= now;
          if (now - aloneSince >= TAKEOVER_SECONDS) mixDone(0);
        } else aloneSince = null;
      }
      send();
    },
    /** The trick engine's events. */
    trick(e: TrickEvent) {
      if (phase !== 'mix' || !mixer) return;
      if (e.type === 'open') line = e;
      else if (e.type === 'trick') {
        const big = e.entries.some((x) => x.kind === 'combo' || x.stars === 3);
        if (format === 'coop' && big) hands.sound('whistle');
        const p = players[mixer];
        for (const x of e.entries as LineEntry[]) {
          if (!p.best || x.points > p.best.points) p.best = { name: x.name, ...(x.stars ? { stars: x.stars } : {}), points: x.points };
        }
        // The crowd: a yay a trick, two for a ★★★ one or a combo.
        cheer(mixer, e.entries.reduce((n, x) => n + (x.kind === 'combo' || x.stars === 3 ? 2 : 1), 0));
        send(true);
      } else if (e.type === 'land') {
        const mix = line && !line.solo && line.in === mixer;
        line = null;
        if (e.tier.name === 'On fire') hands.sound('horn');
        if (mix) mixDone(e.total, e.tier.name);
        else {
          // Points landed on your turn outside the mix (a Marsta! on its own) still count, without the Dare.
          players[mixer].points += e.total;
          send(true);
        }
      } else if (e.type === 'cancel') {
        const mix = line && !line.solo && line.in === mixer && e.empty;
        line = null;
        if (mix) mixDone(0);
      } else if (e.type === 'bail') {
        const p = players[mixer];
        if (format === 'coop') p.lives = Math.max(0, p.lives - 1);
        else cheer(mixer, 0, NASTY_BOOS);
        nasty = { deck: mixer, id: e.id, ...(e.detail ? { detail: e.detail } : {}), lives: p.lives, boos: p.boos };
        line = null;
        if (format === 'coop' && p.lives === 0) {
          end(mixer, 'lives');
          return;
        }
        if (format === 'battle' && p.boos >= BOO_LIMIT) {
          end(mixer, 'boos');
          return;
        }
        const old = last?.decks[other(mixer)];
        if (old?.playing) hands.park(mixer);
        else {
          // The old track ran out (or was stopped) with no mix: the coach plays this one in, and it picks next.
          hands.takeOver(mixer);
          nextTurn(other(mixer));
          return;
        }
        send(true);
      }
    },
  };
}

export type Battle = ReturnType<typeof createBattle>;
