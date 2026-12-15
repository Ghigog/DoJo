import { describe, expect, it, vi } from 'vitest';
import { barsText, callWords, createCoachCall, sectionText, stepText } from './coach-call';
import { TRICKS, type TrickId } from '../../game/tricks/catalog';

describe('coach call bubble', () => {
  it('shows the called trick, its bars left and the boost, and hides with no call', () => {
    const onDismiss = vi.fn();
    const call = createCoachCall({ onDismiss });
    expect(call.el.hidden).toBe(true);
    call.render({ call: { id: 'swop', band: 'low', out: 'A', in: 'B' }, status: 'open', barsLeft: 12, sectionIn: null });
    expect(call.el.hidden).toBe(false);
    expect(call.el.textContent).toContain('Swap the bass');
    expect(call.el.textContent).toContain('swapping the Low from one deck to the other');
    expect(call.el.textContent).toContain('Swop!');
    expect(call.el.textContent).toContain('12 bars left');
    expect(call.el.textContent).toContain('×1.5');
    expect(call.el.querySelector('img')).not.toBeNull();
    call.el.querySelector<HTMLButtonElement>('.is-close')!.click();
    expect(onDismiss).toHaveBeenCalled();
    call.render({ call: { id: 'swop', band: 'low' }, status: 'landed', barsLeft: 5, sectionIn: null, points: 600 });
    // Landed: the trick card shows it, so the bubble closes.
    expect(call.el.hidden).toBe(true);
    call.render({ call: { id: 'kat' }, status: 'open', barsLeft: 0, sectionIn: null });
    expect(call.el.textContent).toContain('Last chance');
    call.render({ call: { id: 'kat' }, status: 'missed', barsLeft: 16, sectionIn: null });
    expect(call.el.hidden).toBe(false);
    expect(call.el.textContent).toContain('Time\'s up');
    expect(call.el.textContent).not.toContain('bars left');
    call.render({ call: null, status: null, barsLeft: 16, sectionIn: null });
    expect(call.el.hidden).toBe(true);
  });

  it('words every call with a goal and a step that names no deck, without slang', () => {
    for (const id of Object.keys(TRICKS) as TrickId[]) {
      const w = callWords({ id, band: TRICKS[id].banded ? 'mid' : undefined, out: 'B', in: 'A' });
      expect(w.head.length).toBeLessThanOrEqual(36);
      expect(`${w.head} ${w.how}`).not.toMatch(/deck [AB]\b/);
      expect(w.how).not.toMatch(/phrase/i);
    }
    expect(callWords({ id: 'wosha', band: 'high', out: 'A', in: 'B' }).head).toBe('Fade out the highs');
    expect(callWords({ id: 'wosha', band: 'high' }).how).toBe('Transition to the other deck by slowly turning a deck\'s High down over 2 bars.');
    // Every transition says so; the rest say what they're for.
    for (const id of ['drop', 'dabbul', 'raida', 'kat', 'swop', 'scratcha', 'backwud', 'wosha'] as TrickId[]) {
      expect(callWords({ id, band: 'low' }).how).toMatch(/^Transition to the other deck by /);
    }
    expect(callWords({ id: 'blenda' }).how).toBe('Mix both tracks by playing them together, one Low down, for a bar.');
    expect(barsText(1)).toBe('1 bar left');
    expect(sectionText(11)).toBe('New section in 3 bars');
    expect(sectionText(3)).toBe('Go in 3');
  });

  it('starts with Sync while the tempos are apart', () => {
    expect(stepText('Snap the crossfader across on a beat.', true)).toBe('Sync first, then snap the crossfader across on a beat.');
    expect(stepText('Snap the crossfader across on a beat.')).toBe('Snap the crossfader across on a beat.');
    const drop = 'Transition to the other deck by playing it from its cue on a beat.';
    expect(stepText(drop, false, false, true)).toBe('Stop the other deck on a beat first, then transition to the other deck by playing it from its cue on a beat.');
    expect(stepText(drop, true, false, true)).toBe('Sync and stop the other deck on a beat first, then transition to the other deck by playing it from its cue on a beat.');
    const swap = 'Transition to the other deck by swapping the Mids from one deck to the other on a beat.';
    expect(stepText(swap, false, false, false, true)).toBe("Kill the other deck's Low first, then transition to the other deck by swapping the Mids from one deck to the other on a beat.");
    expect(stepText(swap, true, false, false, true)).toBe("Sync and kill the other deck's Low first, then transition to the other deck by swapping the Mids from one deck to the other on a beat.");
    expect(stepText(drop, true, false, true, true)).toMatch(/^Sync, stop the other deck on a beat and kill the other deck's Low first, then /);
    expect(stepText('Mix both tracks by playing them together, one Low down, for a bar.', false, true))
      .toBe('Line up the kicks first, then mix both tracks by playing them together, one Low down, for a bar.');
    const call = createCoachCall({ onDismiss: () => {} });
    call.render({ call: { id: 'kat' }, status: 'open', barsLeft: 16, sectionIn: null, matchFirst: true });
    expect(call.el.textContent).toContain('Sync first, then transition to the other deck by snapping the crossfader');
  });

  it('counts the double drop in to the next section', () => {
    const call = createCoachCall({ onDismiss: () => {} });
    call.render({ call: { id: 'dabbul', out: 'A', in: 'B' }, status: 'open', barsLeft: 12, sectionIn: 6 });
    expect(call.el.textContent).toContain('New section in 2 bars');
  });

  it('shows a combo call\'s parts as a checklist, ticked as they land', () => {
    const call = createCoachCall({ onDismiss: () => {} });
    call.render({
      call: { id: 'backwud', out: 'A', in: 'B', combo: 'pull-up' }, status: 'open', barsLeft: 16, sectionIn: null,
      combo: { id: 'pull-up', name: 'Pull Up!', steps: [{ label: 'Backwud!', done: false }, { label: 'Drop!', done: true }] },
    });
    expect(call.el.dataset.combo).toBe('true');
    expect(call.el.querySelector('.dojo-tutorial-count')!.textContent).toBe('Backwud! for Pull Up!');
    const steps = [...call.el.querySelectorAll<HTMLElement>('.dojo-coach-call-step')];
    expect(steps.map((s) => [s.textContent, s.dataset.done])).toEqual([['Backwud!', 'false'], ['Drop!', 'true']]);
    call.render({ call: { id: 'kat', out: 'A', in: 'B' }, status: 'open', barsLeft: 16, sectionIn: null });
    expect(call.el.querySelector<HTMLElement>('.dojo-coach-call-steps')!.hidden).toBe(true);
  });
});
