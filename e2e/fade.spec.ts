import { test } from '@playwright/test';
import { Dojo, timedTry } from './dojo';
import { dragCrossfader, dragFader, playOnBeat, setupMix, snapFader } from './moves';

test.describe('Fade tricks', () => {
  test('Raida! ★: a crossfader ride of about a bar and a half, tracks not matched', async ({ page }) => {
    const dojo = await Dojo.open(page);
    await page.keyboard.press('Alt+KeyA'); // crossfader to deck A's end
    await setupMix(dojo, { match: 'none', bDown: false });
    await dragCrossfader(dojo, -1, 1, 3200);
    await dojo.expectStars('raida', 1);
  });

  test('Raida! ★★: the same ride, synced', async ({ page }) => {
    const dojo = await Dojo.open(page);
    await page.keyboard.press('Alt+KeyA');
    await setupMix(dojo, { bDown: false });
    await dragCrossfader(dojo, -1, 1, 3200);
    await dojo.expectStars('raida', 2);
    await dojo.expectNoBail();
  });

  test('Raida! ★★★: a Shift+D glide over 4 bars, synced', async ({ page }) => {
    const dojo = await Dojo.open(page);
    await page.keyboard.press('Alt+KeyA');
    await setupMix(dojo, { bDown: false });
    await page.keyboard.press('Shift+KeyD');
    await dojo.expectStars('raida', 3, 20_000);
    await dojo.expectNoBail();
  });
});

test.describe('Blenda!', () => {
  test('★: both basses up, matched, heard a bar', async ({ page }) => {
    const dojo = await Dojo.open(page);
    await setupMix(dojo);
    await snapFader(dojo, 'B', 'up');
    await dojo.expectStars('blenda', 1, 10_000);
    await dojo.expectNoBail();
  });

  test('★★: deck B in with its Low dragged down by mouse, held a bar', async ({ page }) => {
    const dojo = await Dojo.open(page);
    await setupMix(dojo);
    await dojo.dragKnob('B:low', -1, { ms: 300 });
    await snapFader(dojo, 'B', 'up');
    await dojo.expectStars('blenda', 2, 10_000);
    await dojo.expectNoBail();
  });

  test('★★★: one Low killed (Alt+N) for 3 bars of blend', async ({ page }) => {
    const dojo = await Dojo.open(page);
    await setupMix(dojo, { killB: ['low'] });
    await snapFader(dojo, 'B', 'up');
    await dojo.expectStars('blenda', 3, 15_000);
    await dojo.expectNoBail();
  });
});

test.describe('Drop!', () => {
  // Deck B waits at its cue with its fader open and its Low killed (so no double drop), synced; Play on A's beat.
  for (const [stars, every, what] of [[1, 1, 'a beat that is not a bar start'], [2, 4, "a bar's first beat"], [3, 32, 'an 8-bar section start']] as const) {
    test(`${'★'.repeat(stars)}: Play on ${what}`, async ({ page }) => {
      const dojo = await timedTry(page, 3, async (dojo) => {
        await setupMix(dojo, { bDown: false, killB: ['low'], startB: false });
        await playOnBeat(dojo, 'B', every, 0, stars === 1 ? 1 : 0);
        return Math.abs(await dojo.inputOffMs('pointerdown', null, 'A', every)) <= 25;
      });
      await dojo.expectStars('drop', stars, 5_000);
    });
  }
});

test('Dabbul Drop!: deck B played on a section start, both Lows up a bar', async ({ page }) => {
  const dojo = await timedTry(page, 3, async (dojo) => {
    await setupMix(dojo, { bDown: false, startB: false });
    await playOnBeat(dojo, 'B', 32);
    return Math.abs(await dojo.inputOffMs('pointerdown', null, 'A', 32)) <= 25;
  });
  await dojo.expectTrick('dabbul', 4, 8_000);
  await dojo.expectNoBail();
});

test.describe('Kat!', () => {
  // Deck B synced and up, the crossfader on deck A's end; on a beat it snaps to deck B's end (Alt+D).
  for (const [stars, offMs, what] of [[1, 50, '50 ms off the beat'], [2, 23, '23 ms off the beat'], [3, 0, 'dead on the beat']] as const) {
    test(`${'★'.repeat(stars)}: Alt+D snap end to end, ${what}`, async ({ page }) => {
      const dojo = await timedTry(page, 3, async (dojo) => {
        await page.keyboard.press('Alt+KeyA');
        await setupMix(dojo, { bDown: false, killB: ['low'] });
        const lag = await dojo.inputLag();
        await dojo.untilBeat('A', 1, { leadMs: lag - offMs, minBeats: 1 });
        await page.keyboard.press('Alt+KeyD');
        // ★★'s window is 16 ms wide, so that try is judged by where the engine read the cut; the others by the key.
        if (stars === 2) return Math.abs(((await dojo.trickOffMs('kat')) ?? 0) - offMs) <= 5;
        return Math.abs((await dojo.inputOffMs('keydown', 'd')) - offMs) <= (offMs ? 5 : 10);
      });
      await dojo.expectStars('kat', stars, 5_000);
    });
  }

  test('★: Alt+D snap from a centred blend to deck B on a beat', async ({ page }) => {
    // Open rule question for Nico: a cut needs 1.6 of crossfader travel, so centre → B end (1.0) scores
    // no Kat! today. Marked as an expected failure until he decides; it reports when the rule changes.
    test.fail();
    const dojo = await Dojo.open(page);
    await setupMix(dojo, { killB: ['low'] });
    await dragFader(dojo, 'B', 0, 0.8, 1500);
    await dojo.waitBeats('A', 4);
    const lag = await dojo.inputLag();
    await dojo.untilBeat('A', 1, { leadMs: lag, minBeats: 1 });
    await page.keyboard.press('Alt+KeyD');
    await dojo.expectTrick('kat', 1, 5_000);
  });

  test('★: a quick mouse flick of the crossfader from A to B on a beat', async ({ page }) => {
    const dojo = await Dojo.open(page);
    await page.keyboard.press('Alt+KeyA');
    await setupMix(dojo, { bDown: false, killB: ['low'] });
    const box = (await dojo.control('crossfader').locator('input').boundingBox())!;
    await page.mouse.move(box.x + 8, box.y + box.height / 2);
    await page.mouse.down();
    const lag = await dojo.inputLag();
    await dojo.untilBeat('A', 1, { leadMs: lag + 30, minBeats: 1 });
    for (let i = 1; i <= 4; i++) await page.mouse.move(box.x + 8 + ((box.width - 16) * i) / 4, box.y + box.height / 2);
    await page.mouse.up();
    await dojo.expectTrick('kat', 1, 5_000);
  });
});
