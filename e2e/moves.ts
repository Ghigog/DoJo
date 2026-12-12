/**
 * The moves a player makes, built from the harness's inputs: setting up a mix and performing each trick.
 * Every move goes through the app's own controls (mouse on the controls, keys), never the engine.
 */
import type { Band, Deck, Dojo } from './dojo';

/** Seconds a deck's playhead clock needs after a start before the engine judges its beats (the engine's 6 s). */
export const SETTLE_MS = 6500;

const KNOB_DOWN: Record<Band, string> = { low: 'KeyN', mid: 'KeyJ', high: 'KeyU' };
const KNOB_UP: Record<Band, string> = { low: 'KeyM', mid: 'KeyK', high: 'KeyI' };

/** Alt + an EQ key on the selected deck: jumps to the next stop (kill, Flat, full). */
export async function snapEq(dojo: Dojo, deck: Deck, band: Band, dir: 'down' | 'up') {
  await dojo.select(deck);
  await dojo.press(`Alt+${(dir === 'down' ? KNOB_DOWN : KNOB_UP)[band]}`);
}

/** Alt + ↓ / ↑ on the selected deck: the channel fader jumps to its next stop (0, 80%, full). */
export async function snapFader(dojo: Dojo, deck: Deck, dir: 'down' | 'up') {
  await dojo.select(deck);
  await dojo.press(dir === 'down' ? 'Alt+ArrowDown' : 'Alt+ArrowUp');
}

export interface SetupOptions {
  /** Match deck B's tempo with Sync (default), by hand on the tempo slider, or not at all. */
  match?: 'sync' | 'hand' | 'none';
  /** Deck B's channel fader starts down (default), so it comes in later. */
  bDown?: boolean;
  /** Deck B's bands killed before it comes in. */
  killB?: Band[];
  /** Where deck B starts, on deck A's beats: a bar's first beat (default) or `offsetMs` off it. */
  offsetMs?: number;
  /** Start deck B (default) or leave it paused at its cue. */
  startB?: boolean;
}

/**
 * A mix ready to go: deck A playing out loud, deck B cued, playing in time under it with its fader down (or
 * paused at its cue), its clock settled. Returns when the engine can judge both decks' beats.
 */
export async function setupMix(dojo: Dojo, opts: SetupOptions = {}) {
  const { match = 'sync', bDown = true, killB = [], offsetMs = 0, startB = true } = opts;
  if (bDown) await snapFader(dojo, 'B', 'down');
  for (const band of killB) await snapEq(dojo, 'B', band, 'down');
  if (match === 'sync') await dojo.sync('B');
  if (match === 'hand') await matchTempoByHand(dojo);
  await dojo.play('A');
  if (!startB) {
    await dojo.page.waitForTimeout(SETTLE_MS);
    return;
  }
  await dojo.waitBeats('A', 4);
  await playOnBeat(dojo, 'B', 4, offsetMs);
  await dojo.page.waitForTimeout(SETTLE_MS);
}

/** Presses Play on `deck` on the other deck's next beat that is a multiple of `every` (`offsetMs` off it). */
export async function playOnBeat(dojo: Dojo, deck: Deck, every = 1, offsetMs = 0, plus = 0) {
  const lag = await dojo.inputLag();
  const other: Deck = deck === 'A' ? 'B' : 'A';
  const btn = await dojo.control(`${deck}:play`).boundingBox();
  await dojo.page.mouse.move(btn!.x + btn!.width / 2, btn!.y + btn!.height / 2);
  const beat = await dojo.untilBeat(other, every, { leadMs: lag - offsetMs, minBeats: 1, plus });
  await dojo.page.mouse.down();
  await dojo.page.mouse.up();
  return beat;
}

/**
 * Deck B's tempo matched by hand: the slider dragged near deck A's speed, then fine-tuned with the arrow keys
 * (0.1% a press) until the two BPMs read the same, as a DJ reads the readouts. `target` is the percent wanted.
 */
export async function matchTempoByHand(dojo: Dojo, target?: number, deck: Deck = 'B') {
  const s = await dojo.snap();
  const o = s.decks[deck === 'A' ? 'B' : 'A'];
  const want = target ?? Math.round(((o.bpm * (1 + o.tempo / 100)) / s.decks[deck].bpm - 1) * 1000) / 10;
  // Drag the thumb close (slider runs +20% at the top to -20% at the bottom? read the input's own range).
  const input = dojo.control(`${deck}:tempo`).locator('input[type=range]').first();
  const { min, max, vertical, invert } = await input.evaluate((el: HTMLInputElement) => {
    const r = el.getBoundingClientRect();
    return { min: Number(el.min), max: Number(el.max), vertical: r.height > r.width, invert: getComputedStyle(el).direction === 'rtl' };
  });
  void invert;
  await dojo.dragSlider(`${deck}:tempo`, s.decks[deck].tempo, want + 0.6, { min, max, vertical, ms: 300, steps: 8 });
  // Fine-tune with the mouse wheel over the slider (0.1% a notch of 40 px), reading the tempo back like the readout.
  const box = (await input.boundingBox())!;
  await dojo.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const tempoNow = async () => {
    await dojo.page.waitForTimeout(60);
    const b = (await dojo.snap()).decks[deck];
    return b.tempo - (b.nudge ?? 0);
  };
  // Which way the wheel turns the tempo: one notch, read back.
  let up = -40; // one notch of a range control: 40 px
  const start = await tempoNow();
  await dojo.page.mouse.wheel(0, up);
  await dojo.page.waitForTimeout(150);
  const moved = (await tempoNow()) - start;
  if (moved < 0) up = -up;
  for (let i = 0; i < 80; i++) {
    const now = await tempoNow();
    const diff = Math.round((want - now) * 10);
    if (diff === 0) break;
    await dojo.page.mouse.wheel(0, diff > 0 ? up : -up);
    await dojo.page.waitForTimeout(90);
  }
  const got = await tempoNow();
  if (Math.abs(got - want) > 0.05) throw new Error(`Tempo slider ended at ${got}%, wanted ${want}%`);
  await dojo.page.mouse.move(5, 5);
}

/** The heard phase gap of `deck` (default B) against the other, in beats (−0.5..0.5; positive: early). */
export async function phase(dojo: Dojo, deck: Deck = 'B'): Promise<number> {
  return dojo.page.evaluate((deck) => {
    const d = beatNow(deck) - beatNow(deck === 'A' ? 'B' : 'A');
    return d - Math.round(d);
  }, deck);
}

/** Nudges deck B into line by ear: holds , or . for as long as the gap needs, until within `tol` beats. */
export async function nudgeIntoLine(dojo: Dojo, tol = 1 / 40, deck: Deck = 'B') {
  await dojo.select(deck);
  for (let i = 0; i < 12; i++) {
    const gap = await phase(dojo, deck);
    if (Math.abs(gap) <= tol) return gap;
    const secs = await dojo.page.evaluate(() => beatSecs('A'));
    // The nudge bends the speed 3%: hold long enough to close the gap.
    const ms = Math.min(4000, (Math.abs(gap) * secs * 1000) / 0.03);
    const key = gap > 0 ? ',' : '.';
    await dojo.page.keyboard.down(key);
    await dojo.page.waitForTimeout(ms);
    await dojo.page.keyboard.up(key);
    await dojo.page.waitForTimeout(400);
  }
  return phase(dojo, deck);
}

/** Crossfader positions: the native range runs -1 (A) to 1 (B). */
export const XF = { min: -1, max: 1 };

/** Drags the crossfader with the mouse from one value to another over `ms`. */
export async function dragCrossfader(dojo: Dojo, from: number, to: number, ms: number) {
  await dojo.dragSlider('crossfader', from, to, { ...XF, ms, steps: Math.max(2, Math.round(ms / 50)) });
}

/** Drags a channel fader (0 bottom, 1 top) with the mouse. */
export async function dragFader(dojo: Dojo, deck: Deck, from: number, to: number, ms: number) {
  await dojo.dragSlider(`${deck}:fader`, from, to, { min: 0, max: 1, vertical: true, ms, steps: Math.max(2, Math.round(ms / 50)) });
}

/** Waits until `leadMs` before deck `deck`'s heard beat number `target`. */
export async function untilBeatNo(dojo: Dojo, deck: Deck, target: number, leadMs = 0) {
  await dojo.page.evaluate(
    async ({ deck, target, leadMs }) => {
      const wait = (target - beatNow(deck)) * beatSecs(deck) * 1000 - leadMs;
      const end = performance.now() + wait;
      if (wait > 12) await new Promise((r) => setTimeout(r, wait - 10));
      while (performance.now() < end) {
        /* spin the last ms */
      }
    },
    { deck, target, leadMs },
  );
}

/**
 * Swop!: deck A's band killed (Alt) and deck B's brought back to Flat (Alt), the second one landing on deck A's
 * beat `every`·k + `plus`. Deck A is selected for the first key, deck B (key 2) for the second.
 */
export async function swopOnBeat(dojo: Dojo, band: Band, every = 4, plus = 0, out: Deck = 'A') {
  const inc: Deck = out === 'A' ? 'B' : 'A';
  await dojo.select(out);
  const lag = await dojo.inputLag();
  const now = await dojo.beat(out);
  const target = Math.ceil((now + 1.5 - plus) / every) * every + plus;
  await untilBeatNo(dojo, out, target, lag + 70);
  await dojo.press(`Alt+${KNOB_DOWN[band]}`);
  await dojo.press(inc === 'A' ? '1' : '2');
  await untilBeatNo(dojo, out, target, lag);
  await dojo.press(`Alt+${KNOB_UP[band]}`);
  return target;
}

/** Chop!: `cuts` kills of `deck`'s band on its beats (Alt down on the beat, Alt back up half a beat later). */
export async function chopOnBeats(dojo: Dojo, deck: Deck, band: Band, cuts: number, offMs = 0) {
  await dojo.select(deck);
  const lag = await dojo.inputLag();
  let target = Math.ceil((await dojo.beat(deck)) + 1);
  for (let i = 0; i < cuts; i++, target++) {
    await untilBeatNo(dojo, deck, target, lag - offMs);
    await dojo.press(`Alt+${KNOB_DOWN[band]}`);
    await untilBeatNo(dojo, deck, target + 0.5, lag);
    await dojo.press(`Alt+${KNOB_UP[band]}`);
  }
}

/** The record's centre and a point on its rim, for turning it by hand. */
async function discGeometry(dojo: Dojo, deck: Deck) {
  const box = (await dojo.control(`${deck}:disc`).boundingBox())!;
  return { cx: box.x + box.width / 2, cy: box.y + box.height / 2, r: Math.min(box.width, box.height) * 0.38 };
}

/** Grabs the record at the top of its rim (pointer down), ready to turn it. Returns a turner. */
export async function grabRecord(dojo: Dojo, deck: Deck) {
  const { cx, cy, r } = await discGeometry(dojo, deck);
  let angle = -90; // degrees, 0 = right, clockwise positive on screen
  const point = (a: number) => ({ x: cx + r * Math.cos((a * Math.PI) / 180), y: cy + r * Math.sin((a * Math.PI) / 180) });
  const p = point(angle);
  await dojo.page.mouse.move(p.x, p.y);
  await dojo.page.mouse.down();
  return {
    /** Turns the record by `degrees` (clockwise = forward; 360° = 1.8 s of track) in `steps` moves over `ms`. */
    async turn(degrees: number, ms = 0, steps = Math.max(1, Math.ceil(Math.abs(degrees) / 20))) {
      for (let i = 1; i <= steps; i++) {
        const q = point(angle + (degrees * i) / steps);
        await dojo.page.mouse.move(q.x, q.y);
        if (ms) await dojo.page.waitForTimeout(ms / steps);
      }
      angle += degrees;
    },
    async release() {
      await dojo.page.mouse.up();
    },
  };
}

/** Seconds of track per degree of the record (1 rev = 1.8 s). */
export const SECONDS_PER_DEGREE = 1.8 / 360;

/**
 * With a hand on `deck`'s record, turns it onto the nearest of its own beats (where its playhead shows blue),
 * reading where the record sits and correcting until it's within `tolMs`.
 */
export async function parkOnBeat(dojo: Dojo, deck: Deck, hand: Awaited<ReturnType<typeof grabRecord>>, tolMs = 4) {
  for (let i = 0; i < 6; i++) {
    await dojo.page.waitForTimeout(200);
    const gap = await dojo.page.evaluate((deck) => {
      const b = (window as any).__dojo.snap.decks[deck];
      const beat = 60 / b.bpm;
      const k = Math.round((b.position - b.beatOffset) / beat);
      return b.beatOffset + k * beat - b.position;
    }, deck);
    if (Math.abs(gap) * 1000 <= tolMs) return;
    await hand.turn(gap / SECONDS_PER_DEGREE, 60, 2);
  }
}

/**
 * Lines `deck`'s kicks up with `other`'s on the record, no nudge (a nudge counts as a sync, so no Marsta!): grabs
 * it, parks it on one of its own beats and lets go on `other`'s same beat of the bar, `lateMs` after it.
 */
export async function lineUpOnRecord(dojo: Dojo, deck: Deck, other: Deck, lateMs = 0) {
  const hand = await grabRecord(dojo, deck);
  await parkOnBeat(dojo, deck, hand);
  const lag = await dojo.inputLag();
  // Let go on the same beat of the bar as the one parked on, so the bars line up too (★★★).
  const parked = Math.round(await dojo.beat(deck));
  let target = Math.ceil((await dojo.beat(other)) + 0.6);
  while ((((target - parked) % 4) + 4) % 4) target += 1;
  await untilBeatNo(dojo, other, target, lag - lateMs);
  await hand.release();
}
