import { GROUPS, type Group } from '../tricks/catalog';

/** One lesson's group and best stars, as `tutor.progress()` gives them. */
export interface BeltLesson {
  group: Group;
  stars: number | null;
}

/**
 * The coach's belt: the last group, in picker order (Basics, Fade, EQ, Deck, Combos & specials), whose every
 * lesson has landed (1 star or more). Null before any group is done: the coach wears white.
 */
export function beltFor(lessons: readonly BeltLesson[]): Group | null {
  let belt: Group | null = null;
  for (const g of GROUPS) {
    const inGroup = lessons.filter((l) => l.group === g);
    if (inGroup.length && inGroup.every((l) => (l.stars ?? 0) >= 1)) belt = g;
  }
  return belt;
}
