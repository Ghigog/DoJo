/**
 * The end-to-end harness: opens the real app with `?e2e` (which exposes `window.__dojo`, the trick engine's
 * events, the last snapshot and the coach's views), loads the test tracks into the decks and drives the
 * controls the way a player does: mouse drags and scrolls on the knobs, faders and record, key taps and
 * glides (with Shift and Alt), the deck buttons. Timing comes from the heard playhead, as a DJ times by ear.
 */
import { expect, type Locator, type Page } from '@playwright/test';
import { TRACK_A, TRACK_B, type TestTrack } from './tracks';

export type Deck = 'A' | 'B';
export type Band = 'low' | 'mid' | 'high';

export interface Entry {
  key: string;
  kind: 'trick' | 'combo';
  id: string;
  band?: Band;
  name: string;
  points: number;
  stars?: number;
  mods: string[];
  called?: boolean;
}

export interface TrickEvent {
  type: 'open' | 'trick' | 'land' | 'bail' | 'cancel' | 'heat' | 'progress';
  at: number;
  beatA?: number | null;
  entries?: Entry[];
  line?: Entry[];
  upgrade?: boolean;
  id?: string;
  detail?: string;
  total?: number;
  heatGain?: number;
  items?: { key: string; hint?: string; value: number }[];
}

export interface OpenOptions {
  /** Output latency to report (seconds), like Bluetooth headphones: the engine judges what's heard. */
  latency?: number;
  tracks?: [TestTrack, TestTrack];
  /** localStorage entries set before the app starts. */
  storage?: Record<string, string>;
  /** More of the address after `?e2e` ("&survival-fast"). */
  query?: string;
}

export class Dojo {
  constructor(readonly page: Page) {}

  static async open(page: Page, options: OpenOptions = {}): Promise<Dojo> {
    const { latency, tracks = [TRACK_A, TRACK_B], storage = {}, query = '' } = options;
    await page.addInitScript(
      ({ latency, storage }) => {
        for (const [k, v] of Object.entries(storage)) localStorage.setItem(k, v);
        if (latency !== undefined) {
          Object.defineProperty(AudioContext.prototype, 'outputLatency', { get: () => latency, configurable: true });
        }
      },
      { latency, storage },
    );
    await page.addInitScript(PAGE_HELPERS);
    await page.goto(`/?e2e${query}`);
    const dojo = new Dojo(page);
    const inputs = page.locator('.dojo-deck input[type=file]');
    for (const [i, t] of tracks.entries()) {
      await inputs.nth(i).setInputFiles({ name: t.name, mimeType: 'audio/wav', buffer: t.wav });
    }
    await page.waitForFunction(
      ([a, b]) => {
        const s = (window as any).__dojo?.snap;
        return s && s.decks.A.bpm === a && s.decks.B.bpm === b;
      },
      [tracks[0].bpm, tracks[1].bpm],
      { timeout: 30_000 },
    );
    // A click on empty space unlocks audio, as a first gesture does.
    await page.mouse.click(5, 5);
    return dojo;
  }

  // ---- Reading what happened ----

  snap(): Promise<any> {
    return this.page.evaluate(() => (window as any).__dojo.snap);
  }

  events(): Promise<TrickEvent[]> {
    return this.page.evaluate(() => (window as any).__dojo.events);
  }

  /** Every trick and combo entry scored so far (upgrades included). */
  async entries(): Promise<Entry[]> {
    return (await this.events()).filter((e) => e.type === 'trick').flatMap((e) => e.entries ?? []);
  }

  /** The best stars a line key earned (0 when not landed; 4 for a gold special or combo, which has none). */
  async stars(key: string): Promise<number> {
    const hits = (await this.entries()).filter((e) => e.key === key);
    if (!hits.length) return 0;
    return Math.max(...hits.map((e) => e.stars ?? 4));
  }

  /** Where the inputs landed on the decks' heard beats. */
  inputs(): Promise<{ type: string; key?: string; A: number; B: number }[]> {
    return this.page.evaluate(() => (window as any).__inputs);
  }

  /**
   * How many ms the last `type` input (with `key`, for keys) landed after the nearest beat of `deck` that is a
   * multiple of `every` (negative = before it), as the heard beat read at that moment.
   */
  async inputOffMs(type: 'keydown' | 'pointerdown' | 'pointerup', key: string | null, deck: Deck = 'A', every = 1): Promise<number> {
    return this.page.evaluate(({ type, key, deck, every }) => {
      const all = ((window as any).__inputs as { type: string; key?: string; A: number; B: number }[])
        .filter((i) => i.type === type && (key === null || i.key === key));
      const b = all[all.length - 1][deck as 'A' | 'B'];
      return (b - Math.round(b / every) * every) * beatSecs(deck) * 1000;
    }, { type, key, deck, every });
  }

  /** How many ms after the nearest beat of deck A the engine read the trick `key` (from its event), or null. */
  async trickOffMs(key: string): Promise<number | null> {
    await expect.poll(async () => (await this.entries()).some((e) => e.key === key), { timeout: 5_000 }).toBe(true).catch(() => undefined);
    const e = (await this.events()).find((x) => x.type === 'trick' && x.entries?.some((y) => y.key === key));
    if (e?.beatA == null) return null;
    return (e.beatA - Math.round(e.beatA)) * 500; // deck A runs at 120 BPM
  }

  async bails(): Promise<TrickEvent[]> {
    return (await this.events()).filter((e) => e.type === 'bail');
  }

  /** A readable summary of what the engine said, for failure messages. */
  async story(): Promise<string> {
    const ev = await this.events();
    const t0 = (await this.inputs())[0] ? 0 : 0;
    return ev
      .filter((e) => e.type !== 'heat' && (e.type !== 'progress' || process.env.E2E_VERBOSE))
      .map((e) => {
        const t = (e.at - t0).toFixed(2) + (e.beatA != null ? ` (A${e.beatA.toFixed(3)})` : '');
        if (e.type === 'trick') return `${t} trick ${(e.entries ?? []).map((x) => `${x.key}${x.stars ? '★' + x.stars : ''}${x.called ? ' called' : ''}`).join(', ')}${e.upgrade ? ' (upgrade)' : ''}`;
        if (e.type === 'bail') return `${t} BAIL ${e.id} ${e.detail ?? ''}`;
        if (e.type === 'land') return `${t} land ${e.total}`;
        return `${t} ${e.type}`;
      })
      .join('\n') + '\ninputs: ' + (await this.inputs()).slice(-6).map((i) => `${i.key ?? i.type}@A${i.A.toFixed(3)}`).join(' ');
  }

  /** Waits until a line key has landed with at least `stars` (4 = a gold special or combo). */
  async expectTrick(key: string, stars = 1, timeout = 30_000) {
    try {
      await expect.poll(() => this.stars(key), { timeout, intervals: [200] }).toBeGreaterThanOrEqual(stars);
    } catch {
      throw new Error(`${key} did not land with ${stars}★ (got ${await this.stars(key)}).\n${await this.story()}`);
    }
  }

  /** The line key landed with exactly `stars`. */
  async expectStars(key: string, stars: number, timeout = 30_000) {
    await this.expectTrick(key, stars, timeout);
    const got = await this.stars(key);
    if (got !== stars) throw new Error(`${key} landed with ${got}★, expected exactly ${stars}★.\n${await this.story()}`);
  }

  async expectNoBail() {
    const b = await this.bails();
    if (b.length) throw new Error(`Unexpected bail: ${b.map((x) => `${x.id} ${x.detail ?? ''}`).join('; ')}\n${await this.story()}`);
  }

  // ---- Controls ----

  control(key: string): Locator {
    return this.page.locator(`[data-coach="${key}"]`).first();
  }

  /** Selects a deck the way a player does: a click on its badge. */
  async select(deck: Deck) {
    // A click while a hand holds a record would let go of it, so only click when the deck isn't selected yet.
    if ((await this.snap())?.selected === deck) return;
    await this.control(`${deck}:badge`).click();
  }

  async press(key: string) {
    await this.page.keyboard.press(key);
  }

  async play(deck: Deck) {
    await this.control(`${deck}:play`).click();
  }

  async sync(deck: Deck) {
    await this.control(`${deck}:sync`).click();
  }

  /** Mixer values as the engine reads them. */
  async mix(): Promise<{ crossfader: number; A: { volume: number; eq: Record<Band, number> }; B: { volume: number; eq: Record<Band, number> } }> {
    const s = await this.snap();
    return { crossfader: s.crossfader, A: s.decks.A, B: s.decks.B };
  }

  /**
   * Drags a slider's thumb (crossfader, channel fader or tempo) to a value with the mouse, in `steps` moves
   * spread over `ms`. Sliders are native range inputs: the value follows the pointer along the track.
   */
  async dragSlider(key: string, from: number, to: number, opts: { min: number; max: number; vertical?: boolean; ms?: number; steps?: number }) {
    const el = this.control(key);
    const input = el.locator('input[type=range]').first();
    const target = (await input.count()) ? input : el;
    const box = (await target.boundingBox())!;
    const { min, max, vertical = false, ms = 300, steps = 10 } = opts;
    const at = (v: number) => {
      const f = (v - min) / (max - min);
      // The thumb's centre runs from half a thumb in at each end; ~8 px is close enough for a native range.
      const inset = 8;
      return vertical
        ? { x: box.x + box.width / 2, y: box.y + box.height - inset - f * (box.height - 2 * inset) }
        : { x: box.x + inset + f * (box.width - 2 * inset), y: box.y + box.height / 2 };
    };
    const a = at(from);
    await this.page.mouse.move(a.x, a.y);
    await this.page.mouse.down();
    for (let i = 1; i <= steps; i++) {
      const p = at(from + ((to - from) * i) / steps);
      await this.page.mouse.move(p.x, p.y);
      if (ms) await this.page.waitForTimeout(ms / steps);
    }
    await this.page.mouse.up();
  }

  /** Turns a knob (EQ) by a vertical mouse drag, 160 px per full turn, over `ms`. */
  async dragKnob(key: string, delta: number, opts: { ms?: number; steps?: number } = {}) {
    const { ms = 200, steps = 8 } = opts;
    const box = (await this.control(key).boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const px = (delta / 2) * 160;
    await this.page.mouse.move(x, y);
    await this.page.mouse.down();
    for (let i = 1; i <= steps; i++) {
      await this.page.mouse.move(x, y - (px * i) / steps);
      if (ms) await this.page.waitForTimeout(ms / steps);
    }
    await this.page.mouse.up();
  }

  /** Scrolls the mouse wheel over a control: negative `notches` scroll down (turn down). */
  async scroll(key: string, notches: number) {
    const box = (await this.control(key).boundingBox())!;
    await this.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    for (let i = 0; i < Math.abs(notches); i++) {
      await this.page.mouse.wheel(0, notches < 0 ? 100 : -100);
      await this.page.waitForTimeout(30);
    }
  }

  // ---- Time, by the heard beat ----

  /** The deck's heard beat now (fractional, from beat 1 of its first bar). */
  async beat(deck: Deck): Promise<number> {
    return this.page.evaluate((deck) => beatNow(deck), deck);
  }

  /**
   * Waits until `leadMs` before the next heard beat of `deck` that is a multiple of `every` beats (1: any beat,
   * 4: a bar's first beat, 32: an 8-bar section's), at least `minBeats` from now. Returns that beat's number.
   */
  async untilBeat(deck: Deck, every = 1, { leadMs = 0, minBeats = 0.25, plus = 0 } = {}): Promise<number> {
    return this.page.evaluate(
      async ({ deck, every, leadMs, minBeats, plus }) => {
        const now = beatNow(deck);
        const target = Math.ceil((now + minBeats - plus) / every) * every + plus;
        const secs = beatSecs(deck);
        const wait = (target - now) * secs * 1000 - leadMs;
        const end = performance.now() + wait;
        if (wait > 12) await new Promise((r) => setTimeout(r, wait - 10));
        while (performance.now() < end) {
          /* the last few ms, spun for precision */
        }
        return target;
      },
      { deck, every, leadMs, minBeats, plus },
    );
  }

  /** Waits a number of beats of `deck`, by its playing tempo. */
  async waitBeats(deck: Deck, beats: number) {
    const secs = await this.page.evaluate((d) => beatSecs(d), deck);
    await this.page.waitForTimeout(beats * secs * 1000);
  }

  /** Round trip of one input to the page, measured: subtracted when timing an input on a beat. */
  async inputLag(): Promise<number> {
    const t0 = Date.now();
    for (let i = 0; i < 5; i++) await this.page.evaluate(() => 0);
    return (Date.now() - t0) / 10;
  }
}

/** Helpers defined in the page: the heard beat projected from the last snapshot to now. */
export const PAGE_HELPERS = () => {
  const w = window as any;
  // Where each key press and pointer press landed on deck A's heard beat, for checking the harness's timing.
  w.__inputs = [];
  for (const type of ['keydown', 'pointerdown', 'pointerup'] as const) {
    addEventListener(type, (e: any) => {
      try {
        w.__inputs.push({ type, key: e.key, A: w.beatNow('A'), B: w.beatNow('B') });
      } catch { /* no snapshot yet */ }
    }, true);
  }
  const d = (deck: string) => w.__dojo.snap.decks[deck];
  w.beatSecs = (deck: string) => {
    const x = d(deck);
    return 60 / (x.bpm * (1 + x.tempo / 100));
  };
  w.beatNow = (deck: string) => {
    const s = w.__dojo.snap;
    const x = s.decks[deck];
    const base = ((x.position - x.beatOffset) * x.bpm) / 60;
    if (!x.playing) return base;
    return base + (performance.now() / 1000 - s.t) / w.beatSecs(deck);
  };
};

declare global {
  function beatNow(deck: string): number;
  function beatSecs(deck: string): number;
}

/**
 * Plays a timed move on a freshly opened app up to `tries` times, until `attempt` says its input landed where it
 * aimed (true). A shared CI runner can lose 10-100 ms to a hiccup now and then, which says nothing about the
 * app, so a try that missed its own timing is played again rather than judged.
 */
export async function timedTry(page: Page, tries: number, attempt: (dojo: Dojo) => Promise<boolean>, options: OpenOptions = {}): Promise<Dojo> {
  for (let i = 1; ; i++) {
    const dojo = await Dojo.open(page, options);
    if ((await attempt(dojo)) || i >= tries) return dojo;
  }
}
