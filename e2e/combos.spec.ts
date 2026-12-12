import { test } from '@playwright/test';
import { Dojo, timedTry } from './dojo';
import {
  chopOnBeats, dragCrossfader, grabRecord, matchTempoByHand, nudgeIntoLine, playOnBeat, parkOnBeat, setupMix,
  snapEq, snapFader, swopOnBeat, untilBeatNo,
} from './moves';

/** A synced blend, deck B's Low killed. */
async function blend(dojo: Dojo, killB: ('low' | 'mid' | 'high')[] = ['low']) {
  await setupMix(dojo, { killB });
  await snapFader(dojo, 'B', 'up');
  await dojo.waitBeats('A', 2);
}

test('Kickflip!: a crossfader ride with a Low swap in the middle', async ({ page }) => {
  const dojo = await Dojo.open(page);
  await page.keyboard.press('Alt+KeyA');
  await setupMix(dojo, { bDown: false, killB: ['low'] });
  await dragCrossfader(dojo, -1, -0.2, 2500);
  await swopOnBeat(dojo, 'low', 1);
  await dragCrossfader(dojo, -0.2, 1, 2500);
  await dojo.expectTrick('combo:kickflip', 4, 15_000);
  await dojo.expectNoBail();
});

test('Trippul Swop!: a blend, then Lows, Highs and Mids swapped a bar apart', async ({ page }) => {
  const dojo = await Dojo.open(page);
  await setupMix(dojo, { killB: ['low', 'high'] });
  // Deck B's Mid just above the bottom (a killed Low and Mid would leave it unheard).
  await dojo.dragKnob('B:mid', -0.8, { ms: 200 });
  await snapFader(dojo, 'B', 'up');
  await dojo.waitBeats('A', 6);
  await swopOnBeat(dojo, 'low', 4);
  await dojo.waitBeats('A', 2);
  await swopOnBeat(dojo, 'high', 4);
  await dojo.waitBeats('A', 2);
  await swopOnBeat(dojo, 'mid', 4);
  await dojo.expectTrick('combo:trippul', 4, 8_000);
  await dojo.expectNoBail();
});

test('Weeva!: deck A\'s Highs, Mids and Lows each washed out over 2 bars', async ({ page }) => {
  const dojo = await Dojo.open(page);
  await blend(dojo);
  const beatMs = 500; // the test tracks' deck A plays at 120 BPM
  for (const band of ['high', 'mid', 'low'] as const) {
    await dojo.dragKnob(`A:${band}`, -1, { ms: 9 * beatMs * 1.1, steps: 80 });
    await dojo.expectTrick(`wosha:${band}`, 1, 5_000);
  }
  await dojo.expectTrick('combo:weeva', 4, 8_000);
  await dojo.expectNoBail();
});

test('Pull Up!: Drop! deck B, then spin deck A back and cut it', async ({ page }) => {
  const dojo = await Dojo.open(page);
  await setupMix(dojo, { bDown: false, killB: ['low'], startB: false });
  await playOnBeat(dojo, 'B', 4);
  await dojo.expectTrick('drop', 1, 4_000);
  await page.waitForTimeout(6500); // deck B's clock settles
  const target = Math.ceil((await dojo.beat('B')) + 2);
  await untilBeatNo(dojo, 'B', target - 1.2);
  const hand = await grabRecord(dojo, 'A');
  await hand.turn(-380, 150, 19);
  await hand.release();
  const lag = await dojo.inputLag();
  await untilBeatNo(dojo, 'B', target, lag);
  await page.keyboard.press('Alt+KeyD');
  await dojo.expectTrick('combo:pull-up', 4, 6_000);
});

test('Tea!: four Low chops on deck A, then the Lows swapped', async ({ page }) => {
  const dojo = await Dojo.open(page);
  await blend(dojo);
  await chopOnBeats(dojo, 'A', 'low', 4);
  await dojo.expectTrick('chop:low', 1, 3_000);
  await swopOnBeat(dojo, 'low', 4);
  await dojo.expectTrick('combo:tea', 4, 5_000);
});

test('Proper Old Skool!: matched by hand (no Sync), then blended a bar', async ({ page }) => {
  const dojo = await Dojo.open(page);
  await snapFader(dojo, 'B', 'down');
  await snapEq(dojo, 'B', 'low', 'down');
  await matchTempoByHand(dojo);
  await dojo.play('A');
  await dojo.waitBeats('A', 4);
  await playOnBeat(dojo, 'B', 4, 60);
  await page.waitForTimeout(6500);
  await nudgeIntoLine(dojo, 1 / 64);
  await dojo.waitBeats('A', 6);
  await snapFader(dojo, 'B', 'up');
  await dojo.expectTrick('combo:old-skool', 4, 12_000);
  await dojo.expectNoBail();
});

test('Dabbul Trabbul!: a double drop, then the Lows swapped', async ({ page }) => {
  const dojo = await timedTry(page, 3, async (dojo) => {
    await setupMix(dojo, { bDown: false, startB: false });
    await playOnBeat(dojo, 'B', 32);
    return Math.abs(await dojo.inputOffMs('pointerdown', null, 'A', 32)) <= 25;
  });
  await dojo.expectTrick('dabbul', 4, 8_000);
  // Deck B's Low out for a beat, then the swap: deck A's Low down as deck B's comes back, on a bar.
  await snapEq(dojo, 'B', 'low', 'down');
  await dojo.waitBeats('A', 1);
  await swopOnBeat(dojo, 'low', 4);
  await dojo.expectTrick('combo:trabbul', 4, 5_000);
  await dojo.expectNoBail();
});

test('Kat Froat!: deck B scratched in, then deck A cut on a beat (Alt+↓ on its fader)', async ({ page }) => {
  const dojo = await Dojo.open(page);
  await setupMix(dojo, { killB: ['low'], offsetMs: 250 });
  await dojo.select('B');
  const hand = await grabRecord(dojo, 'B');
  for (let i = 0; i < 3; i++) {
    await hand.turn(-40, 120, 4);
    await hand.turn(40, 120, 4);
  }
  await page.keyboard.press('Alt+ArrowUp');
  await parkOnBeat(dojo, 'B', hand);
  let lag = await dojo.inputLag();
  await untilBeatNo(dojo, 'A', Math.ceil((await dojo.beat('A')) + 0.6), lag);
  await hand.release();
  await dojo.expectTrick('scratcha', 1, 6_000);
  await dojo.select('A');
  lag = await dojo.inputLag();
  await dojo.untilBeat('A', 1, { leadMs: lag, minBeats: 1 });
  await page.keyboard.press('Alt+ArrowDown');
  await dojo.expectTrick('combo:kat-froat', 4, 5_000);
});
