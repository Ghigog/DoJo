import { describe, expect, it } from 'vitest';
import { beltFor, type BeltLesson } from './belt';
import { TUTORIAL, lessonGroup } from './lessons';

const all = (stars: number | null): BeltLesson[] => TUTORIAL.map((l) => ({ group: lessonGroup(l), stars }));

describe('beltFor', () => {
  it('is white (null) before any group is done', () => {
    expect(beltFor(all(null))).toBeNull();
    expect(beltFor(all(0))).toBeNull();
  });

  it('takes a group once every lesson in it has a star', () => {
    const lessons = all(null).map((l) => (l.group === 'fade' ? { ...l, stars: 1 } : l));
    expect(beltFor(lessons)).toBe('fade');
    lessons[lessons.findIndex((l) => l.group === 'fade')].stars = 0;
    expect(beltFor(lessons)).toBeNull();
  });

  it('is yellow once the Basics are done', () => {
    expect(beltFor(all(null).map((l) => (l.group === 'basics' ? { ...l, stars: 3 } : l)))).toBe('basics');
  });

  it('wears the last group done in picker order', () => {
    const lessons = all(null).map((l) => (l.group === 'fade' || l.group === 'deck' ? { ...l, stars: 2 } : l));
    expect(beltFor(lessons)).toBe('deck');
    expect(beltFor(all(3))).toBe('special');
  });
});
