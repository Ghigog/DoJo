import type { Target } from '../../game/tutorial/targets';

/** The key a control carries in `data-coach`: "B:play", "A:low", "B:crossfader-end", "crossfader". */
export const coachKey = (t: Target): string => (t.deck ? `${t.deck}:${t.control}` : t.control);

export const MARK_CLASS = 'dojo-coach-mark';

/**
 * Marks the controls the open lesson step needs (`data-coach` elements under `root`) with the coach's
 * marker ring, and clears them when the step moves on. `set` with the same targets changes nothing.
 */
export function createCoachMarks(root: ParentNode) {
  let marked: Element[] = [];
  let last = '';
  return {
    set(targets: readonly Target[]) {
      const keys = targets.map(coachKey);
      const sig = keys.join(' ');
      if (sig === last) return;
      last = sig;
      for (const el of marked) el.classList.remove(MARK_CLASS);
      marked = keys.flatMap((k) => [...root.querySelectorAll(`[data-coach="${k}"]`)]);
      for (const el of marked) el.classList.add(MARK_CLASS);
    },
    clear() {
      this.set([]);
    },
  };
}
