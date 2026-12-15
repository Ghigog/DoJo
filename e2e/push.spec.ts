import { expect, test } from '@playwright/test';
import { Dojo, type Deck } from './dojo';
import { matchTempoByHand, phase, playOnBeat, setupMix, snapFader } from './moves';

/**
 * Pushing a playing record with two-finger scroll (Nico: Push, from the Record feel lab): the motor keeps turning it,
 * and the record lands exactly as far on as it was pushed, never behind where it was.
 */

/** Pushes `deck`'s record by `ms` of track (negative holds it back) in trackpad-sized steps, like two fingers. */
async function push(dojo: Dojo, deck: Deck, ms: number) {
  const box = (await dojo.control(`${deck}:disc`).boundingBox())!;
  await dojo.page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2);
  const px = ms / 1.5; // 100 px = 0.15 s of track
  const steps = Math.max(1, Math.ceil(Math.abs(px) / 6));
  for (let i = 0; i < steps; i++) {
    await dojo.page.mouse.wheel(0, px / steps);
    await dojo.page.waitForTimeout(16);
  }
}

test('a push moves a playing record on by the push, and a pull holds it back, without stopping it', async ({ page }) => {
  const dojo = await Dojo.open(page);
  await setupMix(dojo, { bDown: false, offsetMs: 0 });
  const beatMs = await page.evaluate(() => beatSecs('A') * 1000);
  const before = (await phase(dojo)) * beatMs;
  await push(dojo, 'B', 60);
  await expect(page.locator('.dojo-deck[data-deck="B"] .dojo-match')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('pushing.png') });
  await page.waitForTimeout(800);
  const pushed = (await phase(dojo)) * beatMs;
  expect(pushed - before).toBeGreaterThan(40);
  expect(pushed - before).toBeLessThan(80);
  await push(dojo, 'B', -60);
  await page.waitForTimeout(800);
  const back = (await phase(dojo)) * beatMs;
  expect(Math.abs(back - before)).toBeLessThan(20);
});

test('Marsta! lands with the kicks pushed into line on the record', async ({ page }) => {
  const dojo = await Dojo.open(page);
  await snapFader(dojo, 'B', 'down');
  await dojo.select('B');
  await dojo.press('Alt+KeyN');
  await matchTempoByHand(dojo, -2.4);
  await dojo.play('A');
  await dojo.waitBeats('A', 4);
  await playOnBeat(dojo, 'B', 4, 90);
  await page.waitForTimeout(3000);
  const beatMs = await page.evaluate(() => beatSecs('A') * 1000);
  for (let i = 0; i < 4; i++) {
    const gap = (await phase(dojo)) * beatMs; // positive: B early
    if (Math.abs(gap) < 8) break;
    await push(dojo, 'B', -gap);
    await page.waitForTimeout(700);
  }
  await expect(page.locator('.dojo-deck[data-deck="B"] .dojo-match')).toContainText(/Locked|ms/);
  await dojo.waitBeats('A', 8);
  await snapFader(dojo, 'B', 'up');
  await dojo.expectTrick('marsta', 1, 10_000);
});
