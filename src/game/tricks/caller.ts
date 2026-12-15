import { BANDS, comboKey, comboParts, COMBOS, meets, needLabel, TRICKS, type Band, type ComboId, type TrickId } from './catalog';
import { CLOCK_SETTLE_SECONDS, JUMP_SECONDS, type Progress, type TrickEvent } from './engine';
import {
  audible, beatAt, beatSeconds, faderGain, other, tempoGap, PHRASE_BEATS, type ControlEvent, type DeckId,
  type Snapshot,
} from './signals';
import { LOCK_MS, phaseMs, STEADY, steadySpeeds } from './match-words';

/**
 * The coach calls a trick now and then during free play; land it while the call is open and it earns the
 * call boost (`CALL_MULT` / `CALL_HEAT` in `scoring.ts`). Pure and clock-free like the engine: feed it the
 * same snapshots and engine events. It never touches the music and keeps quiet while a lesson runs.
 */

/** Bars of heard music before the first call. */
export const WARMUP_BARS = 8;
/** Bars the DJ has to land a called trick. */
export const WINDOW_BARS = 16;
/** Bars of quiet between one call ending and the next: somewhere in this range. */
export const GAP_BARS: readonly [number, number] = [16, 32];
/** Bars to let breathe after a line lands or bails before a new call. */
export const SETTLE_BARS = 2;
/** Seconds the "landed" call stays up. */
export const LANDED_SECONDS = 4;
/**
 * Beats past the window a call can still be landed: the bars count down to the downbeat that ends them, which
 * reads like a count-in, so a move made right on it (and judged a sample or two later, like a Kat!) still counts.
 */
export const GRACE_BEATS = 4;
/** Seconds a call that ran out stays up saying so, rather than vanishing while the DJ is mid-move. */
export const MISSED_SECONDS = 3;

const UP = -0.1;
const DOWN = -0.7;
/** A Low over this counts as up for the engine's Rank! (`mud` in engine.ts). */
const RANK_LOW = -0.3;

export interface CalledTrick {
  id: TrickId;
  band?: Band;
  /** The deck playing when the call came (the one to mix out of) and the other one, so the call can name them. */
  out?: DeckId;
  in?: DeckId;
  /** Called to finish this combo (a part of it already landed in the line). */
  combo?: ComboId;
}

/** A combo call's checklist: each part, ticked once it's in the line. */
export interface ComboSteps {
  id: ComboId;
  name: string;
  steps: { label: string; done: boolean }[];
}

export interface CallView {
  call: CalledTrick | null;
  /** open: land it now; landed: it was, with the boosted points; missed: its time ran out. */
  status: 'open' | 'landed' | 'missed' | null;
  /** Bars left to land it, rounded up; 0 in the last-chance beats past the window. */
  barsLeft: number;
  /** For a double drop: beats until the playing deck starts its next 8-bar section, else null. */
  sectionIn: number | null;
  points?: number;
  /** For a call that finishes a combo: its parts so far. */
  combo?: ComboSteps;
  /** The decks' tempos are apart: match them before the called trick (never on a Marsta! call, which is the match). */
  matchFirst?: boolean;
  /**
   * A Blenda! call with the speeds matched but the kicks over 1/8 beat apart (a flam, which Blenda! doesn't count):
   * line them up first. Live, once both decks' clocks have settled after a start or jump.
   */
  kicksFirst?: boolean;
  /** A Drop! or Dabbul Drop! call while the other deck still rolls: stop it on a beat first, then drop it. Live. */
  cueFirst?: boolean;
  /**
   * Both decks' Lows are up on a call that leaves both tracks heard for a while (a swap of another band, a wash, a
   * blend, a drop, a scratch-in): kill the incoming deck's Low first, or two basses for two bars is a Rank!. Live.
   */
  lowFirst?: boolean;
}

export interface CallerOptions {
  onChange?: (view: CallView) => void;
  /** 0..1, for tests. */
  random?: () => number;
}

/** Which deck is going out and which is coming in, from who was heard first. */
export interface Sides {
  out: DeckId;
  in: DeckId;
  /** Both heard now: a mix is under way. */
  both: boolean;
}

/**
 * Tricks that make sense from where the decks are now. One deck heard: a way to bring the other in (a drop or a
 * double drop only while it's stopped; a scratch-in only while it rolls, matched, with its fader down, because
 * letting go of a stopped record leaves it stopped), and by-ear matching when the tempos are apart (strict: only
 * that; `evenIfApart`: one option among the rest, which fit once matched). Both
 * heard: something to do with the mix, on a band that can still move (a swap needs out's band up and in's
 * down). Tricks already in the open line are left out.
 */
export function candidates(s: Snapshot, sides: Sides, inLine: ReadonlySet<string>, { evenIfApart = false } = {}): CalledTrick[] {
  const out = s.decks[sides.out];
  const inc = s.decks[sides.in];
  if (!out.bpm || !inc.bpm) return [];
  const gap = tempoGap(out, inc);
  // With `evenIfApart` (the coach's own calls and a tap on it), what would fit once the tempos match: the call
  // says to match first. Marsta! (matching by ear) is then just one more trick among them, never forced.
  // Matched = the speeds of the app's one synced rule (within 0.1%, `STEADY`).
  const apart = gap !== null && gap > STEADY;
  const isMatched = evenIfApart || !apart;
  const list: CalledTrick[] = evenIfApart && apart ? [{ id: 'marsta' }] : [];
  if (!sides.both) {
    // Strict (a combo's next part): tempos apart, so matching by ear is the only trick that doesn't trainwreck.
    if (!evenIfApart && apart) return inLine.has('marsta') ? [] : [{ id: 'marsta' }];
    // A drop or a double drop even while it rolls (in the headphones): the call says to stop it on a beat first.
    list.push({ id: 'drop' }, { id: 'dabbul' });
    if (inc.playing && isMatched) list.push({ id: 'scratcha' });
    list.push({ id: 'raida' }, { id: 'blenda' }, { id: 'backwud' });
    if (isMatched) list.push({ id: 'kat' });
    for (const band of BANDS) {
      if (out.eq[band] >= UP) list.push({ id: 'swop', band }, { id: 'wosha', band });
    }
    list.push({ id: 'chop', band: 'low' });
  } else {
    if (!isMatched) return [];
    for (const band of BANDS) {
      if (out.eq[band] < UP) continue;
      if (inc.eq[band] <= DOWN) list.push({ id: 'swop', band });
      list.push({ id: 'wosha', band });
    }
    if (out.eq.low >= UP) list.push({ id: 'chop', band: 'low' });
    if (faderGain(s, sides.in) < 0.9) list.push({ id: 'raida' });
    list.push({ id: 'blenda' }, { id: 'kat' }, { id: 'backwud' });
  }
  return list.filter((c) => !inLine.has(c.band ? `${c.id}:${c.band}` : c.id));
}

/**
 * The tricks that take the mix from one deck to the other (bring the new one in, hand over a band, or take the
 * old one out): what a tap on the coach calls. Not Marsta! (matching is the setup, not the move), Blenda! (Nico: a trick, two tracks together, not a move across), Wosha! or Chop!
 * (they shape one deck's sound).
 */
export const TRANSITIONS: ReadonlySet<TrickId> = new Set<TrickId>(['drop', 'dabbul', 'raida', 'kat', 'swop', 'scratcha', 'backwud']);

/**
 * Calls that leave both tracks heard for more than a moment, so both Lows up would be a Rank! (the engine's mud: two
 * basses heard for two bars). Not a fade (a ride that keeps moving is let through), a cut, a spin back or Marsta!,
 * nor a double drop (both Lows up by design) or a move on the Low itself.
 */
export function needsLowDown(c: CalledTrick): boolean {
  if (['swop', 'wosha', 'chop'].includes(c.id)) return c.band !== 'low' || c.id === 'wosha';
  return ['blenda', 'drop', 'scratcha'].includes(c.id);
}

/** Both decks' Lows are up, as the engine's Rank! judges them. */
export function bothLowsUp(s: Snapshot): boolean {
  return s.decks.A.eq.low > RANK_LOW && s.decks.B.eq.low > RANK_LOW;
}

/** Both decks have a tempo and they're apart, so a trick between them would trainwreck. */
export function tempoApart(s: Snapshot): boolean {
  const { A, B } = s.decks;
  if (!A.bpm || !B.bpm) return false;
  const gap = tempoGap(A, B);
  return gap !== null && gap > STEADY;
}

/** A combo's checklist against the keys in the line. */
export function stepsFor(id: ComboId, inLine: ReadonlySet<string>): ComboSteps {
  const c = COMBOS.find((x) => x.id === id)!;
  return {
    id,
    name: c.name,
    steps: comboParts(id).map((n) => ({ label: needLabel(n).replace(' (any band)', ''), done: [...inLine].some((k) => meets(n, k)) })),
  };
}

export function createTrickCaller({ onChange = () => {}, random = Math.random }: CallerOptions = {}) {
  let paused = false;
  let call: CalledTrick | null = null;
  let status: CallView['status'] = null;
  /** Bars of heard music since the last call ended (or since the start). */
  let quietBars = 0;
  let waitBars = WARMUP_BARS;
  let callBars = 0;
  /** When the call landed or ran out, for how long that stays up. */
  let endedAt = 0;
  /** The engine's latest tricks under way. */
  let progress: Progress[] = [];
  /** The called trick is under way: its window waits for it to land or stop. */
  const underWay = () =>
    Boolean(call) && progress.some((p) => p.id === call!.id && (!call!.band || !p.band || p.band === call!.band));
  let points: number | undefined;
  let lineOpen = false;
  let inLine = new Set<string>();
  let recent: TrickId[] = [];
  let last: Snapshot | null = null;
  const heardSince: Record<DeckId, number | null> = { A: null, B: null };
  /** When each deck started playing (heard or not), for the rule that calls wait for both to play a bar. */
  const playingSince: Record<DeckId, number | null> = { A: null, B: null };
  /** Until then a deck's playhead clock is settling after a start or jump, so its kicks aren't judged (as the engine). */
  const settleUntil: Record<DeckId, number> = { A: -Infinity, B: -Infinity };
  let shown = '';
  let sectionIn: number | null = null;
  let comboDue = false;
  /** A call the DJ asked for (from the trick list or the coach) waits for music before stopped music ends it. */
  let waitsForMusic = false;

  const view = (): CallView => ({
    call: status ? call : null,
    status,
    barsLeft: Math.max(0, Math.ceil(WINDOW_BARS - callBars)),
    sectionIn: status === 'open' ? sectionIn : null,
    ...(status === 'landed' ? { points } : {}),
    ...(status && call?.combo ? { combo: stepsFor(call.combo, inLine) } : {}),
    ...(status === 'open' && call && call.id !== 'marsta' && last && tempoApart(last) ? { matchFirst: true } : {}),
    ...(status === 'open' && call?.id === 'blenda' && last && kicksApart(last) ? { kicksFirst: true } : {}),
    ...(status === 'open' && (call?.id === 'drop' || call?.id === 'dabbul') && call.in && last?.decks[call.in].playing
      ? { cueFirst: true }
      : {}),
    ...(status === 'open' && call && last && needsLowDown(call) && bothLowsUp(last) ? { lowFirst: true } : {}),
  });
  /** Both decks play at matched speeds, settled, with the kicks over ±20 ms apart (not synced): no Blenda! until they are. */
  function kicksApart(s: Snapshot): boolean {
    const { A, B } = s.decks;
    if (!A.playing || !B.playing || !steadySpeeds(A, B) || s.t < settleUntil.A || s.t < settleUntil.B) return false;
    const beat = beatSeconds(A) ?? beatSeconds(B);
    const ms = beat === null ? null : phaseMs(A, B, beat);
    return ms !== null && ms > LOCK_MS;
  }
  function emit() {
    const v = view();
    const key = JSON.stringify(v);
    if (key === shown) return;
    shown = key;
    onChange(v);
  }

  /** The call ended (landed, ran out, or set aside): a fresh quiet gap before the next. */
  function end(next: CallView['status'] = null) {
    status = next;
    if (!next) call = null;
    quietBars = 0;
    waitBars = GAP_BARS[0] + Math.floor(random() * (GAP_BARS[1] - GAP_BARS[0] + 1));
    callBars = 0;
  }

  function sides(): Sides | null {
    const heardA = heardSince.A !== null;
    const heardB = heardSince.B !== null;
    if (heardA && heardB) {
      const out: DeckId = heardSince.A! <= heardSince.B! ? 'A' : 'B';
      return { out, in: other(out), both: true };
    }
    if (heardA || heardB) {
      const out: DeckId = heardA ? 'A' : 'B';
      return { out, in: other(out), both: false };
    }
    return null;
  }

  function pick(list: CalledTrick[]): CalledTrick {
    // Not one of the last two calls, if there's anything else.
    const fresh = list.filter((c) => !recent.includes(c.id));
    const from = fresh.length ? fresh : list;
    return from[Math.min(from.length - 1, Math.floor(random() * from.length))];
  }

  function sample(s: Snapshot) {
    const prev = last;
    last = s;
    for (const id of ['A', 'B'] as const) {
      if (audible(s, id)) heardSince[id] ??= s.t;
      else heardSince[id] = null;
      const d = s.decks[id];
      const p = prev?.decks[id];
      if (d.playing) playingSince[id] ??= s.t;
      else playingSince[id] = null;
      // The track was taken out: a call about it goes.
      if (p?.bpm && !d.bpm) gone();
      const jumped = p && Math.abs(d.position - p.position - (s.t - prev!.t) * (1 + d.tempo / 100)) > JUMP_SECONDS;
      if (d.playing && (!p?.playing || jumped)) settleUntil[id] = s.t + CLOCK_SETTLE_SECONDS;
    }
    if (paused) return;
    if (comboDue) {
      comboDue = false;
      if (callCombo()) return;
    }
    const side = sides();
    const main = side ? s.decks[side.out] : null;
    const beat = main ? beatSeconds(main) : null;
    const dt = prev ? Math.min(0.5, s.t - prev.t) : 0;
    const playing = s.decks.A.playing || s.decks.B.playing;

    if ((status === 'landed' && s.t - endedAt >= LANDED_SECONDS) || (status === 'missed' && s.t - endedAt >= MISSED_SECONDS)) {
      status = null;
      call = null;
    }
    if (status === 'open' && playing) waitsForMusic = false;
    if (status === 'open' && !playing && !waitsForMusic) {
      // The music stopped: the call goes quietly.
      end();
      return emit();
    }
    if (!main || !beat) return emit();
    const bars = dt / (4 * beat);

    if (status === 'open') {
      sectionIn = null;
      const ref = call?.id === 'dabbul' && call.out ? beatAt(s.decks[call.out]) : null;
      if (ref !== null && ref !== undefined && s.decks[call!.out!].playing) {
        sectionIn = Math.ceil(PHRASE_BEATS - (((ref % PHRASE_BEATS) + PHRASE_BEATS) % PHRASE_BEATS));
      }
      // A trick under way keeps its window open (at the edge) until it lands or stops.
      callBars = underWay() ? Math.min(callBars + bars, WINDOW_BARS) : callBars + bars;
      if (callBars >= WINDOW_BARS + GRACE_BEATS / 4) {
        // Ran out: say so for a moment instead of vanishing.
        endedAt = s.t;
        end('missed');
      }
      return emit();
    }
    quietBars += bars;
    // A quarter bar early still counts, so the call takes the downbeat that ends the wait.
    if (status !== null || quietBars < waitBars - 0.25) return emit();
    // Call on a downbeat of the playing track, so it lands with the music.
    // Nico: only once both tracks have played for at least a bar (a tap on the coach doesn't wait).
    const bothFor = Math.min(...(['A', 'B'] as const).map((id) => (playingSince[id] === null ? -Infinity : s.t - playingSince[id]!)));
    if (bothFor < 4 * beat) return emit();
    const beats = beatAt(main);
    const before = prev ? beatAt(prev.decks[side!.out]) : null;
    if (beats === null || before === null || Math.floor(beats / 4) === Math.floor(before / 4) || beats < before) return emit();
    // Random among the tricks that fit once the tempos match (Marsta! one of them while they're apart); the
    // view's `matchFirst` says to match first, as on a tap.
    const list = candidates(s, side!, lineOpen ? inLine : new Set(), { evenIfApart: true });
    if (!list.length) return emit();
    call = { ...pick(list), out: side!.out, in: side!.in };
    recent = [call.id, ...recent].slice(0, 2);
    status = 'open';
    callBars = 0;
    emit();
  }

  /**
   * After a trick lands, the coach calls the part that would finish a combo: of the combos the line has started,
   * the one with the fewest parts left whose next part fits the decks now. Taken instead of the next random call,
   * never over an open one.
   */
  function callCombo(): boolean {
    if (paused || !lineOpen || status === 'open' || !last) return false;
    const side = sides();
    // Both decks heard: the mix is still under way (once the old track has gone, the line is about to bank).
    if (!side?.both) return false;
    const fits = candidates(last, side, inLine);
    let best: { call: CalledTrick; left: number } | null = null;
    for (const c of COMBOS) {
      if (inLine.has(comboKey(c.id))) continue;
      const parts = comboParts(c.id);
      const done = parts.filter((n) => [...inLine].some((k) => meets(n, k)));
      const left = parts.filter((n) => !done.includes(n));
      if (!done.length || !left.length || (best && best.left <= left.length)) continue;
      // The first part left that the decks allow now.
      for (const need of left) {
        const [id, band] = need.split(':') as [TrickId, Band | '*' | undefined];
        const fit = fits.find((f) => f.id === id && (band === undefined || band === '*' || f.band === band));
        if (fit) {
          best = { call: { ...fit, combo: c.id }, left: left.length };
          break;
        }
      }
    }
    if (!best) return false;
    call = { ...best.call, out: side.out, in: side.in };
    recent = [call.id, ...recent].slice(0, 2);
    status = 'open';
    callBars = 0;
    quietBars = 0;
    emit();
    return true;
  }

  /**
   * The DJ asked for a call: a trick or combo picked in the trick list, or none for a random transition that fits
   * the decks now (a tap on the coach; never Marsta!: with the tempos apart it's a transition that fits once they
   * match, and the view's `matchFirst` says to match them first). It replaces any open call and runs the usual
   * window, which only counts down while music plays. A combo calls its first part not yet in the line. Quiet
   * while a lesson runs.
   */
  function request(ask?: { id: TrickId; band?: Band } | { combo: ComboId }): boolean {
    if (paused) return false;
    const side: Sides = sides() ?? { out: 'A', in: 'B', both: false };
    const inLineNow = lineOpen ? inLine : new Set<string>();
    const fits = last ? candidates(last, side, inLineNow, { evenIfApart: !ask }) : [];
    /** A trick for this id (and band): the fitting one if any, else a band that's up. */
    const make = (id: TrickId, band?: Band | '*'): CalledTrick => {
      const fit = fits.find((f) => f.id === id && (!band || band === '*' || f.band === band));
      if (fit) return fit;
      if (!TRICKS[id].banded) return { id };
      if (band && band !== '*') return { id, band };
      const up = last ? BANDS.filter((b) => last!.decks[side.out].eq[b] >= UP) : [];
      return { id, band: id === 'chop' || !up.length ? 'low' : up[Math.floor(random() * up.length) % up.length] };
    };
    let next: CalledTrick;
    if (!ask) {
      // A transition between the decks: one that fits now, else any.
      const moves = fits.filter((c) => TRANSITIONS.has(c.id));
      next = pick(moves.length ? moves : [...TRANSITIONS].map((id) => make(id)));
    } else if ('combo' in ask) {
      const parts = comboParts(ask.combo);
      const left = parts.filter((n) => ![...inLineNow].some((k) => meets(n, k)));
      const from = left.length ? left : parts;
      const split = (n: string) => n.split(':') as [TrickId, Band | '*' | undefined];
      const fit = from.find((n) => {
        const [id, band] = split(n);
        return fits.some((f) => f.id === id && (!band || band === '*' || f.band === band));
      });
      const [id, band] = split(fit ?? from[0]);
      next = { ...make(id, band), combo: ask.combo };
    } else {
      next = make(ask.id, ask.band);
    }
    call = { ...next, out: side.out, in: side.in };
    recent = [call.id, ...recent].slice(0, 2);
    status = 'open';
    callBars = 0;
    quietBars = 0;
    comboDue = false;
    waitsForMusic = true;
    emit();
    return true;
  }

  /** A deck's track was replaced or taken out: any call on screen goes, and the next waits its usual gap. */
  function gone() {
    if (!status) return;
    end();
    emit();
  }

  /** Feed the decks' control events here: loading a track on either deck sets the call aside. */
  function note(e: ControlEvent) {
    if (e.type === 'load') gone();
  }

  /** Feed the engine's events here, after the engine has seen the snapshot. */
  function trick(e: TrickEvent) {
    switch (e.type) {
      case 'progress':
        progress = e.items;
        break;
      case 'open':
        lineOpen = true;
        inLine = new Set();
        break;
      case 'trick': {
        for (const entry of e.entries) inLine.add(entry.key);
        if (e.upgrade) break;
        const hit = e.entries.find((x) => x.called);
        if (hit && status === 'open') {
          points = hit.points;
          endedAt = last?.t ?? 0;
          end('landed');
        }
        // On the next snapshot (the engine may award before this one shows the new deck heard), the coach calls the
        // part that finishes a combo: straight on from a landed call, the checklist showing the tick.
        comboDue = true;
        break;
      }
      case 'land':
      case 'bail':
      case 'cancel':
        lineOpen = false;
        inLine = new Set();
        // A combo call can't finish once its line has gone.
        if (status === 'open' && call?.combo) end();
        // Let the mix breathe before the next call.
        if (status === null) quietBars = Math.min(quietBars, waitBars - SETTLE_BARS);
        break;
    }
  }

  return {
    sample,
    trick,
    note,
    request,
    /** A lesson is running: no calls, and any open call goes. */
    setPaused(on: boolean) {
      if (on === paused) return;
      paused = on;
      if (on && status) end();
      if (on) emit();
    },
    /** The DJ waved the call away. */
    dismiss() {
      if (!status) return;
      end();
      emit();
    },
    view,
  };
}

export type TrickCaller = ReturnType<typeof createTrickCaller>;
