import { altKey } from '../../ui/key-hints/modifier';
import { harmonicMatch } from '../../audio/key/key';
import { BAILS, BANDS, type Band, type BailId, type ComboId, type ModId, type Stars, type TrickId } from './catalog';
import { addTrick, bailHeat, HEAT_HOLD_BARS, landLine, lineTotal, restar, tierFor, type LineEntry, type Tier } from './scoring';
import {
  atEnd, audible, beatAt, beatSeconds, faderGain, KILLED, katWindowBeats, matched, offBeat, offPhrase, other, phaseGap, PHRASE_BEATS,
  playingBpm, tempoGap, WASH_BEATS, WASH_JUMP, biggestDrop, type ControlEvent, type DeckId, type DeckSnap, type Snapshot,
} from './signals';
import { HOLD_WORDS, inSync, LOCK_HOLD_BEATS, phaseMs, phaseWords, TIGHT_MS, recordWords, speedWords, unnudged } from './match-words';
import { AUDIBLE_GAIN, swapCounts, swapTurns, WASH_REST_SECONDS, washSpan, washStart } from './signals';

export type TrickEvent =
  /**
   * A line opened: `out` is playing out, `in` coming in. It banks once `out` has been quiet a bar. `solo`: a
   * Marsta! landing on its own (no transition), banked at once.
   */
  | { type: 'open'; out?: DeckId; in?: DeckId; solo?: true }
  /**
   * Tricks landed (with any combos they complete). `upgrade`: a trick already in the line earned another star;
   * `replaced`: line keys the new entries took the place of (a ★★★ Drop! that became a Dabbul Drop!).
   */
  | { type: 'trick'; entries: LineEntry[]; line: LineEntry[]; pending: number; upgrade?: boolean; replaced?: string[] }
  | { type: 'land'; line: LineEntry[]; total: number; heatGain: number; heat: number; tier: Tier; score: number }
  /** `detail`: what exactly went wrong, in plain words, when the engine can say (Minging!: speed or beats, by how much). */
  | { type: 'bail'; id: BailId; lost: number; heat: number; tier: Tier; detail?: string }
  /**
   * The line ended unbanked: `empty` when the old track left with no trick (it landed bare), else the new one, `back`,
   * went away again before the old one left (its tricks are dropped, no heat lost).
   */
  | { type: 'cancel'; empty?: boolean; back?: DeckId }
  | { type: 'heat'; heat: number; tier: Tier }
  /** Long tricks under way, for the progress bars: empty when none is. */
  | { type: 'progress'; items: Progress[] };

/** A long trick under way: how far it has got, and where each star is earned. */
export interface Progress {
  /** The trick's line key ("wosha:low"). */
  key: string;
  id: TrickId;
  band?: Band;
  /** How far, in `unit`s: beats (shown as bars) or chop cuts; `tip`: no bar, just the trick's name and its hint. */
  value: number;
  max: number;
  unit: 'beats' | 'cuts' | 'tip';
  /** Where each star is earned along the bar. */
  marks: { at: number; stars: Stars }[];
  /**
   * The coach's live helper line, what to do next ("Keep fading.", "Drop one Low.", "Deck B 0.4% too slow: tempo
   * slider right.", "60 ms late.").
   */
  hint?: string;
}

/** One band, for the Chop! helper ("Low down on the beat."). */
const BAND_ONE: Record<Band, string> = { low: 'Low', mid: 'Mid', high: 'High' };
/** Each band's key down (an Alt press snaps it to the bottom), for the Chop! helper's "Too slow" line. */
const BAND_KEY: Record<Band, string> = { low: 'N', mid: 'J', high: 'U' };

/** Speeds within 3%: close enough for the Marsta! matching guide. */
export const MARSTA_NEAR = 0.03;
/**
 * Minging!: kicks further apart than this (in beats, ~90 ms at 170 BPM) for a bar. Between 1/8 beat (a flam, no
 * Blenda!) and this, the Marsta! guide warns and says which nudge key closes the gap, with no bail.
 */
export const MINGING_BEATS = 1 / 4;

export interface TrickState {
  heat: number;
  tier: Tier;
  score: number;
  lines: number;
  /** The open line's entries, empty between lines. */
  line: LineEntry[];
}

// Thresholds, in the design doc's units.
const UP = -0.1; // an EQ band at or over this is "up"
const DOWN = -0.7; // at or under this, "down"
/** On the beat: within an eighth of a beat (Blenda!'s kicks, a timed trick's moment). */
export const ON_BEAT = 1 / 8;
const TIGHT = 1 / 16;
const PERFECT = 1 / 32;
const CUT_SECONDS = 0.15;
/** How far the old deck's heard level must fall in a Kat! cut (from the crossfader's middle it starts at 0.71). */
const KAT_DROP = 0.5;
/** A pause this long in a Kat! cut's fall ends the walk back: the fall began after it. */
const CUT_REST_SECONDS = 0.05;
const HISTORY_SECONDS = 40;
/** A deck heard within this long still counts as the outgoing one when the next comes in. */
const GRACE_SECONDS = 1;
const DEFAULT_BEAT = 0.5;
const REWIND_SECONDS = 1.5;
const NARSTY_LEVEL = 0.7;
/** Blenda! ★★: the blend held 3 bars. */
const BLEND_LONG_BEATS = 12;
/** Raida!: the shortest fade, and the length for ★★★. */
const RAIDA_BEATS = 4;
const RAIDA_FULL_BEATS = 8;
const NAFF_LEVEL = 0.02;
/** A stopped deck this close to its track's end (seconds) played out rather than being stopped. */
const END_SLACK = 0.25;
/** Naff!'s words when the room went quiet because the music ran out, with no line open. */
export const RAN_OUT_DETAIL = 'The track ran out. Bring the next one in before it ends.';
/**
 * After a deck starts or jumps, its playhead clock runs up to ~0.2 s off what is heard for a few
 * seconds while it eases onto the time-stretcher (measured in Chromium): its beats aren't judged
 * against the other deck's until then.
 */
export const CLOCK_SETTLE_SECONDS = 6;
/** A playhead move this far off what the tempo explains is a jump (cue, seek, scratch). */
export const JUMP_SECONDS = 0.25;

/** How far a beat position is from the nearest bar start (beat 1 of a bar), in beats. */
const offBar = (beats: number) => offBeat(beats / 4) * 4;
/** Whole beats deck `d`'s bars sit ahead of `o`'s (−1, 1, 2), 0 when bar starts line up, null without both grids. */
function barsApart(d: DeckSnap, o: DeckSnap): number | null {
  const x = beatAt(d);
  const y = beatAt(o);
  if (x === null || y === null) return null;
  const n = (((Math.round(x - y) % 4) + 4) % 4);
  return n === 3 ? -1 : n;
}
/** The Marsta! bar's line when the beats are locked but the bars aren't: ★★★ needs both decks' bar starts together. */
function barWords(d: DeckSnap, o: DeckSnap): string | undefined {
  const n = barsApart(d, o);
  if (!n) return undefined;
  const k = Math.abs(n);
  return `Bars ${k} beat${k === 1 ? '' : 's'} apart: ★★★ needs them in line.`;
}
/**
 * The Marsta! bar's live line while the hold builds: the kicks' gap in ms (or "Locked.") and, if apart, the bars.
 * The fix is on the record: a nudge would make it a sync.
 */
function holdWords(d: DeckSnap, o: DeckSnap, id: DeckId, beat: number, steady: boolean): string {
  return [recordWords(o, d, id, beat) ?? (steady ? 'Locked.' : HOLD_WORDS), barWords(d, o)].filter(Boolean).join(' ');
}
/** Timed tricks' star ladder: ★ on a beat, ★★ on a bar's first beat, ★★★ on a new 8-bar section. */
const ladder = (beats: number | null): Stars =>
  beats === null ? 1 : offPhrase(beats) <= ON_BEAT ? 3 : offBar(beats) <= ON_BEAT ? 2 : 1;
/** Accuracy stars: within 1/8, 1/16 or 1/32 of a beat. */
const accuracy = (gap: number): Stars => (gap <= PERFECT ? 3 : gap <= TIGHT ? 2 : 1);

type BandTimes = Record<Band, number | null>;
const bandTimes = (): BandTimes => ({ low: null, mid: null, high: null });

interface DeckTrack {
  audibleSince: number | null;
  lastAudible: number;
  lastLoad: number;
  lastSync: number;
  /** The tempo slider was moved by hand; the next snapshot checks whether it left the decks unmatched. */
  tempoMoved: boolean;
  /** Last time a hand tempo move left the decks unmatched: matching from here on is by ear. */
  lastOffMatch: number;
  /** EQ band went from up to down / down to up, and when; armed flags gate one crossing each. */
  downAt: BandTimes;
  upAt: BandTimes;
  lastUpAt: BandTimes;
  lastDownAt: BandTimes;
  /** Where the move that set `downAt` / `upAt` began: the band's last moment up (or down) before it crossed. */
  downFrom: BandTimes;
  upFrom: BandTimes;
  armedDown: Record<Band, boolean>;
  armedUp: Record<Band, boolean>;
  /** `ms`: how far off the nearest beat, signed (positive: late). */
  /** `slow`: down to the bottom from up in more than 150 ms but under a beat, a cut too slow to be a kill. */
  kills: Record<Band, { t: number; onBeat: boolean; off: number; ms: number; slow?: boolean }[]>;
  scratches: { t: number; delta: number }[];
  lastRewind: number;
  lastScratch: number;
  phraseCross: number | null;
  pendingDrop: { t: number; mods: ModId[]; stars: Stars } | null;
  pendingScratcha: number | null;
  /** Until then the deck's playhead clock is settling after a start or jump: its phase isn't judged. */
  settleUntil: number;
  /** Marsta!: since when this deck has played matched and on the other's beat, by hand (no Sync), fader up or not. */
  byEarSince: number | null;
  /** Tempo range while matched by ear (the slider held still), for Marsta! ★★★. */
  byEarTempo: { min: number; max: number } | null;
}

const newTrack = (): DeckTrack => ({
  audibleSince: null,
  lastAudible: -Infinity,
  lastLoad: -Infinity,
  lastSync: -Infinity,
  tempoMoved: false,
  lastOffMatch: -Infinity,
  downAt: bandTimes(),
  upAt: bandTimes(),
  lastUpAt: bandTimes(),
  lastDownAt: bandTimes(),
  downFrom: bandTimes(),
  upFrom: bandTimes(),
  armedDown: { low: true, mid: true, high: true },
  armedUp: { low: false, mid: false, high: false },
  kills: { low: [], mid: [], high: [] },
  scratches: [],
  lastRewind: -Infinity,
  lastScratch: -Infinity,
  phraseCross: null,
  pendingDrop: null,
  pendingScratcha: null,
  settleUntil: -Infinity,
  byEarSince: null,
  byEarTempo: null,
});

interface Line {
  out: DeckId;
  in: DeckId;
  start: number;
  entries: LineEntry[];
  awarded: Set<string>;
  outSilentSince: number | null;
  inSilentSince: number | null;
  noneSince: number | null;
  /** Beats in a row of the blend: both heard, matched, kicks in line, one Low down. */
  blendBeats: number;
  /** That blend began on a section start of the old track: it can earn ★★★ at 8 bars. */
  blendPhrase: boolean;
  /** Minging! was held off while a fade moved: the Raida! was with tracks not matched (★ at most). */
  fadeDrift: boolean;
  /** The progress bars last sent, to send only changes. */
  progressKey: string;
  driftSince: number | null;
  mudSince: number | null;
  loudSince: number | null;
  lastKat: number;
  pendingDabbul: number | null;
  dabbulAt: number;
  swopAt: Partial<Record<Band, number>>;
  blocked: Set<ComboId>;
}

/**
 * Watches the decks and the mixer over time and turns what the DJ does into tricks, lines,
 * bails and heat. Pure and clock-free: feed it `sample` snapshots and `note` control events.
 * Every detector reads control values, never which key or button moved them.
 */
export function createTrickEngine(onEvent: (e: TrickEvent) => void = () => {}) {
  const history: Snapshot[] = [];
  const decks: Record<DeckId, DeckTrack> = { A: newTrack(), B: newTrack() };
  let line: Line | null = null;
  let needSolo = false;
  let heat = 0;
  let score = 0;
  /** A lesson is running: tricks are still read (the coach scores the lesson on them), but nothing banks. */
  let practice = false;
  /** A lesson that keeps both basses up on purpose (Raida!, faders only): Rank! is not called. Practice only. */
  let mudOk = false;
  /** A lesson about Marsta! alone (Nico: it's just syncing by hand): in practice it lands on its own, no transition. */
  let soloOk = false;
  let lines = 0;
  let recent: string[][] = [];
  let lastLineEnd: number | null = null;
  /** A heard deck played to its end with no line open and nothing heard since: the room may be going quiet. */
  let ranOutAt: number | null = null;
  let deadSince: number | null = null;
  let cooledBars = 0;
  let last: Snapshot | null = null;
  /** The trick the coach has called (see `caller.ts`): the first one landed while it's set earns the boost. */
  let call: { id: TrickId; band?: Band } | null = null;
  /** Last progress sent while no line is open (Marsta!'s hold), so it's sent on a change only. */
  let freeProgressKey = '[]';
  /** Marsta! stars already banked for the decks' current match (0: none); cleared once they come apart. */
  let marstaBanked = 0;
  /** Last time either deck was nudged (, or .): a nudge counts as a sync for Marsta! (Dylan), so no Marsta! since. */
  let lastNudge = -Infinity;
  /** Since when the kicks have sat within `LOCK_MS`, speeds matched and no nudge held; null when they don't. */
  let lockSince: number | null = null;

  const beatOf = (s: Snapshot, id: DeckId) => beatSeconds(s.decks[id]) ?? beatSeconds(s.decks[other(id)]) ?? DEFAULT_BEAT;

  /** Snapshot at or just before `t`, from history. */
  function at(t: number): Snapshot | null {
    for (let i = history.length - 1; i >= 0; i--) if (history[i].t <= t) return history[i];
    return history[0] ?? null;
  }

  /** Modifiers for a trick whose key moment is now, timed on the reference deck's beat. */
  function modsFor(s: Snapshot, id: TrickId, ref: DeckId): ModId[] {
    const mods: ModId[] = [];
    const timed = ['swop', 'drop', 'kat', 'backwud', 'chop', 'scratcha', 'dabbul'].includes(id);
    const beats = beatAt(s.decks[ref]);
    if (timed && beats !== null) {
      if (offPhrase(beats) <= 1) mods.push('peng');
    }
    if (harmonicMatch(s.decks.A.key, s.decks.B.key)) mods.push('mint');
    return mods;
  }

  function award(s: Snapshot, id: TrickId, band?: Band, mods?: ModId[], stars?: Stars, replace?: string) {
    if (!line) return;
    const called = call !== null && call.id === id && (!call.band || call.band === band);
    if (called) call = null;
    const replaced = replace !== undefined && line.entries.some((e) => e.key === replace) ? [replace] : undefined;
    if (replaced) line.entries = line.entries.filter((e) => e.key !== replace);
    const entries = addTrick(line.entries, id, band, mods ?? modsFor(s, id, line.out), line.blocked, called, stars);
    line.entries.push(...entries);
    onEvent({ type: 'trick', entries, line: [...line.entries], pending: lineTotal(line.entries, heat), ...(replaced ? { replaced } : {}) });
  }
  const once = (s: Snapshot, key: string, id: TrickId, band?: Band, mods?: ModId[], stars?: Stars) => {
    if (!line || line.awarded.has(key)) return;
    line.awarded.add(key);
    award(s, id, band, mods, stars);
  };
  /** A trick already in the line earned more stars (the first entry with that key; repeats keep theirs). */
  function upgrade(key: string, stars: Stars) {
    if (!line) return;
    const i = line.entries.findIndex((e) => e.key === key);
    const e = line.entries[i];
    if (i < 0 || !e.stars || e.stars >= stars) return;
    line.entries[i] = restar(e, stars);
    onEvent({ type: 'trick', entries: [line.entries[i]], line: [...line.entries], pending: lineTotal(line.entries, heat), upgrade: true });
  }

  const newLine = (s: Snapshot, out: DeckId, incoming: DeckId): Line => ({
    out, in: incoming, start: s.t, entries: [], awarded: new Set(),
    outSilentSince: null, inSilentSince: null, noneSince: null,
    blendBeats: 0, blendPhrase: false, fadeDrift: false, progressKey: '[]', driftSince: null, mudSince: null, loudSince: null, lastKat: -Infinity,
    pendingDabbul: null, dabbulAt: -Infinity, swopAt: {}, blocked: new Set(),
  });

  function open(s: Snapshot, out: DeckId, incoming: DeckId) {
    line = newLine(s, out, incoming);
    onEvent({ type: 'open', out, in: incoming });
    freeProgressKey = '';
    // A match held when the deck comes in, not banked on its own yet (it lands at its bar, so rarely).
    if (byEar(s, incoming) && !marstaBanked) {
      const stars = marstaStars(s, incoming);
      once(s, 'marsta', 'marsta', undefined, undefined, stars);
      marstaBanked = stars;
    }
    const drop = decks[incoming].pendingDrop;
    if (drop && s.t - drop.t <= 0.5) once(s, 'drop', 'drop', undefined, drop.mods, drop.stars);
    decks[incoming].pendingDrop = null;
  }

  /**
   * Marsta!: the deck was matched by hand, speed and beats, and held there for a bar: no Sync and no nudge on either
   * deck since it loaded or since its tempo was last moved off the match (a nudge lines the kicks up for you, so it
   * counts as synced; the kicks go in line on the record or by starting on the beat). Judged while both play, the
   * new deck's fader up or down (lining it up in the headphones counts).
   */
  const MARSTA_BEATS = LOCK_HOLD_BEATS;
  function trackByEar(s: Snapshot) {
    for (const id of ['A', 'B'] as const) {
      const tr = decks[id];
      const d = s.decks[id];
      const o = s.decks[other(id)];
      const settled = s.t >= tr.settleUntil && s.t >= decks[other(id)].settleUntil;
      // Synced by the app's one rule (`inSync`: speeds within 0.1%, kicks within ±20 ms), by hand.
      const ok = byHand(id) && settled && inSync(o, d, beatSeconds(unnudged(o)) ?? beatOf(s, id));
      tr.byEarSince = ok ? (tr.byEarSince ?? s.t) : null;
      tr.byEarTempo = ok
        ? { min: Math.min(tr.byEarTempo?.min ?? d.tempo, d.tempo), max: Math.max(tr.byEarTempo?.max ?? d.tempo, d.tempo) }
        : null;
    }
    // A banked match counts again only once the decks come apart: speeds off the match (the slider, not a held
    // nudge), the kicks over a quarter beat apart, a deck stopped or reloaded.
    const a = s.decks.A;
    const b = s.decks.B;
    const settled = s.t >= decks.A.settleUntil && s.t >= decks.B.settleUntil;
    const gap = settled ? phaseGap(a, b) : null;
    if (!a.playing || !b.playing || !matched(unnudged(a), unnudged(b)) || (gap !== null && gap > MINGING_BEATS)) marstaBanked = 0;
  }

  /**
   * Marsta! lands on its own once the match has held its bar, with no line open (in the headphones, or both decks
   * up): it's about getting the match right, not the transition. Stars still to come (★★★: 4 bars, slider still) land
   * as an upgrade worth the difference.
   */
  function soloMarsta(s: Snapshot) {
    if (line) return;
    const cued = cueing(s);
    const id = cued && byEar(s, cued) ? cued : (['A', 'B'] as const).find((x) => byEar(s, x));
    if (!id) return;
    const stars = marstaStars(s, id);
    if (stars <= marstaBanked) return;
    const before = marstaBanked;
    const out = other(id);
    line = newLine(s, out, id);
    onEvent({ type: 'open', out, in: id, solo: true });
    const called = call !== null && call.id === 'marsta';
    if (called) call = null;
    const [entry] = addTrick([], 'marsta', undefined, modsFor(s, 'marsta', out), new Set(), called, stars);
    if (before) entry.points -= restar(entry, before as Stars).points;
    line.entries.push(entry);
    line.awarded.add('marsta');
    onEvent({ type: 'trick', entries: [entry], line: [entry], pending: lineTotal(line.entries, heat), ...(before ? { upgrade: true } : {}) });
    marstaBanked = stars;
    land(s);
    freeProgressKey = '';
  }
  /** Marsta! stars now (★ is synced, ±20 ms): ★★ kicks within `TIGHT_MS` (10 ms); ★★★ that, bars lined up, held 4 bars, slider still. */
  function marstaStars(s: Snapshot, id: DeckId): Stars {
    const d = s.decks[id];
    const o = s.decks[other(id)];
    const ms = phaseMs(o, d, beatSeconds(unnudged(o)) ?? beatOf(s, id));
    const tr = decks[id];
    if (ms === null || ms > TIGHT_MS || tr.byEarSince === null) return 1;
    const still = tr.byEarTempo !== null && tr.byEarTempo.max - tr.byEarTempo.min < 0.01;
    // ★★★ also needs the bars lined up, not just the kicks (Nico): a beat out is kick on kick but bar against bar.
    if (still && barsApart(d, o) === 0 && s.t - tr.byEarSince >= 16 * beatOf(s, id)) return 3;
    return 2;
  }
  /**
   * The kicks' lock, held: `inSync` (within `LOCK_MS`, speeds `STEADY`, no nudge held on either deck). One reading isn't
   * enough (Nico: a nudge or a push sweeping past the spot went "Synced!"): `lockHeld` needs it held `LOCK_HOLD_BEATS`.
   */
  function trackLock(s: Snapshot) {
    const { A: a, B: b } = s.decks;
    const beat = beatSeconds(a) ?? beatSeconds(b);
    const on = beat !== null && inSync(a, b, beat);
    lockSince = on ? (lockSince ?? s.t) : null;
  }
  const lockHeld = (s: Snapshot) => lockSince !== null && s.t - lockSince >= LOCK_HOLD_BEATS * beatOf(s, 'A') - 1e-6;

  /**
   * The Marsta! matching guide: both decks play, speeds within 3%, not locked yet (or drifted apart again). Says
   * which way to go: the speed gap and the slider's way, else the kicks' gap in ms and the nudge key (judged without
   * a held nudge, so it reads live while the DJ nudges). Shown after a Sync too (the kicks still need lining up),
   * though only a match by hand scores Marsta!. Null when far off or locked.
   */
  function marstaNear(s: Snapshot, id: DeckId): Progress | null {
    const tr = decks[id];
    const d = s.decks[id];
    const o = s.decks[other(id)];
    if (tr.byEarSince !== null || !d.playing || !o.playing) return null;
    const gap = tempoGap(unnudged(o), unnudged(d));
    if (gap === null || gap > MARSTA_NEAR) return null;
    const settled = s.t >= tr.settleUntil && s.t >= decks[other(id)].settleUntil;
    // Down to LOCK_MS (20 ms), so the guide stays through the last touches; under that, say it's locked, and if a
    // Sync or a nudge since the match means it can't score, say it's synced (the bar would never fill). Still in
    // the running, the fix is on the record; once synced anyway, the nudge keys.
    const hand = byHand(id);
    const beat = beatSeconds(unnudged(o)) ?? beatOf(s, id);
    const locked = !lockHeld(s) ? HOLD_WORDS : hand ? 'Locked.' : lastNudge > Math.max(decks.A.lastSync, decks.B.lastSync) ? 'Synced! Nudged: no Marsta.' : 'Synced! No Marsta.';
    const hint = speedWords(o, d, id) ??
      (settled ? (hand ? recordWords : phaseWords)(o, d, id, beat) ?? locked : null);
    if (!hint) return null;
    return { key: 'marsta', id: 'marsta', value: 0, max: MARSTA_BEATS, unit: 'beats', marks: [{ at: MARSTA_BEATS, stars: 1 }], hint };
  }
  /** The deck to line up with no line open: the one the room doesn't hear while the other plays out. */
  function cueing(s: Snapshot): DeckId | null {
    const a = audible(s, 'A');
    const b = audible(s, 'B');
    return a === b ? null : a ? 'B' : 'A';
  }

  /** A helper with no bar: the trick's name and what to do now. */
  const tip = (id: TrickId, hint: string, band?: Band): Progress =>
    ({ key: band ? `${id}:${band}:tip` : `${id}:tip`, id, ...(band ? { band } : {}), value: 0, max: 1, unit: 'tip', marks: [], hint });

  /** No Sync and no nudge on either deck since this deck's match began: it can still score Marsta!. */
  function byHand(id: DeckId): boolean {
    const tr = decks[id];
    const since = Math.max(tr.lastLoad, tr.lastOffMatch);
    return since > -Infinity && decks.A.lastSync < since && decks.B.lastSync < since && lastNudge < since;
  }
  function byEar(s: Snapshot, id: DeckId): boolean {
    const since = decks[id].byEarSince;
    return since !== null && s.t - since >= MARSTA_BEATS * beatOf(s, id);
  }

  function close() {
    lastLineEnd = last?.t ?? lastLineEnd;
    cooledBars = 0;
    line = null;
    needSolo = true;
  }

  function land(s: Snapshot) {
    if (!line) return;
    if (!line.entries.length) {
      close();
      onEvent({ type: 'cancel', empty: true });
      return;
    }
    const entries = line.entries;
    const result = landLine(entries, heat, recent);
    if (!practice) {
      heat = result.heat;
      score += result.total;
      lines += 1;
      recent = [[...new Set(entries.map((e) => e.key))], ...recent].slice(0, 3);
    }
    close();
    lastLineEnd = s.t;
    onEvent({ type: 'land', line: entries, total: result.total, heatGain: result.heatGain, heat, tier: tierFor(heat), score });
  }

  function bail(s: Snapshot, id: BailId, detail?: string) {
    if (!line) return;
    const lost = lineTotal(line.entries, heat);
    if (!practice) heat = bailHeat(heat);
    ranOutAt = null;
    close();
    lastLineEnd = s.t;
    onEvent({ type: 'bail', id, lost, heat, tier: tierFor(heat), ...(detail ? { detail } : {}) });
  }

  /** EQ band crossings and kills, tracked for both decks all the time. */
  function trackBands(s: Snapshot, prev: Snapshot | null) {
    for (const id of ['A', 'B'] as const) {
      const d = s.decks[id];
      const tr = decks[id];
      for (const band of BANDS) {
        const v = d.eq[band];
        if (v >= UP) {
          if (tr.armedUp[band]) {
            tr.upAt[band] = s.t;
            tr.upFrom[band] = tr.lastDownAt[band] ?? s.t;
          }
          tr.lastUpAt[band] = s.t;
          tr.armedUp[band] = false;
          tr.armedDown[band] = true;
        }
        if (v <= DOWN) {
          if (tr.armedDown[band]) {
            tr.downAt[band] = s.t;
            tr.downFrom[band] = tr.lastUpAt[band] ?? s.t;
          }
          tr.lastDownAt[band] = s.t;
          tr.armedDown[band] = false;
          tr.armedUp[band] = true;
        }
        // A kill: the band reaches the bottom within 150 ms, however it got there.
        const before = at(s.t - CUT_SECONDS);
        if (prev && v <= KILLED && prev.decks[id].eq[band] > KILLED && before && Math.max(...history
          .filter((h) => h.t >= before.t).map((h) => h.decks[id].eq[band])) >= -0.3) {
          // Timed when the knob got there, not at this sample (up to 1/30 s later): between the two samples, or
          // halfway for a jump (an Alt snap or a fast flick) made somewhere in between.
          const pv = prev.decks[id].eq[band];
          const f = pv >= -0.3 ? 0.5 : (pv - KILLED) / (pv - v);
          const back = (1 - f) * (s.t - prev.t);
          const secs = beatSeconds(d) ?? beatSeconds(s.decks[other(id)]) ?? DEFAULT_BEAT;
          const sampled = beatAt(d) ?? beatAt(s.decks[other(id)]);
          const beats = sampled === null ? null : sampled - (d.playing ? back / secs : 0);
          const off = beats === null ? 1 : offBeat(beats);
          const ms = beats === null ? 0 : Math.round((beats - Math.round(beats)) * secs * 1000);
          // On a heard beat: Kat!'s window, ±80 ms (1/8 beat on slow tracks); 1/8 beat alone is ±45 ms at 168 BPM.
          tr.kills[band].push({ t: s.t, onBeat: off <= katWindowBeats(secs), off, ms });
        } else if (prev && v <= KILLED && prev.decks[id].eq[band] > KILLED) {
          // Down from up, but slower than a kill (a glide, a scroll, a slow drag) and under a beat (longer is a
          // wash): never a Chop! cut, kept only so its helper can say why (Nico: a slow cut showed nothing).
          const secs = beatSeconds(d) ?? beatSeconds(s.decks[other(id)]) ?? DEFAULT_BEAT;
          if (history.some((h) => h.t >= s.t - secs && h.decks[id].eq[band] >= -0.3)) {
            tr.kills[band].push({ t: s.t, onBeat: false, off: 1, ms: 0, slow: true });
          }
        }
        tr.kills[band] = tr.kills[band].filter((k) => s.t - k.t < 16);
      }
      // Phrase starts, for the double drop.
      const beats = beatAt(d);
      const prevBeats = prev ? beatAt(prev.decks[id]) : null;
      if (d.playing && beats !== null && prevBeats !== null && beats > prevBeats && beats - prevBeats < 2 &&
        Math.floor(beats / PHRASE_BEATS) > Math.floor(prevBeats / PHRASE_BEATS)) {
        tr.phraseCross = s.t;
      }
      // Started from a cue on a phrase start: that counts as crossing it.
      if (d.playing && prev && !prev.decks[id].playing && beats !== null && offPhrase(beats) <= ON_BEAT) tr.phraseCross = s.t;
    }
  }

  function detect(s: Snapshot) {
    if (!line) return;
    const L = line;
    const out = s.decks[L.out];
    const inc = s.decks[L.in];
    const beat = beatOf(s, L.in);
    const both = audible(s, L.out) && audible(s, L.in);

    // Marsta!: lined up by hand during the line (once its clock settled after the drop-in).
    if (byEar(s, L.in)) {
      const stars = marstaStars(s, L.in);
      if (!L.awarded.has('marsta')) {
        if (!marstaBanked) {
          once(s, 'marsta', 'marsta', undefined, undefined, stars);
          marstaBanked = stars;
        }
      } else {
        upgrade('marsta', stars);
        marstaBanked = Math.max(marstaBanked, stars);
      }
    }

    // Swop!: out's band goes down and in's comes up, each in one quick turn, the second starting within a beat of
    // the first one ending (one hand on a mouse turns one knob, then the other), both heard as it starts, and the
    // two bands never both sat above −0.3 for more than a beat on the way.
    for (const band of BANDS) {
      const down = decks[L.out].downAt[band];
      const up = decks[L.in].upAt[band];
      if (down === null || up === null || L.awarded.has(`swop:${band}`)) continue;
      const turns = swapTurns(decks[L.out].downFrom[band] ?? down, down, decks[L.in].upFrom[band] ?? up, up);
      // Both heard as the swap starts: swapping the last of out's lows and mids leaves out silent after it.
      const pre = at(Math.min(down, up) - 1e-3);
      const heard = both || (pre !== null && pre.t < Math.min(down, up) && audible(pre, L.out) && audible(pre, L.in) && audible(s, L.in));
      if (down >= L.start - beat && up >= L.start - beat && swapCounts(turns, beat) && heard && !overlapped(L, band, beat)) {
        L.swopAt[band] = Math.max(down, up);
        // Trippul Swop!: the three band swaps at least 4 beats apart. Swaps on beats a bar apart can read a
        // few ms under 4 beats (each is judged within ON_BEAT of its beat), so the gap gets that much slack.
        const times = BANDS.map((b) => L.swopAt[b]).filter((t): t is number => t !== undefined).sort((a, b) => a - b);
        const gap = (4 - ON_BEAT) * beat;
        if (times.length === 3 && (times[1] - times[0] < gap || times[2] - times[1] < gap)) L.blocked.add('trippul');
        const swapAt = at(L.swopAt[band]!);
        const beats = swapAt ? beatAt(swapAt.decks[L.out]) : null;
        const stars: Stars = beats === null || offBeat(beats) > ON_BEAT ? 1 : offBar(beats) <= ON_BEAT ? 3 : 2;
        once(s, `swop:${band}`, 'swop', band, undefined, stars);
      }
    }

    // Wosha!: one band of out turned from up to the bottom over 8 beats or more, steadily (the whole turn).
    for (const band of BANDS) {
      const down = decks[L.out].downAt[band];
      if (down === null || down < L.start || line.awarded.has(`wosha:${band}`)) continue;
      const wash = washSpan(history.map((h) => ({ t: h.t, v: h.decks[L.out].eq[band] })), beat);
      // Two samples (1/15 s) of slack: the turn is only seen 30 times a second, and the knob's 0.01 steps show the
      // bottom half a step early (one U / N tap glides Flat to the bottom in 8 s, exactly 4 bars at 120 BPM, and
      // read 7.96 s).
      const took = wash ? wash.to - wash.from + 2 / 30 : 0;
      if (!wash || wash.to < down || took < WASH_BEATS * beat) continue;
      // Still turning past the kill point (a glide or a hand on its way to the bottom): judge the whole turn once
      // it stops, at the knob's end or at rest.
      const v = s.decks[L.out].eq[band];
      if (v > -0.999 && s.t - wash.to <= WASH_REST_SECONDS) continue;
      const bars = took / (4 * beat);
      if (steady(L.out, band, wash.from, wash.to, beat)) {
        once(s, `wosha:${band}`, 'wosha', band, undefined, bars >= 8 ? 3 : bars >= 4 ? 2 : 1);
      }
    }

    // Chop!: one band of either deck killed and back four times in two bars, each kill on a beat.
    for (const band of BANDS) {
      const kills = decks[chopDeck(L, band)].kills[band].filter((k) => k.onBeat && k.t >= L.start - 8 * beat && s.t - k.t <= 8 * beat);
      const tight = (n: number) => kills.length >= n && kills.slice(-n).every((k) => k.off <= TIGHT);
      const four = tight(4) ? 2 : 1;
      if (kills.length >= 4) once(s, `chop:${band}`, 'chop', band, undefined, four);
      // ★★★: 8 tight cuts in 4 bars.
      const long = decks[chopDeck(L, band)].kills[band].filter((k) => k.onBeat && k.t >= L.start - 16 * beat && s.t - k.t <= 16 * beat);
      if (long.length >= 8 && long.slice(-8).every((k) => k.off <= TIGHT)) upgrade(`chop:${band}`, 3);
      else if (four === 2) upgrade(`chop:${band}`, 2);
    }

    // Kat!: the old deck cut out in under 150 ms (from where its fall began to silent), on the beat, with the new one heard after it: by the crossfader
    // (from either end or the middle) or the old deck's fader. Bringing the new deck in at the same time is up to
    // the DJ; slamming it in while the old one plays on is no cut.
    const level = (h: Snapshot) => faderGain(h, L.out);
    // Where the old deck's fall began: walk back while it was louder the sample before, through pauses under
    // 50 ms (a quick mouse flick moves in steps, each sampled right before and after), to the last rest.
    let top = history.length - 1;
    for (let j = top; j > 0; j--) {
      const a = level(history[j - 1]);
      const b = level(history[j]);
      if (a > b + 1e-9) top = j - 1;
      else if (Math.abs(a - b) > 1e-9 || history[top].t - history[j - 1].t >= CUT_REST_SECONDS) break;
    }
    const before = history[top];
    if (before && level(s) < AUDIBLE_GAIN && s.t - before.t <= CUT_SECONDS && s.t - L.lastKat > 4 * CUT_SECONDS && matched(out, inc)) {
      const outFrom = level(before);
      const cut = outFrom - level(s) >= KAT_DROP && audible(s, L.in);
      // Timed where the old deck went: the moment its level fell through half of where it was, read between the
      // two samples either side of it.
      const half = outFrom / 2;
      const i = history.findIndex((h) => h.t >= before.t && level(h) < half);
      const swap = history[i] ?? s;
      const pre = i > 0 ? history[i - 1] : null;
      const swapBeats = beatAt(swap.decks[L.out]);
      let beats = swapBeats;
      if (pre && swapBeats !== null && level(pre) >= half) {
        const f = (level(pre) - half) / (level(pre) - level(swap));
        const back = (1 - f) * (swap.t - pre.t);
        beats = swapBeats - back / (beatSeconds(swap.decks[L.out]) ?? DEFAULT_BEAT);
      }
      const window = katWindowBeats(beatSeconds(swap.decks[L.out]) ?? DEFAULT_BEAT);
      if (cut && beats !== null && offBeat(beats) <= window) {
        L.lastKat = s.t;
        // How long the cut took: from the last moment the old deck was still at its level to the first it was gone.
        const span = history.filter((h) => h.t >= before.t);
        const startAt = [...span].reverse().find((h) => level(h) >= outFrom - 0.1 && h.t <= swap.t)?.t ?? before.t;
        const endAt = span.find((h) => level(h) < AUDIBLE_GAIN && h.t >= swap.t)?.t ?? s.t;
        const took = endAt - startAt;
        const off = offBeat(beats);
        const stars: Stars = took <= 0.06 && off <= PERFECT ? 3 : took <= 0.1 && off <= TIGHT ? 2 : 1;
        award(s, 'kat', undefined, modsFor(s, 'kat', L.out), stars);
      }
    }

    // Blenda!: both heard and synced by the app's one rule (`inSync`: speeds within 0.1%, kicks within ±20 ms, no nudge
    // held), one Low down (Nico: two basses clash, so the blend is with one out). ★ held a bar, ★★ 3 bars, ★★★ a phrase blend: started on an 8-bar section start of the old
    // track and held the whole 8 bars.
    const gap = phaseGap(out, inc);
    const bassDown = out.eq.low <= DOWN || inc.eq.low <= DOWN;
    if (both && bassDown && inSync(out, inc, beatSeconds(unnudged(out)) ?? beat)) {
      const prev = last;
      const step = prev ? (s.t - prev.t) / beat : 0;
      if (L.blendBeats === 0) {
        // Where the blend began: on a section start (within a beat) of the track playing out, for ★★★.
        const from = beatAt(out);
        L.blendPhrase = from !== null && offPhrase(from) <= 1;
      }
      L.blendBeats += step;
      const stars: Stars = L.blendPhrase && L.blendBeats >= PHRASE_BEATS ? 3 : L.blendBeats >= BLEND_LONG_BEATS ? 2 : 1;
      if (L.blendBeats >= 4) {
        if (!L.awarded.has('blenda')) once(s, 'blenda', 'blenda', undefined, undefined, stars);
        else upgrade('blenda', stars);
      }
    } else if (!both || !bassDown) {
      // A kick flam or a speed touch only pauses the count; the blend ends when a deck goes or both basses are up.
      L.blendBeats = 0;
      L.blendPhrase = false;
    }

    // Scratcha!: in was scratched in with its fader open, let go, and two beats later sits on out's beat.
    const scratched = decks[L.in].pendingScratcha;
    if (scratched !== null && s.t - scratched >= 2 * beat) {
      decks[L.in].pendingScratcha = null;
      if (inc.playing && matched(out, inc) && gap !== null && gap <= ON_BEAT) {
        once(s, 'scratcha', 'scratcha', undefined, modsFor(s, 'scratcha', L.out), accuracy(gap));
      }
    }

    // Dabbul Drop!: both decks start a phrase within an eighth of a beat, then play a bar together, basses up.
    const crossA = decks.A.phraseCross;
    const crossB = decks.B.phraseCross;
    // A deck dropped right on the other's phrase start opens the line a moment after that deck crossed it.
    const from = L.start - ON_BEAT * beat - 1e-6;
    if (L.pendingDabbul === null && crossA !== null && crossB !== null && crossA >= from && crossB >= from &&
      Math.abs(crossA - crossB) <= ON_BEAT * beat) {
      L.pendingDabbul = Math.max(crossA, crossB);
    }
    if (L.pendingDabbul !== null && s.t - L.pendingDabbul >= 4 * beat) {
      const ok = both && out.eq.low >= UP && inc.eq.low >= UP && s.level < NARSTY_LEVEL;
      if (ok) {
        if (!L.awarded.has('dabbul')) {
          L.awarded.add('dabbul');
          // A ★★★ Drop! that kept both basses up a bar becomes the Dabbul Drop!: it takes the Drop!'s place.
          award(s, 'dabbul', undefined, modsFor(s, 'dabbul', L.out), undefined, 'drop');
        }
        L.dabbulAt = s.t;
      }
      L.pendingDabbul = -Infinity; // one try per line
    }
  }

  /**
   * With no line open, Marsta!'s hold still shows while it builds (matching in the headphones), toward the bar
   * that earns it; it scores when that deck comes in.
   */
  function freeProgress(s: Snapshot) {
    const items: Progress[] = [];
    // The deck being cued first: its hold is the one that scores when it comes in (the playing-out deck's own
    // "hold" is the same match seen from the other side).
    const cued = cueing(s);
    for (const id of cued ? [cued] : (['A', 'B'] as const)) {
      const since = decks[id].byEarSince;
      if (since === null || items.length) continue;
      const o = s.decks[other(id)];
      // Once banked, the guide goes on with the kicks' gap alone ("Locked." once in): a ★ can land with them 1/8 beat
      // apart, and the sync status ("Syncing…" / "Synced!") keeps helping until they're locked.
      if (marstaBanked) {
        const beat = beatSeconds(unnudged(o)) ?? beatOf(s, id);
        const hint = recordWords(o, s.decks[id], id, beat) ?? (lockHeld(s) ? 'Locked.' : HOLD_WORDS);
        items.push({ key: 'marsta', id: 'marsta', value: 0, max: MARSTA_BEATS, unit: 'beats', marks: [{ at: MARSTA_BEATS, stars: 1 }], hint });
        continue;
      }
      // Building toward its bar (it lands there and goes).
      const value = Math.min(MARSTA_BEATS, (s.t - since) / beatOf(s, id));
      const hint = holdWords(s.decks[id], o, id, beatSeconds(unnudged(o)) ?? beatOf(s, id), lockHeld(s));
      items.push({ key: 'marsta', id: 'marsta', value, max: MARSTA_BEATS, unit: 'beats', marks: [{ at: MARSTA_BEATS, stars: 1 }], hint });
    }
    // Banked short of ★★★: no standing tip (Nico: it never went away). The landed card says the next star once.
    // Close but not lined up yet: say which way to go, for the deck being cued while the other plays out.
    const id = cueing(s);
    // The matching guide: for the deck being cued, or with both heard (after a bail) the one loaded last.
    const guide = id ?? (audible(s, 'A') && audible(s, 'B') ? (decks.A.lastLoad > decks.B.lastLoad ? 'A' : 'B') : null);
    if (!items.length && guide) {
      const near = marstaNear(s, guide);
      if (near) items.push(near);
    }
    const key = JSON.stringify(items.map((p) => [p.key, Math.floor(p.value * 4), p.hint]));
    if (key === freeProgressKey) return;
    freeProgressKey = key;
    onEvent({ type: 'progress', items });
  }

  /**
   * Long tricks under way, for the progress bars: Raida! once the faders start handing over, Blenda! while the
   * blend holds, Wosha! while a band rolls down, Chop! once the cuts start, Marsta! while the by-ear match holds.
   * Each goes once it reaches ★★★ (or stops).
   */
  function progress(s: Snapshot) {
    if (!line) return;
    const L = line;
    const beat = beatOf(s, L.in);
    const starsOf = (key: string) => L.entries.find((e) => e.key === key)?.stars ?? 0;
    const items: Progress[] = [];
    const span = history.filter((h) => h.t >= L.start);
    // Raida!: the out fader came down (or in's went up) since the line opened, cleanly, and out is still heard, and
    // it's still moving: a fade parked halfway (a blend at the crossfader's middle) isn't a ride under way, so its bar
    // goes rather than sit full (it comes back, timed from the fade's start, once the ride goes on).
    if (span.length > 1 && !L.awarded.has('raida') && audible(s, L.out) && clean(span, L) && fadeMoving(s, L, beat)) {
      const outMax = Math.max(...span.map((h) => faderGain(h, L.out)));
      if (outMax - faderGain(s, L.out) >= 0.05) {
        // No helper line (Nico): the bar and its star ticks say it.
        items.push({
          key: 'raida', id: 'raida', value: (s.t - fadeFrom(span, L)) / beat, max: RAIDA_FULL_BEATS, unit: 'beats',
          marks: [{ at: RAIDA_BEATS, stars: L.fadeDrift ? 1 : 2 }, { at: RAIDA_FULL_BEATS, stars: 3 }],
        });
      }
    }
    // Blenda!: a bar together with one Low down (★), 3 bars (★★), and a phrase blend's 8 bars (★★★) when it began on
    // a section start. No helper line (Nico): the bar and its star ticks say it.
    if (L.blendBeats > 0 && starsOf('blenda') < 3) {
      const marks: Progress['marks'] = [{ at: 4, stars: 1 }, { at: BLEND_LONG_BEATS, stars: 2 }];
      if (L.blendPhrase) marks.push({ at: PHRASE_BEATS, stars: 3 });
      items.push({
        key: 'blenda', id: 'blenda', value: L.blendBeats, max: marks.at(-1)!.at, unit: 'beats', marks,
      });
    }
    for (const band of BANDS) {
      // Wosha!: out's band on its way down, steadily, from where it was last up.
      const v = s.decks[L.out].eq[band];
      const from = washStart(history.map((h) => ({ t: h.t, v: h.decks[L.out].eq[band] })));
      // Only while the knob turns down (in the last 2 beats): one left part way down isn't a wash under way, and as
      // its turn ages out of the history the tail of a quick turn alone can read smooth (a Wosha! bar flashing up).
      const turning = (at(s.t - 2 * beat)?.decks[L.out].eq[band] ?? v) - v > 0.005;
      if (turning && v < UP - 0.05 && v > KILLED && from !== null && from >= L.start - 32 * beat && !L.awarded.has(`wosha:${band}`)) {
        const value = (s.t - from) / beat;
        const smooth = steady(L.out, band, from, s.t, beat);
        // Too fast: said only mid-turn while it still moves, and only after 2 beats of a steady wash (a quick Low
        // down for a Blenda! or a Swop! is no wash: no bar telling the DJ to turn it back up).
        const ago = at(s.t - beat);
        const washing = value >= 3 && steady(L.out, band, from, s.t - beat, beat);
        const moving = washing && ago !== null && ago.decks[L.out].eq[band] - v > 0.02;
        const hint = !smooth
          ? 'Too fast: turn it back up.'
          : value < WASH_BEATS ? 'Slowly, all the way down.' : 'Bottom now for ★, or slower for more.';
        // Not in the turn's first beat: every quick Low drop starts looking like a wash for a sample or two.
        if (value >= 1 && (smooth || (moving && v > DOWN))) {
          items.push({
            key: `wosha:${band}`, id: 'wosha', band, value, max: 32, unit: 'beats',
            marks: [{ at: WASH_BEATS, stars: 1 }, { at: 16, stars: 2 }, { at: 32, stars: 3 }], hint,
          });
        }
      }
      // Chop!: cuts on the beat so far, and how far off the last one was when it missed.
      const recent = decks[chopDeck(L, band)].kills[band].filter((k) => k.t >= L.start - 16 * beat && s.t - k.t <= 4 * beat);
      const kills = recent.filter((k) => k.onBeat);
      const lastKill = recent.at(-1);
      if (lastKill && (kills.length || recent.length >= 2) && starsOf(`chop:${band}`) < 3) {
        const hint = lastKill.slow
          ? `Too slow: snap it (${altKey(BAND_KEY[band])}).`
          : !lastKill.onBeat
          ? `${Math.abs(lastKill.ms)} ms ${lastKill.ms > 0 ? 'late' : 'early'}.`
          : kills.length < 4 ? `${BAND_ONE[band]} down on the beat.` : 'Keep cutting for ★★★.';
        items.push({
          key: `chop:${band}`, id: 'chop', band, value: Math.min(8, kills.length), max: 8, unit: 'cuts',
          marks: [{ at: 4, stars: 1 }, { at: 8, stars: 3 }], hint,
        });
      }
    }
    // Marsta!: the by-ear match held, toward a bar (★) and 4 bars (★★★).
    const since = decks[L.in].byEarSince;
    if (since !== null && starsOf('marsta') < 3) {
      items.push({
        key: 'marsta', id: 'marsta', value: (s.t - since) / beat, max: 16, unit: 'beats',
        marks: [{ at: MARSTA_BEATS, stars: 1 }, { at: 16, stars: 3 }],
        hint: holdWords(s.decks[L.in], s.decks[L.out], L.in, beatSeconds(unnudged(s.decks[L.out])) ?? beat, lockHeld(s)),
      });
    } else {
      // Not locked, or drifted apart again after landing it: the guide says which way.
      const near = marstaNear(s, L.in);
      if (near) items.push(near);
    }
    // No Drop!, Kat! or Swop! tips (Nico): a one-line tip only helps a trick the DJ has started, never a setup.
    // Backwud!: the old deck was just spun back: it has to go quiet within 2 beats.
    if (!L.awarded.has('backwud') && audible(s, L.out) && s.t - decks[L.out].lastRewind <= 2 * beat) {
      items.push(tip('backwud', `Cut deck ${L.out} within 2 beats.`));
    }
    // Scratcha!: the new deck under the hand with its fader open.
    if (!L.awarded.has('scratcha') && s.t - decks[L.in].lastScratch <= 0.3 && decks[L.in].lastRewind < decks[L.in].lastScratch - 1 &&
      faderGain(s, L.in) > 0.06) {
      items.push(tip('scratcha', 'Let go when the playhead turns blue.'));
    }
    // Send on a change of a quarter beat (or a cut, or the hint's words), not every sample.
    const key = JSON.stringify(items.map((p) => [p.key, Math.floor(p.value * 4), p.marks.map((m) => m.stars), p.hint]));
    if (key === L.progressKey) return;
    L.progressKey = key;
    onEvent({ type: 'progress', items });
  }

  /**
   * Whether out's and in's band both sat above −0.3 for more than a beat since the line opened (or since a double
   * drop landed: its bar of two basses is the trick, so a bass swap after it, Dabbul Trabbul!, still counts).
   */
  function overlapped(L: Line, band: Band, beat: number): boolean {
    let since: number | null = null;
    for (const h of history) {
      if (h.t < Math.max(L.start, L.dabbulAt)) continue;
      const over = h.decks[L.out].eq[band] > -0.3 && h.decks[L.in].eq[band] > -0.3;
      since = over ? (since ?? h.t) : null;
      if (since !== null && h.t - since > beat) return true;
    }
    return false;
  }

  /** The deck chopping this band: either one (Nico: chop any deck), the one whose last kill is the latest. */
  function chopDeck(L: Line, band: Band): DeckId {
    const last = (id: DeckId) => decks[id].kills[band].at(-1)?.t ?? -Infinity;
    return last(L.in) > last(L.out) ? L.in : L.out;
  }

  /** No drop bigger than WASH_JUMP within any one beat between `from` and `to`. */
  function steady(id: DeckId, band: Band, from: number, to: number, beat: number): boolean {
    const span = history.filter((h) => h.t >= from && h.t <= to).map((h) => ({ t: h.t, v: h.decks[id].eq[band] }));
    return biggestDrop(span, beat) <= WASH_JUMP;
  }

  function bails(s: Snapshot) {
    if (!line) return;
    const L = line;
    const out = s.decks[L.out];
    const inc = s.decks[L.in];
    const both = audible(s, L.out) && audible(s, L.in);
    const beat = beatOf(s, L.in);
    const scratching = Math.max(decks.A.lastScratch, decks.B.lastScratch) > s.t - beat;

    // Minging!: both heard while the tempos differ by over 1% for two beats, or the kicks sit over a quarter beat
    // apart for a bar (a flam under that only gets the guide's warning). The beats are only compared once both
    // decks' playhead clocks have settled. Speeds are the sliders' (a held nudge bends one by 3% on purpose, to
    // line the kicks up: that's not a trainwreck; if it pulls the kicks apart, the beat check still catches it).
    const tg = tempoGap(unnudged(out), unnudged(inc));
    const settled = s.t >= decks[L.out].settleUntil && s.t >= decks[L.in].settleUntil;
    const pg = settled ? phaseGap(out, inc) : null;
    const speedOff = tg !== null && tg > 0.01;
    const drifting = both && !scratching && s.t - L.start > 2 * beat && tg !== null &&
      (speedOff || (pg !== null && pg > MINGING_BEATS));
    // A fade still moving one way (for up to 2 bars) is let through unmatched: a ★ Raida!.
    if (drifting && fading(s, L, beat)) {
      L.fadeDrift = true;
      L.driftSince = null;
      return;
    }
    L.driftSince = drifting ? (L.driftSince ?? s.t) : null;
    if (L.driftSince !== null && s.t - L.driftSince >= (speedOff ? 2 : 4) * beat) return bail(s, 'minging', mingingDetail(s, L.out, L.in, pg));

    // Rank!: both basses up and heard for more than two bars (not right after a double drop).
    // A fader ride still moving one way (up to 2 bars) isn't mud yet: a Raida! needs no EQ.
    const mud = both && out.eq.low > -0.3 && inc.eq.low > -0.3 && s.t - L.dabbulAt > 32 * beat && !fading(s, L, beat);
    L.mudSince = mud ? (L.mudSince ?? s.t) : null;
    if (L.mudSince !== null && s.t - L.mudSince > 8 * beat && !(practice && mudOk)) return bail(s, 'rank');

    // Naff!: the room goes quiet (master under 0.02) for over a second.
    const none = s.level < NAFF_LEVEL;
    L.noneSince = none ? (L.noneSince ?? s.t) : null;
    if (L.noneSince !== null && s.t - L.noneSince >= 1) return bail(s, 'naff');

    // Narsty!: too loud for a bar.
    L.loudSince = s.level >= NARSTY_LEVEL ? (L.loudSince ?? s.t) : null;
    if (L.loudSince !== null && s.t - L.loudSince >= 4 * beat) return bail(s, 'narsty');
  }

  /** The faders are handing over (moved in the last beat, never back more than 10%), within 2 bars of the line opening. */
  function fading(s: Snapshot, L: Line, beat: number): boolean {
    if (s.t - L.start > RAIDA_FULL_BEATS * beat) return false;
    const span = history.filter((h) => h.t >= L.start);
    if (!clean(span, L)) return false;
    const ago = at(s.t - beat);
    if (!ago) return false;
    return faderGain(ago, L.out) - faderGain(s, L.out) >= 0.05 || faderGain(s, L.in) - faderGain(ago, L.in) >= 0.05;
  }
  /** The out deck's level fell, or the in deck's rose, in the last bar: a fade still under way, whatever its age. */
  function fadeMoving(s: Snapshot, L: Line, beat: number): boolean {
    const ago = at(s.t - 4 * beat);
    if (!ago) return false;
    return faderGain(ago, L.out) - faderGain(s, L.out) >= 0.02 || faderGain(s, L.in) - faderGain(ago, L.in) >= 0.02;
  }
  /** The out fader never came back up, nor the in fader down, by more than 10%. */
  function clean(span: readonly Snapshot[], L: Line): boolean {
    let minOut = Infinity;
    let maxIn = -Infinity;
    for (const h of span) {
      const o = faderGain(h, L.out);
      const i = faderGain(h, L.in);
      minOut = Math.min(minOut, o);
      maxIn = Math.max(maxIn, i);
      if (o - minOut > 0.1 || maxIn - i > 0.1) return false;
    }
    return true;
  }

  /**
   * Where the old deck's fade began: the last moment it was still at its loudest (within 2%, a fader step or two). Raida! is timed from
   * here, so a bar of blending with both decks up and then a cut is a cut, not a ride.
   */
  function fadeFrom(span: readonly Snapshot[], L: Line): number {
    const peak = Math.max(...span.map((h) => faderGain(h, L.out)));
    return [...span].reverse().find((h) => faderGain(h, L.out) >= peak - 0.02)?.t ?? span[0].t;
  }

  /** Tricks judged when the outgoing deck has gone: Raida! and Backwud!. */
  function onOutGone(s: Snapshot) {
    if (!line) return;
    const L = line;
    const gone = L.outSilentSince ?? s.t;
    const beat = beatOf(s, L.in);
    // Raida!: a fader handover of a bar or more that never turned back by more than 10%: ★ unmatched, ★★ matched,
    // ★★★ matched over 2 bars.
    const span = history.filter((h) => h.t >= L.start && h.t <= gone);
    const took = span.length > 1 ? gone - fadeFrom(span, L) : 0;
    if (took >= RAIDA_BEATS * beat && span.length > 1 && faderGain(span[span.length - 1], L.out) <= 0.1 && clean(span, L)) {
      once(s, 'raida', 'raida', undefined, undefined, L.fadeDrift ? 1 : took >= RAIDA_FULL_BEATS * beat ? 3 : 2);
    }
    // Backwud!: the outgoing deck was spun back, then went quiet within two beats: ★★ on a beat, ★★★ on a bar.
    const rewind = decks[L.out].lastRewind;
    if (rewind >= L.start - 2 && gone - rewind <= 2 * beat && gone >= rewind - beat) {
      const quiet = at(gone);
      const beats = quiet ? beatAt(quiet.decks[L.in]) : null;
      const stars: Stars = beats === null || offBeat(beats) > ON_BEAT ? 1 : offBar(beats) <= ON_BEAT ? 3 : 2;
      once(s, 'backwud', 'backwud', undefined, undefined, stars);
    }
  }

  /** The playhead moved further than playing at its tempo explains. */
  const jumped = (p: DeckSnap, d: DeckSnap, dt: number) =>
    Math.abs(d.position - p.position - dt * (1 + d.tempo / 100)) > JUMP_SECONDS;

  function sample(s: Snapshot) {
    const prev = last;
    history.push(s);
    while (history.length && s.t - history[0].t > HISTORY_SECONDS) history.shift();
    const heard = { A: audible(s, 'A'), B: audible(s, 'B') };
    for (const id of ['A', 'B'] as const) {
      const tr = decks[id];
      const d = s.decks[id];
      const p = prev?.decks[id];
      if (d.playing && (!p?.playing || jumped(p, d, s.t - prev!.t))) tr.settleUntil = s.t + CLOCK_SETTLE_SECONDS;
      if (heard[id]) {
        tr.audibleSince ??= s.t;
        tr.lastAudible = s.t;
      } else tr.audibleSince = null;
    }
    trackBands(s, prev);
    if (s.decks.A.nudge || s.decks.B.nudge) lastNudge = s.t;
    trackLock(s);
    trackByEar(s);
    for (const id of ['A', 'B'] as const) {
      const tr = decks[id];
      if (!tr.tempoMoved) continue;
      tr.tempoMoved = false;
      // Either deck's slider leaving the decks unmatched starts a fresh by-ear match for both (a Sync before
      // that no longer counts against it), and drops a held one.
      if (!matched(s.decks.A, s.decks.B) && tempoGap(s.decks.A, s.decks.B) !== null) {
        for (const x of [decks.A, decks.B]) x.lastOffMatch = s.t;
      }
    }
    for (const tr of Object.values(decks)) {
      if (tr.pendingScratcha !== null && s.t - tr.pendingScratcha > 8) tr.pendingScratcha = null;
      if (tr.pendingDrop && s.t - tr.pendingDrop.t > 1) tr.pendingDrop = null;
    }

    if (!line) {
      const count = Number(heard.A) + Number(heard.B);
      if (needSolo && count < 2) needSolo = false;
      if (!needSolo) {
        for (const id of ['A', 'B'] as const) {
          const o = other(id);
          // A deck comes in while the other is heard (or was, a moment ago): a line opens.
          const justIn = heard[id] && decks[id].audibleSince === s.t;
          if (line || !justIn || s.t - decks[o].lastAudible > GRACE_SECONDS) continue;
          open(s, o, id);
        }
      }
    }

    // In a lesson Marsta! lands in the transition's line, with the parts it combos with; the Marsta! lesson itself lets it land alone.
    if (!line && (!practice || soloOk)) soloMarsta(s);
    if (line) {
      detect(s);
      bails(s);
      progress(s);
    } else freeProgress(s);
    if (line) {
      const L = line as Line;
      const beat = beatOf(s, L.in);
      L.outSilentSince = heard[L.out] ? null : (L.outSilentSince ?? s.t);
      L.inSilentSince = heard[L.in] ? null : (L.inSilentSince ?? s.t);
      if (L.outSilentSince !== null && heard[L.in]) {
        onOutGone(s);
        if (s.t - L.outSilentSince >= 4 * beat) land(s);
      } else if (L.inSilentSince !== null && heard[L.out] && s.t - L.inSilentSince >= 4 * beat) {
        const back = L.in;
        close(); // backed out: the new track went away again
        onEvent({ type: 'cancel', back });
      }
    }

    ranOut(s, prev, heard);

    // Heat holds for 64 bars after a line, then cools a point a bar.
    if (!line && lastLineEnd !== null && heat > 0) {
      const bar = 4 * beatOf(s, heard.B && !heard.A ? 'B' : 'A');
      const bars = Math.floor((s.t - lastLineEnd) / bar) - HEAT_HOLD_BARS;
      if (bars > cooledBars) {
        heat = Math.max(0, heat - (bars - cooledBars));
        cooledBars = bars;
        onEvent({ type: 'heat', heat, tier: tierFor(heat) });
      }
    }
    last = s;
  }

  /**
   * Naff! with no line open: a deck the room heard played to its end (not stopped by the DJ), nothing else is
   * heard, and the room stays quiet over a second. A line open when the music runs out has its own Naff!.
   */
  function ranOut(s: Snapshot, prev: Snapshot | null, heard: Record<DeckId, boolean>) {
    if (practice) {
      ranOutAt = deadSince = null;
      return;
    }
    if (prev) {
      for (const id of ['A', 'B'] as const) {
        const d = s.decks[id];
        if (!d.playing && prev.decks[id].playing && audible(prev, id) && atEnd(d, END_SLACK)) ranOutAt = s.t;
      }
    }
    if (heard.A || heard.B || line || ranOutAt === null) {
      if (heard.A || heard.B) ranOutAt = null;
      deadSince = null;
      return;
    }
    deadSince = s.level < NAFF_LEVEL ? (deadSince ?? s.t) : null;
    if (deadSince === null || s.t - deadSince < 1) return;
    ranOutAt = deadSince = null;
    heat = bailHeat(heat);
    lastLineEnd = s.t;
    cooledBars = 0;
    onEvent({ type: 'bail', id: 'naff', lost: 0, heat, tier: tierFor(heat), detail: RAN_OUT_DETAIL });
  }

  function note(e: ControlEvent) {
    const tr = decks[e.deck];
    const s = last;
    switch (e.type) {
      case 'load':
        tr.lastLoad = e.t;
        ranOutAt = null;
        marstaBanked = 0;
        break;
      case 'sync':
        tr.lastSync = e.t;
        break;
      case 'tempo':
        tr.tempoMoved = true;
        break;
      case 'nudge':
        lastNudge = e.t;
        break;
      case 'play': {
        // Drop!: started from its cue with its fader open, on a beat of the deck that is playing.
        if (!s) break;
        const d: DeckSnap = s.decks[e.deck];
        const o = other(e.deck);
        // The playing deck's beat at the press itself, not at the last sample (up to a frame earlier).
        const secs = beatSeconds(s.decks[o]) ?? DEFAULT_BEAT;
        const sampled = beatAt(s.decks[o]);
        const beats = sampled === null ? null : sampled + (s.decks[o].playing ? Math.max(0, e.t - s.t) / secs : 0);
        // A press on a heard beat: the same ±80 ms window as Kat!'s snap (1/8 beat on slow tracks).
        if (Math.abs(d.position - d.cue) < 0.08 && faderGain(s, e.deck) > 0.06 && audible(s, o) && beats !== null &&
          offBeat(beats) <= katWindowBeats(secs)) {
          const stars = ladder(beats);
          // Peng! is the ★★★ Drop!'s own rule: it doesn't add on top.
          const mods = modsFor(s, 'drop', o).filter((m) => stars < 3 || m !== 'peng');
          if (line && line.in === e.deck) once(s, 'drop', 'drop', undefined, mods, stars);
          else tr.pendingDrop = { t: e.t, mods, stars };
        }
        break;
      }
      case 'scratch': {
        tr.lastScratch = e.t;
        tr.scratches.push({ t: e.t, delta: e.delta });
        const beat = s ? beatOf(s, e.deck) : DEFAULT_BEAT;
        tr.scratches = tr.scratches.filter((x) => e.t - x.t <= Math.max(beat, 0.25));
        const back = tr.scratches.reduce((sum, x) => sum + Math.min(0, x.delta), 0);
        if (back <= -REWIND_SECONDS) tr.lastRewind = e.t;
        break;
      }
      case 'scratch-end':
        if (s && faderGain(s, e.deck) > 0.06 && e.t - tr.lastScratch < 2 && e.t - tr.lastRewind > 1) {
          tr.pendingScratcha = e.t;
        }
        break;
    }
  }

  return {
    sample,
    note,
    /** The coach called a trick (or the call ended: null). */
    setCall: (c: { id: TrickId; band?: Band } | null) => {
      call = c;
    },
    /** Practice (a lesson): tricks and lines are still read and sent, but score, heat and history stay as they were. */
    setPractice: (on: boolean) => {
      practice = on;
    },
    /** In practice, lets both basses play together without a Rank! (a lesson with no EQ, like Raida!'s). */
    setMudOk: (on: boolean) => {
      mudOk = on;
    },
    /** In practice, lets Marsta! land on its own with no line open, as in free play (the Marsta! lesson). */
    setSoloMarsta: (on: boolean) => {
      soloOk = on;
    },
    getState: (): TrickState => ({ heat, tier: tierFor(heat), score, lines, line: line ? [...line.entries] : [] }),
  };
}

export type TrickEngine = ReturnType<typeof createTrickEngine>;

/**
 * Why Minging! was called, in plain words: the speeds apart (and by how much), or the kicks apart (in ms, which
 * deck is ahead, and whether a small speed gap is pulling them apart, as after matching by ear).
 */
export function mingingDetail(s: Snapshot, out: DeckId, inc: DeckId, phase: number | null): string {
  // The sliders' speeds, without a held nudge, as Minging! judges them.
  const o = unnudged(s.decks[out]);
  const i = unnudged(s.decks[inc]);
  const tg = tempoGap(o, i) ?? 0;
  const pi = playingBpm(i) ?? 0;
  const po = playingBpm(o) ?? 0;
  const fast = pi > po ? 'faster' : 'slower';
  // As a share of deck out's speed, unless they're double or half time apart (then the gap tempoGap found).
  const pct = po && Math.abs(pi / po - 1) < 0.25 ? Math.abs(pi / po - 1) : tg;
  if (tg > 0.01) return `Deck ${inc} is ${(pct * 100).toFixed(1)}% ${fast} than deck ${out}. Sync it, or match the tempo slider.`;
  const bi = beatAt(i);
  const bo = beatAt(o);
  const beat = beatSeconds(o) ?? 0.5;
  if (phase === null || bi === null || bo === null) return BAILS.minging.tip;
  const diff = bi - bo - Math.round(bi - bo); // > 0: the incoming deck's beats come early
  const ms = Math.round(Math.abs(diff) * beat * 1000);
  const where = diff > 0 ? 'ahead of' : 'behind';
  const drift = tg >= 0.0005 ? ` It's ${(pct * 100).toFixed(1)}% ${fast}, so they keep drifting: nudge, or fine-tune its tempo.` : ' Nudge it back in line.';
  return `Deck ${inc}'s kicks landed ${ms} ms ${where} deck ${out}'s.${drift}`;
}
