import { describe, expect, it } from 'vitest';
import { MARK_CLASS, createCoachMarks, markLayout } from './coach-marks';

const stage = () => {
  const root = document.createElement('div');
  root.innerHTML = '<button data-coach="B:play"></button><button data-coach="A:play"></button><div data-coach="crossfader"></div>';
  return root;
};
const marked = (root: HTMLElement) => [...root.querySelectorAll(`.${MARK_CLASS}`)].map((e) => e.getAttribute('data-coach'));

describe('createCoachMarks', () => {
  it('marks the step controls and moves the mark when the step changes', () => {
    const root = stage();
    const marks = createCoachMarks(root);
    marks.set([{ deck: 'B', control: 'play' }]);
    expect(marked(root)).toEqual(['B:play']);
    marks.set([{ deck: null, control: 'crossfader' }]);
    expect(marked(root)).toEqual(['crossfader']);
    marks.clear();
    expect(marked(root)).toEqual([]);
  });
});

describe('the coach mark glow', () => {
  it('draws a glow over each marked control and clears it with the mark', () => {
    const root = stage();
    document.body.append(root);
    const marks = createCoachMarks(root);
    marks.set([{ deck: 'B', control: 'play' }, { deck: null, control: 'crossfader', way: 'B' }]);
    expect(document.querySelectorAll('.dojo-coach-glow')).toHaveLength(2);
    expect(document.querySelectorAll('.dojo-coach-glow .dojo-coach-dot')).toHaveLength(6);
    marks.clear();
    expect(document.querySelectorAll('.dojo-coach-glow')).toHaveLength(0);
    root.remove();
  });

  it('runs the dot round the outline, or the way the control should go from where it is', () => {
    const rect = { left: 100, top: 100, width: 40, height: 40 };
    // A button: round its box.
    const button = markLayout({ rect, kind: 'other', round: false, fraction: null });
    expect(button.motion).toBe('orbit');
    expect(button.box).toEqual({ left: 92, top: 92, width: 56, height: 56 });
    // A knob at flat, to go down: an arc from the top anticlockwise (sweep flag 0) to its bottom-left stop.
    const knob = markLayout({ rect, kind: 'knob', round: true, fraction: 0.5 }, 'down');
    expect(knob.motion).toBe('sweep');
    expect(knob.path).toMatch(/^M28 0A28 28 0 0 0 /);
    // A fader at the bottom, to come up: straight up its track to the top.
    const fader = markLayout({ rect: { left: 0, top: 0, width: 40, height: 200 }, kind: 'vslider', round: false, fraction: 0 }, 'up');
    expect(fader.path).toBe('M28 208V8');
    // The crossfader in the middle, toward deck A: left along its track.
    const xf = markLayout({ rect: { left: 0, top: 0, width: 200, height: 40 }, kind: 'hslider', round: false, fraction: 0.5 }, 'A');
    expect(xf.path).toBe('M108 28H8');
    // Already nearly there: the sweep still has some length to read.
    const near = markLayout({ rect: { left: 0, top: 0, width: 200, height: 40 }, kind: 'hslider', round: false, fraction: 0.99 }, 'B');
    expect(near.path).toBe('M180 28H208');
    // At deck A's end, to the middle: right to the centre of the track.
    const centre = markLayout({ rect: { left: 0, top: 0, width: 200, height: 40 }, kind: 'hslider', round: false, fraction: 0 }, 'centre');
    expect(centre.path).toBe('M8 28H108');
  });
});
