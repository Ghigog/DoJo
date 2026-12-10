import { describe, expect, it } from 'vitest';
import { MARK_CLASS, createCoachMarks } from './coach-marks';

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
