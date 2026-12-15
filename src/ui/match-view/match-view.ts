import './match-view.css';
import { LOCK_MS } from '../../game/tricks/match-words';
import { other, type DeckId, type Snapshot } from '../../game/tricks/signals';
import { badgeWords, beatTimes, createLockClock, kickGap } from './match';

/** The view stays this long after the hands leave the record or the nudge. */
export const LINGER_MS = 3000;
/** Seconds of gap history the trace shows. */
export const TRACE_SECONDS = 10;
/** The trace's range either way, in ms (further off is drawn at the edge). */
const TRACE_RANGE_MS = 150;
/** Beats either side of now on the kicks strip. */
const STRIP_BEATS = 2;

export interface MatchViewOptions {
  id: DeckId;
  /** The clock the snapshots are stamped with (seconds). */
  clock: () => number;
}

export interface MatchView {
  el: HTMLElement;
  /** The readout over the deck's letter badge ("B 36 ms >"); the deck puts it in the badge. */
  badge: HTMLElement;
  /** Hands on this deck's record or nudge: on shows the view; off lets it go after `LINGER_MS`. */
  setHands(on: boolean): void;
  /** Every snapshot (about 30 a second), shown or not, so the trace has the lead-up. */
  sample(snap: Snapshot): void;
  isShown(): boolean;
}

/**
 * The beatmatch view that takes over a deck's bar while its record is pushed or scratched, or it is nudged (Nico,
 * from the Record feel lab): the kicks of both decks around now and the gap over the last 10 seconds, side by side,
 * and over the letter badge how far its kicks sit from the other deck's (green once synced by the app's rule).
 */
export function createMatchView({ id, clock }: MatchViewOptions): MatchView {
  const el = document.createElement('div');
  el.className = 'dojo-match';
  el.dataset.deck = id;
  el.setAttribute('aria-hidden', 'true'); // the badge's readout says it in text
  // Over the letter badge (Nico): the letter, the kicks' gap in ms, and > ahead / < behind, green once synced.
  const badge = document.createElement('span');
  badge.className = 'dojo-match-badge';
  badge.setAttribute('role', 'status');
  const letter = document.createElement('span');
  letter.className = 'dojo-match-letter';
  letter.textContent = id;
  const value = document.createElement('span');
  value.className = 'dojo-match-ms';
  const unit = document.createElement('span');
  unit.className = 'dojo-match-unit';
  unit.textContent = 'ms';
  const arrow = document.createElement('span');
  arrow.className = 'dojo-match-arrow';
  badge.append(letter, value, unit, arrow);
  const strip = document.createElement('canvas');
  strip.className = 'dojo-match-strip';
  const trace = document.createElement('canvas');
  trace.className = 'dojo-match-trace';
  // Inside an absolute box, so the canvases never make the bar taller.
  const inner = document.createElement('div');
  inner.className = 'dojo-match-in';
  inner.append(strip, trace);
  el.append(inner);

  const lock = createLockClock();
  const history: { t: number; ms: number }[] = [];
  let prev: Snapshot | null = null;
  let last: Snapshot | null = null;
  let hands = false;
  let handsOffAt = -Infinity;
  let shown = false;
  let frame = 0;

  const wanted = () => {
    if (!last || !kickGap(last, id)) return false;
    return hands || performance.now() - handsOffAt < LINGER_MS;
  };
  const update = () => {
    const next = wanted();
    if (next === shown) return;
    shown = next;
    el.toggleAttribute('data-show', shown);
    badge.toggleAttribute('data-show', shown);
    if (shown && !frame) frame = requestAnimationFrame(draw);
  };
  let linger: ReturnType<typeof setTimeout> | undefined;

  function size(c: HTMLCanvasElement) {
    const r = c.getBoundingClientRect();
    const d = window.devicePixelRatio || 1;
    const w = Math.round(r.width * d);
    const h = Math.round(r.height * d);
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    return { w, h, d, x: c.getContext('2d') };
  }
  const token = (name: string) => getComputedStyle(el).getPropertyValue(name).trim();

  /** The snapshot drawn now: one sample behind, moved smoothly from the one before to it. */
  function smoothed(): Snapshot | null {
    if (!last || !prev) return last;
    const span = last.t - prev.t;
    if (span <= 0) return last;
    const k = Math.min(Math.max((clock() - last.t) / span, 0), 1);
    const mix = (a: number, b: number) => a + (b - a) * k;
    const deck = (key: DeckId) => ({ ...last!.decks[key], position: mix(prev!.decks[key].position, last!.decks[key].position) });
    return { ...last, t: mix(prev.t, last.t), decks: { A: deck('A'), B: deck('B') } };
  }

  function drawStrip(snap: Snapshot) {
    const { w, h, d, x } = size(strip);
    if (!x || !w) return;
    x.clearRect(0, 0, w, h);
    const own = snap.decks[id];
    const theirs = snap.decks[other(id)];
    const beat = 60 / ((own.bpm ?? theirs.bpm ?? 120) * (1 + own.tempo / 100));
    const span = STRIP_BEATS * beat;
    const mid = w / 2;
    const pad = 3 * d;
    const lane = (times: number[], y0: number, y1: number, colour: string) => {
      x.fillStyle = colour;
      for (const at of times) x.fillRect(mid + (at / span) * (w / 2) - 2 * d, y0, 4 * d, y1 - y0);
    };
    lane(beatTimes(theirs, span), pad, h / 2 - d, token('--match-theirs'));
    lane(beatTimes(own, span), h / 2 + d, h - pad, token('--match-own'));
    x.fillStyle = token('--match-playhead');
    x.fillRect(mid - d, 0, 2 * d, h);
  }

  function drawTrace(now: number) {
    const { w, h, d, x } = size(trace);
    if (!x || !w) return;
    x.clearRect(0, 0, w, h);
    const y = (ms: number) => h / 2 - (Math.max(-TRACE_RANGE_MS, Math.min(TRACE_RANGE_MS, ms)) / TRACE_RANGE_MS) * (h / 2 - 2 * d);
    x.globalAlpha = 0.28;
    x.fillStyle = token('--match-band');
    x.fillRect(0, y(LOCK_MS), w, y(-LOCK_MS) - y(LOCK_MS));
    x.globalAlpha = 1;
    x.strokeStyle = token('--match-line');
    x.lineWidth = 1.5 * d;
    x.beginPath();
    let before: number | null = null;
    for (const p of history) {
      const px = w - ((now - p.t) / TRACE_SECONDS) * w;
      const py = y(p.ms);
      // A jump across the half beat (the gap wraps) is not drawn as a line.
      if (before === null || Math.abs(p.ms - before) > TRACE_RANGE_MS) x.moveTo(px, py);
      else x.lineTo(px, py);
      before = p.ms;
    }
    x.stroke();
  }

  function draw() {
    frame = 0;
    if (!shown) return;
    const snap = smoothed();
    if (snap) {
      drawStrip(snap);
      drawTrace(snap.t);
    }
    frame = requestAnimationFrame(draw);
  }

  return {
    el,
    badge,
    setHands(on) {
      if (on === hands) return;
      clearTimeout(linger);
      hands = on;
      if (!on) {
        handsOffAt = performance.now();
        linger = setTimeout(update, LINGER_MS + 20);
      }
      update();
    },
    sample(snap) {
      prev = last;
      last = snap;
      const gap = kickGap(snap, id);
      const locked = lock.read(snap.t, gap);
      // A paused deck nobody touches only sweeps past the other's beats: no trace of that.
      if (!snap.decks[id].playing && !hands) history.length = 0;
      else if (gap) history.push({ t: snap.t, ms: gap.ms });
      if (gap) {
        const said = badgeWords(id, gap, locked);
        if (value.textContent !== said.ms) value.textContent = said.ms;
        if (arrow.textContent !== said.arrow) arrow.textContent = said.arrow;
        badge.toggleAttribute('data-good', said.good);
        badge.setAttribute('aria-label', said.label);
      } else history.length = 0;
      while (history.length && snap.t - history[0].t > TRACE_SECONDS) history.shift();
      update();
    },
    isShown: () => shown,
  };
}
