import { test } from '@playwright/test';
import { Dojo } from './dojo';
import { setupMix, snapFader, swopOnBeat, chopOnBeats } from './moves';

/** A blend to work the EQs on: deck B synced and in, its Low killed, so the two basses never clash. */
async function blend(dojo: Dojo) {
  await setupMix(dojo, { killB: ['low'] });
  await snapFader(dojo, 'B', 'up');
  await dojo.waitBeats('A', 2);
}

test.describe('Swop!', () => {
  for (const [stars, every, plus, what] of [
    [1, 1, 0.4, 'between beats'],
    [2, 4, 1, "on a beat that isn't a bar's first"],
    [3, 4, 0, "on a bar's first beat"],
  ] as const) {
    test(`${'★'.repeat(stars)}: Lows swapped with Alt+N / Alt+M ${what}`, async ({ page }) => {
      const dojo = await Dojo.open(page);
      await blend(dojo);
      await swopOnBeat(dojo, 'low', every, plus);
      await dojo.expectStars('swop:low', stars, 5_000);
    });
  }
});

test.describe('Wosha!', () => {
  // Deck A's High turned from Flat to the bottom with the mouse, steadily, over the time given.
  for (const [stars, bars] of [[1, 2.5], [2, 5], [3, 9]] as const) {
    test(`${'★'.repeat(stars)}: High washed out over ${bars} bars by mouse`, async ({ page }) => {
      const dojo = await Dojo.open(page);
      await blend(dojo);
      const secs = await page.evaluate(() => beatSecs('A'));
      await dojo.dragKnob('A:high', -1, { ms: bars * 4 * secs * 1000, steps: Math.round(bars * 16) });
      await dojo.expectStars(`wosha:high`, stars, 5_000);
    });
  }

  test('★★: one tap of U glides the High down over 4 bars', async ({ page }) => {
    const dojo = await Dojo.open(page);
    await blend(dojo);
    await dojo.select('A');
    await page.keyboard.press('KeyU');
    await dojo.expectTrick('wosha:high', 2, 15_000);
  });
});

test.describe('Chop!', () => {
  for (const [stars, cuts, offMs] of [[1, 4, 45], [2, 4, 0], [3, 8, 0]] as const) {
    test(`${'★'.repeat(stars)}: ${cuts} Low kills with Alt+N on the beat, ${offMs} ms off`, async ({ page }) => {
      const dojo = await Dojo.open(page);
      await blend(dojo);
      await chopOnBeats(dojo, 'A', 'low', cuts, offMs);
      await dojo.expectStars('chop:low', stars, 5_000);
    });
  }
});
