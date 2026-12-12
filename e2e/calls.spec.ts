import { expect, test } from '@playwright/test';
import { Dojo } from './dojo';
import { grabRecord, playOnBeat, setupMix, untilBeatNo } from './moves';

/** The coach's call as the app shows it. */
const callOf = (dojo: Dojo) => dojo.page.evaluate(() => (window as any).__dojo.call);

test('Coach calls: a called Drop! lands with the ×1.5 boost, then the call to finish Pull Up! does too', async ({ page }) => {
  test.setTimeout(240_000);
  // The coach picks its call at random: pinned to the first trick that fits, so the test knows what comes.
  await page.addInitScript(() => {
    Math.random = () => 0;
  });
  const dojo = await Dojo.open(page);
  await setupMix(dojo, { bDown: false, killB: ['low'], startB: false });
  // 8 bars of deck A alone, then the call comes on a downbeat.
  await expect.poll(async () => (await callOf(dojo))?.status, { timeout: 40_000, intervals: [500] }).toBe('open');
  const first = await callOf(dojo);
  expect(first.call.id).toBe('drop');
  await expect(page.locator('.dojo-coach-call')).toContainText(/drop/i);
  await playOnBeat(dojo, 'B', 4);
  await dojo.expectTrick('drop', 1, 5_000);
  const drop = (await dojo.entries()).find((e) => e.key === 'drop')!;
  expect(drop.called, await dojo.story()).toBe(true);
  // The Drop! starts Pull Up!: the coach calls the Backwud! that finishes it.
  await expect.poll(async () => (await callOf(dojo))?.call?.id, { timeout: 20_000, intervals: [300] }).toBe('backwud');
  expect((await callOf(dojo)).combo?.id).toBe('pull-up');
  await page.waitForTimeout(4000); // deck B's clock settles before the cut is judged on its beats
  const target = Math.ceil((await dojo.beat('B')) + 2);
  await untilBeatNo(dojo, 'B', target - 1.2);
  const hand = await grabRecord(dojo, 'A');
  await hand.turn(-380, 150, 19);
  await hand.release();
  const lag = await dojo.inputLag();
  await untilBeatNo(dojo, 'B', target, lag);
  await page.keyboard.press('Alt+KeyD');
  await dojo.expectTrick('combo:pull-up', 4, 6_000);
  const back = (await dojo.entries()).find((e) => e.key === 'backwud')!;
  expect(back.called, await dojo.story()).toBe(true);
  await expect.poll(async () => (await callOf(dojo))?.status, { timeout: 5_000 }).toBe('landed');
});
