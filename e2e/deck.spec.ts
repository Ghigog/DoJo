import { test } from '@playwright/test';
import { Dojo, timedTry } from './dojo';
import {
  grabRecord, matchTempoByHand, nudgeIntoLine, phase, parkOnBeat, setupMix, snapFader, untilBeatNo,
} from './moves';

test.describe('Marsta!', () => {
  // Deck B matched by hand: tempo slider dragged and fine-tuned with the arrow keys, started on A's bar, then
  // nudged into line with , and . by ear, its fader down (in the headphones). Then brought in.
  for (const [stars, tempo, offsetMs, holdBars] of [[1, -2.4, 46, 1.5], [2, -2.3, 0, 1.5], [3, -2.4, 0, 4.5]] as const) {
    test(`${'★'.repeat(stars)}: tempo ${tempo}% by hand, kicks ${offsetMs} ms apart, held ${holdBars} bars`, async ({ page }) => {
      const dojo = await Dojo.open(page);
      await snapFader(dojo, 'B', 'down');
      await snapEqB(dojo);
      await matchTempoByHand(dojo, tempo);
      await dojo.play('A');
      await dojo.waitBeats('A', 4);
      // Start roughly on the bar (a little late, as a hand does), settle, then nudge into line.
      const { playOnBeat } = await import('./moves');
      await playOnBeat(dojo, 'B', 4, 90);
      await page.waitForTimeout(6500);
      await nudgeIntoLine(dojo, 1 / 64);
      if (offsetMs) {
        // Pull it a little off again with one short nudge (the ★ case: kicks about an eighth of a beat apart).
        await page.keyboard.down('.');
        await page.waitForTimeout(offsetMs / 0.03);
        await page.keyboard.up('.');
      }
      await dojo.waitBeats('A', holdBars * 4);
      await snapFader(dojo, 'B', 'up');
      // ★ is the kicks 1/16 to 1/8 beat apart: within the playhead clock's own wobble, so only a landing is checked.
      if (stars === 1) await dojo.expectTrick('marsta', 1, 10_000);
      else await dojo.expectStars('marsta', stars, 10_000);
      const gap = await phase(dojo);
      test.info().annotations.push({ type: 'phase', description: gap.toFixed(3) });
    });
  }
});

/** Deck B's Low killed, so the blend after Marsta! doesn't turn to mud. */
async function snapEqB(dojo: Dojo) {
  await dojo.select('B');
  await dojo.press('Alt+KeyN');
}

test.describe('Backwud!', () => {
  // In a blend, deck A's record is spun back a full turn, then the crossfader snaps to deck B on B's beat.
  for (const [stars, every, plus] of [[1, 1, 0.4], [2, 4, 1], [3, 4, 0]] as const) {
    test(`${'★'.repeat(stars)}: spin back, cut ${plus === 0.4 ? 'between beats' : every === 4 && plus === 0 ? "on a bar's first beat" : 'on a beat'}`, async ({ page }) => {
      const dojo = await Dojo.open(page);
      await setupMix(dojo, { killB: ['low'] });
      await snapFader(dojo, 'B', 'up');
      await dojo.waitBeats('A', 4);
      const now = await dojo.beat('B');
      const target = Math.ceil((now + 1.2 - plus) / every) * every + plus;
      await untilBeatNo(dojo, 'B', target - 1.2);
      const hand = await grabRecord(dojo, 'A');
      await hand.turn(-380, 150, 19);
      await hand.release();
      const lag = await dojo.inputLag();
      await untilBeatNo(dojo, 'B', target, lag);
      await page.keyboard.press('Alt+KeyD');
      await dojo.expectStars('backwud', stars, 6_000);
    });
  }
});

test.describe('Scratcha!', () => {
  // Deck B rolls synced but half a beat off, fader down. The DJ grabs its record, rocks it, brings the fader up,
  // parks the record on one of B's beats (the blue playhead) and lets go on deck A's beat.
  for (const [stars, lateMs] of [[1, 42], [2, 23], [3, 0]] as const) {
    test(`${'★'.repeat(stars)}: let go ${lateMs} ms after A's beat`, async ({ page }) => {
      const dojo = await timedTry(page, 3, async (dojo) => {
        await setupMix(dojo, { killB: ['low'], offsetMs: 250 });
        await dojo.select('B');
        const hand = await grabRecord(dojo, 'B');
        for (let i = 0; i < 3; i++) {
          await hand.turn(-40, 120, 4);
          await hand.turn(40, 120, 4);
        }
        await page.keyboard.press('Alt+ArrowUp');
        await hand.turn(-30, 100, 3);
        // Park on one of B's beats, where its playhead shows blue.
        await parkOnBeat(dojo, 'B', hand);
        const lag = await dojo.inputLag();
        const target = Math.ceil((await dojo.beat('A')) + 0.6);
        await untilBeatNo(dojo, 'A', target, lag - lateMs);
        await hand.release();
        return Math.abs((await dojo.inputOffMs('pointerup', null)) - lateMs) <= (lateMs ? 5 : 10);
      });
      await dojo.expectStars('scratcha', stars, 6_000);
    });
  }
});
