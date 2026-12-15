import { expect, test, type Page } from '@playwright/test';
import { Dojo, type Band, type Deck } from './dojo';
import {
  chopOnBeats, dragCrossfader, dragFader, grabRecord, lineUpOnRecord, matchTempoByHand, nudgeIntoLine, parkOnBeat, playOnBeat, snapEq,
  snapFader, swopOnBeat, untilBeatNo,
} from './moves';

/**
 * Teach me, start to finish: each group of lessons is started from the picker and played through by following
 * the coach, one step at a time, with the app's own controls. Every lesson must land.
 */

interface View {
  on: boolean;
  lesson: number;
  total: number;
  title: string;
  text: string;
  hint: string | null;
  tone: 'say' | 'praise' | 'fix' | 'result' | 'done';
  stepId: string | null;
  out: Deck | null;
  stars: (number | null)[];
  card: { kind: 'intro' | 'result' | 'fail'; title: string; term: string; text: string } | null;
}

const viewOf = (page: Page): Promise<View | null> => page.evaluate(() => (window as any).__dojo.tutor);
const other = (d: Deck): Deck => (d === 'A' ? 'B' : 'A');

async function mixOf(dojo: Dojo) {
  return (await dojo.snap()) as { crossfader: number; decks: Record<Deck, { playing: boolean; volume: number; eq: Record<Band, number>; position: number; cue: number }> };
}

/** The crossfader's gain for a deck (equal power), as the lessons judge a deck's volume. */
const xfGain = (x: number, d: Deck) => {
  const t = (x + 1) / 2;
  return d === 'A' ? Math.cos((t * Math.PI) / 2) : Math.sin((t * Math.PI) / 2);
};

/** Brings `deck` in: its fader to 80% (Alt+↑) and, if the crossfader leans away from it, the crossfader centred (C). */
async function bringIn(dojo: Dojo, deck: Deck) {
  const s = await mixOf(dojo);
  // A quick key glide (four taps of ↑: about 2 s), not a slam, which scores as a Kat! cut on its own, and not a
  // mouse drag, which would let go of a record the mouse is holding.
  if (s.decks[deck].volume < 0.75) {
    await dojo.select(deck);
    for (let i = 0; i < 4; i++) await dojo.press('ArrowUp');
    await expect.poll(async () => (await mixOf(dojo)).decks[deck].volume, { timeout: 5_000 }).toBeGreaterThan(0.75);
  }
  if (xfGain(s.crossfader, deck) < 0.6) await dojo.press('KeyC');
}

/** Takes `deck` out of the room with a smooth fader drag (not a slam, which would be a cut). */
async function fadeOut(dojo: Dojo, deck: Deck) {
  const v = (await mixOf(dojo)).decks[deck].volume;
  if (v > 0.05) await dragFader(dojo, deck, v, 0, 1500);
}

/** The record held under the mouse between the Basics' hold step and its let-go. */
let held: Awaited<ReturnType<typeof grabRecord>> | null = null;

/** Reads deck `deck`'s tempo slider: its range, and which way it lies. */
async function tempoSlider(dojo: Dojo, deck: Deck) {
  const input = dojo.control(`${deck}:tempo`).locator('input[type=range]').first();
  const box = await input.evaluate((el: HTMLInputElement) => {
    const r = el.getBoundingClientRect();
    return { min: Number(el.min), max: Number(el.max), vertical: r.height > r.width };
  });
  return { input, ...box };
}

/** Plays the step the coach has open. */
async function perform(dojo: Dojo, v: View, log: string[]) {
  const page = dojo.page;
  const out = v.out ?? 'A';
  const inc = other(out);
  const id = v.stepId!;
  log.push(`${v.title} · ${id}: ${v.text}`);
  const s = await mixOf(dojo);
  switch (id) {
    // Basics: every control on the lesson's own deck, `out`.
    case 'play-out':
    case 'b-play':
      if (s.decks[out].playing) return;
      await dojo.select(out);
      return dojo.press('Space');
    case 'b-stop':
      await dojo.select(out);
      return dojo.press('Space');
    case 'b-cue':
      await dojo.select(out);
      return dojo.press('KeyS');
    case 'b-to-cue':
      await dojo.select(out);
      if (!s.decks[out].playing) await dojo.press('Space');
      await page.waitForTimeout(1500);
      return dojo.press('KeyX');
    case 'b-fader-down':
      return dragFader(dojo, out, s.decks[out].volume, 0, 500);
    case 'b-fader-up':
      await dojo.select(out);
      for (let i = 0; i < 6 && (await mixOf(dojo)).decks[out].volume < 0.8; i++) {
        await dojo.press('ArrowUp');
        await page.waitForTimeout(700);
      }
      return;
    case 'b-xfade-in':
      return dojo.press(inc === 'A' ? 'Alt+KeyA' : 'Alt+KeyD');
    case 'b-xfade-out':
      return dojo.press(out === 'A' ? 'Alt+KeyA' : 'Alt+KeyD');
    case 'b-xfade-centre':
      return dojo.press('KeyC');
    case 'b-eq-drag':
      return dojo.dragKnob(`${out}:low`, -0.5, { ms: 300 });
    case 'b-eq-scroll':
      for (let i = 0; i < 20 && (await mixOf(dojo)).decks[out].eq.low < -0.1; i++) await dojo.scroll(`${out}:low`, 1);
      return;
    case 'b-eq-key':
      await dojo.select(out);
      await dojo.press('KeyN');
      await dojo.press('KeyN');
      await expect.poll(async () => (await mixOf(dojo)).decks[out].eq.low, { timeout: 8000 }).toBeLessThanOrEqual(-0.7);
      return;
    case 'b-eq-flat':
      return dojo.press(out === 'A' ? 'KeyQ' : 'KeyE');
    case 'b-scratch-drag': {
      const hand = await grabRecord(dojo, out);
      await hand.turn(160, 400, 8);
      return hand.release();
    }
    case 'b-scratch-scroll':
      return dojo.scroll(`${out}:disc`, 4);
    case 'b-hold':
      held = await grabRecord(dojo, out);
      await page.waitForTimeout(1200);
      return;
    case 'b-let-go':
      await held?.release();
      held = null;
      return;
    case 'b-tempo-up': {
      const t = await tempoSlider(dojo, out);
      return dojo.dragSlider(`${out}:tempo`, 0, 4, { min: t.min, max: t.max, vertical: t.vertical, ms: 300, steps: 8 });
    }
    case 'b-tempo-reset': {
      const box = (await (await tempoSlider(dojo, out)).input.boundingBox())!;
      return page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
    }
    case 'b-nudge':
      await dojo.select(out);
      await page.keyboard.down('Period');
      await page.waitForTimeout(1200);
      return page.keyboard.up('Period');
    case 'pick-in':
      return dojo.select(inc);
    case 'pick-out':
      return dojo.press(out === 'A' ? 'ArrowLeft' : 'ArrowRight');
    case 'xfade-out':
      return dragCrossfader(dojo, s.crossfader, out === 'A' ? -1 : 1, 600);
    case 'in-volume-up':
      return dragFader(dojo, inc, s.decks[inc].volume, 0.9, 500);
    case 'fader-down':
      if (s.decks[inc].volume > 0.05) await snapFader(dojo, inc, 'down');
      if (s.decks[inc].volume > 0.05 && (await mixOf(dojo)).decks[inc].volume > 0.05) await snapFader(dojo, inc, 'down');
      return;
    case 'play-in':
      return playOnBeat(dojo, inc, 4);
    case 'sync':
      return dojo.sync(inc);
    case 'align':
      await page.waitForTimeout(3000); // the new deck's clock settles before its kicks are read
      await nudgeIntoLine(dojo, 1 / 40, inc);
      return;
    case 'align-hand':
      await page.waitForTimeout(3000);
      await lineUpOnRecord(dojo, inc, out);
      return;
    case 'kill-in-low':
      await dojo.select(inc);
      await dojo.press('KeyN');
      await dojo.press('KeyN');
      await dojo.press('KeyN');
      await expect.poll(async () => (await mixOf(dojo)).decks[inc].eq.low, { timeout: 8000 }).toBeLessThanOrEqual(-0.9);
      return;
    case 'bring-in-up':
    case 'do-marsta':
      return bringIn(dojo, inc);
    case 'cue-beat':
    case 'cue-phrase':
      if (s.decks[inc].playing) {
        await dojo.select(inc);
        await dojo.press('Space');
      }
      await dojo.select(inc);
      await dojo.press('KeyX'); // back to the cue (0:00, beat 1 of the first section)
      return;
    case 'open-paused':
      return bringIn(dojo, inc);
    case 'in-low-up':
      if (s.decks[inc].eq.low < -0.1) await snapEq(dojo, inc, 'low', 'up');
      return;
    // Landed with the playing deck's EQ still down: put it back before the result.
    case 'eq-up':
      for (const band of ['low', 'mid', 'high'] as const) if (s.decks[inc].eq[band] < -0.1) await snapEq(dojo, inc, band, 'up');
      return;
    case 'in-low-down':
      return snapEq(dojo, inc, 'low', 'down');
    case 'keep-out-low-down':
      if (s.decks[out].eq.low <= -0.7) return;
      return snapEq(dojo, out, 'low', 'down');
    case 'out-low-down':
    case 'kill-out-low':
      return snapEq(dojo, out, 'low', 'down');
    case 'kill-in-all':
      await snapEq(dojo, inc, 'low', 'down');
      await snapEq(dojo, inc, 'high', 'down');
      return dojo.dragKnob(`${inc}:mid`, -0.8 - s.decks[inc].eq.mid, { ms: 200 });
    case 'tempo-off':
      return; // the coach detunes the deck itself
    case 'match-ear':
      return matchTempoByHand(dojo, undefined, inc);
    case 'do-raida':
      return dragCrossfader(dojo, s.crossfader, inc === 'A' ? -1 : 1, 4500);
    case 'do-raida-fader':
      return dragFader(dojo, out, s.decks[out].volume, 0, 5000);
    case 'do-blenda':
      return;
    case 'do-drop':
      return playOnBeat(dojo, inc, 1);
    case 'do-dabbul':
      return playOnBeat(dojo, inc, 32);
    case 'do-kat': {
      const lag = await dojo.inputLag();
      await dojo.untilBeat(out, 1, { leadMs: lag, minBeats: 1 });
      return dojo.press(inc === 'B' ? 'Alt+KeyD' : 'Alt+KeyA');
    }
    case 'do-wosha:high':
    case 'do-wosha:mid':
    case 'do-wosha:low': {
      const band = id.slice('do-wosha:'.length) as 'high' | 'mid' | 'low';
      const secs = await page.evaluate((d) => beatSecs(d), out);
      await dojo.dragKnob(`${out}:${band}`, -1 - s.decks[out].eq[band], { ms: 9 * secs * 1000 * 1.1, steps: 80 });
      if (band === 'low') await snapEq(dojo, inc, 'low', 'up');
      return;
    }
    case 'do-chop:low':
      return chopOnBeats(dojo, out, 'low', 5);
    case 'do-swop:low':
      // Tea!: the old Low already down (the last chop), so the swap is just the new Low up, at once.
      if (s.decks[out].eq.low <= -0.7) return snapEq(dojo, inc, 'low', 'up');
      return swopOnBeat(dojo, 'low', 4, 0, out);
    case 'do-swop:high':
      return swopOnBeat(dojo, 'high', 4, 0, out);
    case 'do-swop:mid':
      return swopOnBeat(dojo, 'mid', 4, 0, out);
    case 'do-backwud': {
      const target = Math.ceil((await dojo.beat(inc)) + 2);
      await untilBeatNo(dojo, inc, target - 1.2);
      const hand = await grabRecord(dojo, out);
      await hand.turn(-380, 150, 19);
      await hand.release();
      await dojo.select(out);
      const lag = await dojo.inputLag();
      await untilBeatNo(dojo, inc, target, lag);
      return dojo.press('Alt+ArrowDown');
    }
    case 'do-scratcha': {
      await dojo.select(inc);
      const hand = await grabRecord(dojo, inc);
      for (let i = 0; i < 3; i++) {
        await hand.turn(-40, 120, 4);
        await hand.turn(40, 120, 4);
      }
      await bringIn(dojo, inc);
      await parkOnBeat(dojo, inc, hand);
      const lag = await dojo.inputLag();
      await untilBeatNo(dojo, out, Math.ceil((await dojo.beat(out)) + 0.6), lag);
      return hand.release();
    }
    case 'land': {
      // Hand the bass over if the new deck's Low is still down, then fade the old deck out.
      if (s.decks[inc].eq.low <= -0.7 && s.decks[out].eq.low > -0.7) await swopOnBeat(dojo, 'low', 1, 0, out);
      else if (s.decks[inc].eq.low <= -0.7) await snapEq(dojo, inc, 'low', 'up');
      return fadeOut(dojo, out);
    }
    default:
      throw new Error(`No move for step ${id} ("${v.text}")`);
  }
}

/**
 * Plays one lesson, started from its row in the Teach me picker, until its result card. Returns the stars it
 * landed with (null if not) and the coach's fixes along the way.
 */
async function playLesson(dojo: Dojo, group: string, first: number, index: number) {
  const page = dojo.page;
  await page.locator('.dojo-tutorial-toggle').click();
  await page.locator(`.dojo-lesson-card[data-group="${group}"] .dojo-lesson-card-go`).nth(index - first).click();
  const log: string[] = [];
  const fixes: string[] = [];
  let done = '';
  let lastFix = '';
  let result = '';
  const deadline = Date.now() + 170_000;
  while (Date.now() < deadline) {
    const v = await viewOf(page);
    if (!v || !v.on) break;
    if (v.card) {
      const c = v.card;
      if (c.kind === 'fail') fixes.push(`${v.title}: ${c.title} · ${c.term} · ${c.text}`);
      if (c.kind === 'result') {
        result = `${c.title} ${c.term}`;
        break;
      }
      await page.waitForTimeout(400);
      await page.locator('.dojo-tutorial-card-ok').click();
      await page.waitForTimeout(300);
      done = '';
      continue;
    }
    if (v.tone === 'fix' && v.text !== lastFix) {
      fixes.push(`${v.title} · ${v.stepId}: ${v.text}`);
      lastFix = v.text;
      done = '';
    }
    const key = `${v.lesson}:${v.stepId}`;
    if (v.stepId && key !== done) {
      done = key;
      await perform(dojo, v, log);
    }
    await page.waitForTimeout(250);
  }
  const final = await viewOf(page);
  return { log, fixes, result, stars: final?.stars?.[index] ?? null };
}

/** The picker's order: Basics, Fade, EQ, Deck, then Combos & specials (TUTORIAL in src/game/tutorial/lessons.ts). */
const GROUPS = [
  { group: 'basics', first: 0, titles: ['Play & cue', 'Faders & crossfader', 'EQ knobs', 'The record', 'Tempo & nudge'] },
  { group: 'fade', first: 5, titles: ['Raida!', 'Blenda!', 'Drop!', 'Kat!'] },
  { group: 'eq', first: 9, titles: ['Swop!', 'Wosha!', 'Chop!'] },
  { group: 'deck', first: 12, titles: ['Marsta!', 'Backwud!', 'Scratcha!'] },
  { group: 'special', first: 15, titles: ['Dabbul Drop!', 'Kickflip!', 'Trippul Swop!', 'Weeva!', 'Pull Up!', 'Tea!', 'Proper Old Skool!', 'Dabbul Trabbul!', 'Kat Froat!'] },
] as const;

/** CI runs the lessons as parallel jobs, one per part (`-g "[part N]"`), each lesson in part index % PARTS. */
const PARTS = 6;

for (const g of GROUPS) {
  g.titles.forEach((title, k) => {
    const index = g.first + k;
    test(`Teach me [part ${index % PARTS}]: ${title} lesson, start to finish`, async ({ page }) => {
      test.setTimeout(200_000);
      const dojo = await Dojo.open(page);
      await dojo.play('A');
      await page.waitForTimeout(6500);
      const run = await playLesson(dojo, g.group, g.first, index);
      test.info().annotations.push({ type: 'result', description: run.result || 'none' });
      test.info().annotations.push({ type: 'fixes', description: run.fixes.join(' | ') || 'none' });
      expect(run.stars, `${title} not landed\nFixes: ${run.fixes.join('\n')}\nSteps:\n${run.log.slice(-15).join('\n')}`).toBeTruthy();
    });
  });
}
