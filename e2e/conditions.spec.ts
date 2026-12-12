import { test } from '@playwright/test';
import { Dojo } from './dojo';
import { dragCrossfader, dragFader, grabRecord, nudgeIntoLine, parkOnBeat, playOnBeat, setupMix, snapFader, swopOnBeat, untilBeatNo } from './moves';

/** Real rooms: the crossfader left off-centre, Bluetooth-sized output latency, decks matched by hand. */

test.describe('Crossfader off-centre', () => {
  test('Blenda! ★★ with the crossfader leaning to deck A', async ({ page }) => {
    const dojo = await Dojo.open(page);
    await dragCrossfader(dojo, 0, -0.45, 300);
    await setupMix(dojo, { killB: ['low'] });
    await snapFader(dojo, 'B', 'up');
    await dojo.expectTrick('blenda', 2, 10_000);
    await dojo.expectNoBail();
  });

  test('Swop! ★★★ with the crossfader leaning to deck B', async ({ page }) => {
    const dojo = await Dojo.open(page);
    await dragCrossfader(dojo, 0, 0.35, 300);
    await setupMix(dojo, { killB: ['low'] });
    await snapFader(dojo, 'B', 'up');
    await dojo.waitBeats('A', 2);
    await swopOnBeat(dojo, 'low', 4);
    await dojo.expectStars('swop:low', 3, 5_000);
  });

  test('Raida! ★★ on the channel faders, crossfader leaning to deck A', async ({ page }) => {
    const dojo = await Dojo.open(page);
    await dragCrossfader(dojo, 0, -0.4, 300);
    await setupMix(dojo, { killB: ['low'] });
    await dragFader(dojo, 'B', 0, 0.8, 600);
    await dragFader(dojo, 'A', 0.8, 0, 2600);
    await dojo.expectTrick('raida', 2, 10_000);
  });
});

test.describe('Output latency 150 ms (Bluetooth)', () => {
  test('Drop! ★★ on a bar, then a clean blend (no Minging!)', async ({ page }) => {
    const dojo = await Dojo.open(page, { latency: 0.15 });
    await setupMix(dojo, { bDown: false, killB: ['low'], startB: false });
    await playOnBeat(dojo, 'B', 4);
    await dojo.expectStars('drop', 2, 5_000);
    await dojo.expectTrick('blenda', 2, 12_000);
    await dojo.expectNoBail();
  });

  test('Kat! ★★★: Alt+D on the heard beat', async ({ page }) => {
    const dojo = await Dojo.open(page, { latency: 0.15 });
    await page.keyboard.press('Alt+KeyA');
    await setupMix(dojo, { bDown: false, killB: ['low'] });
    const lag = await dojo.inputLag();
    await dojo.untilBeat('A', 1, { leadMs: lag, minBeats: 1 });
    await page.keyboard.press('Alt+KeyD');
    await dojo.expectStars('kat', 3, 5_000);
  });

  test('Scratcha! ★★: parked on the blue playhead, let go on the heard beat', async ({ page }) => {
    const dojo = await Dojo.open(page, { latency: 0.15 });
    await setupMix(dojo, { killB: ['low'], offsetMs: 250 });
    await dojo.select('B');
    const hand = await grabRecord(dojo, 'B');
    for (let i = 0; i < 3; i++) {
      await hand.turn(-40, 120, 4);
      await hand.turn(40, 120, 4);
    }
    await page.keyboard.press('Alt+ArrowUp');
    await parkOnBeat(dojo, 'B', hand);
    const lag = await dojo.inputLag();
    await untilBeatNo(dojo, 'A', Math.ceil((await dojo.beat('A')) + 0.6), lag);
    await hand.release();
    await dojo.expectTrick('scratcha', 2, 6_000);
  });
});

test.describe('Matched by hand, no Sync', () => {
  test('Swop! ★★★ and Blenda! after matching the tempo slider and nudging by ear', async ({ page }) => {
    const dojo = await Dojo.open(page);
    await setupMix(dojo, { match: 'hand', killB: ['low'], offsetMs: 60 });
    await nudgeIntoLine(dojo, 1 / 64);
    await snapFader(dojo, 'B', 'up');
    await dojo.expectTrick('blenda', 2, 10_000);
    await swopOnBeat(dojo, 'low', 4);
    await dojo.expectStars('swop:low', 3, 5_000);
    await dojo.expectNoBail();
  });
});
