import { expect, test, type Page } from '@playwright/test';
import { Dojo, type Band, type Deck } from './dojo';
import {
  chopOnBeats, dragCrossfader, dragFader, grabRecord, matchTempoByHand, nudgeIntoLine, parkOnBeat, playOnBeat, snapEq,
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

/** Plays the step the coach has open. */
async function perform(dojo: Dojo, v: View, log: string[]) {
  const page = dojo.page;
  const out = v.out ?? 'A';
  const inc = other(out);
  const id = v.stepId!;
  log.push(`${v.title} · ${id}: ${v.text}`);
  const s = await mixOf(dojo);
  switch (id) {
    case 'meet-deck':
      return;
    case 'pick-in':
      return dojo.select(inc);
    case 'pick-out':
      return dojo.press(out === 'A' ? 'ArrowLeft' : 'ArrowRight');
    case 'xfade-out':
      return dragCrossfader(dojo, s.crossfader, out === 'A' ? -1 : 1, 600);
    case 'in-volume-up':
      return dragFader(dojo, inc, s.decks[inc].volume, 0.9, 500);
    case 'fader-key-down':
      await dojo.select(inc);
      for (let i = 0; i < 6 && (await mixOf(dojo)).decks[inc].volume > 0.05; i++) {
        await dojo.press('ArrowDown');
        await page.waitForTimeout(700);
      }
      return;
    case 'fader-key-up':
      await dojo.select(inc);
      for (let i = 0; i < 6 && (await mixOf(dojo)).decks[inc].volume < 0.8; i++) {
        await dojo.press('ArrowUp');
        await page.waitForTimeout(700);
      }
      return;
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
    case 'eq-drag':
      return dojo.dragKnob(`${inc}:low`, -0.5, { ms: 300 });
    case 'eq-scroll':
      for (let i = 0; i < 20 && (await mixOf(dojo)).decks[inc].eq.low < -0.1; i++) await dojo.scroll(`${inc}:low`, 1);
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
    case 'in-low-down':
      return snapEq(dojo, inc, 'low', 'down');
    case 'out-low-down':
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
    case 'do-kat-fader': {
      await dojo.select(out);
      const lag = await dojo.inputLag();
      await dojo.untilBeat(out, 1, { leadMs: lag, minBeats: 1 });
      return dojo.press('Alt+ArrowDown');
    }
    case 'do-wosha:high': {
      const secs = await page.evaluate((d) => beatSecs(d), out);
      return dojo.dragKnob(`${out}:high`, -1 - s.decks[out].eq.high, { ms: 9 * secs * 1000 * 1.1, steps: 80 });
    }
    case 'do-chop:low':
      return chopOnBeats(dojo, out, 'low', 5);
    case 'do-swop:low':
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

/** Plays one group of lessons from the picker to its end. Returns each lesson's stars and the coach's fixes. */
async function playGroup(dojo: Dojo, group: string, first: number, lessons: number) {
  const page = dojo.page;
  await page.locator('.dojo-tutorial-toggle').click();
  await page.locator(`.dojo-lesson-card[data-group="${group}"] .dojo-lesson-card-start`).click();
  const log: string[] = [];
  const fixes: string[] = [];
  const results: string[] = [];
  let done = '';
  let lastFix = '';
  const seen = new Set<number>();
  const deadline = Date.now() + lessons * 150_000;
  while (Date.now() < deadline) {
    const v = await viewOf(page);
    if (!v || !v.on) break;
    // The group's own lessons only: once it ends, the bubble can show where the next group would start.
    if (v.group !== group) {
      if (seen.size) break;
    } else if (v.title !== 'All done' && v.lesson >= first && v.lesson < first + lessons) seen.add(v.lesson);
    if (v.card) {
      const c = v.card;
      if (c.kind === 'result') results.push(`${c.title} ${c.term}`);
      if (c.kind === 'fail') fixes.push(`${v.title}: ${c.title} · ${c.term} · ${c.text}`);
      await page.waitForTimeout(400);
      await page.locator('.dojo-tutorial-card-ok').click();
      await page.waitForTimeout(300);
      done = '';
      if (c.kind === 'result' && v.lesson >= first + lessons) break; // the result card shows the next index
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
  return { log, fixes, results, final, seen: [...seen].sort((a, b) => a - b) };
}

const GROUPS = [
  { group: 'fade', name: 'Fade', first: 0, lessons: 4 },
  { group: 'eq', name: 'EQ', first: 4, lessons: 3 },
  { group: 'deck', name: 'Deck', first: 7, lessons: 3 },
  { group: 'special', name: 'Combos & specials', first: 10, lessons: 9 },
] as const;

for (const g of GROUPS) {
  test(`Teach me: the ${g.name} lessons, start to finish`, async ({ page }) => {
    test.setTimeout(g.lessons * 170_000);
    const dojo = await Dojo.open(page);
    await dojo.play('A');
    await page.waitForTimeout(6500);
    const run = await playGroup(dojo, g.group, g.first, g.lessons);
    test.info().annotations.push({ type: 'results', description: run.results.join(' | ') });
    test.info().annotations.push({ type: 'fixes', description: run.fixes.join(' | ') || 'none' });
    const stars = run.final?.stars ?? [];
    expect(run.seen.length, `lessons played: ${run.seen.join(', ')}; results: ${run.results.join(' | ')}`).toBe(g.lessons);
    const missing = run.seen.filter((i) => !stars[i]);
    expect(missing, `Lessons not landed: ${missing.join(', ')}\nFixes: ${run.fixes.join('\n')}\nSteps:\n${run.log.slice(-15).join('\n')}`).toEqual([]);
  });
}
