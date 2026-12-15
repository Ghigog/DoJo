import type { Progress } from '../../game/tricks/engine';
import { HOLD_WORDS } from '../../game/tricks/match-words';
import './sync-status.css';

/** How long "Synced!" stays before it fades, and the fade. */
export const SYNCED_MS = 1600;
export const FADE_MS = 300;

export interface SyncStatusOptions {
  /** Timers, for tests. */
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (handle: unknown) => void;
}

/** "Deck B 12 ms ahead: hold its record back." of a longer hint. */
export const firstSentence = (s: string) => s.split(/(?<=\.)\s/)[0] ?? '';

/** Kicks this far apart (ms) count as come apart again after "Synced!": under it, a lock that wobbles stays quiet. */
export const UNLOCK_MS = 40;

/** The kicks' gap in ms a hint names ("Deck B 45 ms ahead: …"), or null when it names none. */
export const hintMs = (hint: string) => {
  const m = /(\d+) ms\b/.exec(hint);
  return m ? Number(m[1]) : null;
};
/**
 * The hint says the decks are locked: kicks within `LOCK_MS` for `LOCK_HOLD_BEATS` (by hand, "Locked.", or after a
 * Sync, "Synced! …"). Passing over the spot only reads "Hold it there.", which is still "Syncing…".
 */
const isLocked = (hint: string) => firstSentence(hint) === 'Locked.' || hint.startsWith('Synced!');

type State = 'idle' | 'syncing' | 'synced';

/**
 * The beatmatch status in the header's gap beside the coach (Nico): "Syncing…" while the decks are close (with the
 * live gap, small), "Synced!" once they lock, then it fades away. Marsta! itself is just the trick scored for a match
 * by hand: its card and points show on the score board like any other trick.
 * Feed it the engine's progress items (`progress`) and a landed Marsta! (`synced`).
 */
export function createSyncStatus(options: SyncStatusOptions = {}) {
  const later = options.setTimeout ?? ((fn, ms) => window.setTimeout(fn, ms));
  const cancel = options.clearTimeout ?? ((h) => window.clearTimeout(h as number));

  const el = document.createElement('div');
  el.className = 'dojo-sync-status';
  el.setAttribute('role', 'status');
  const word = document.createElement('span');
  word.className = 'dojo-sync-word';
  const detail = document.createElement('span');
  detail.className = 'dojo-sync-detail';
  const track = document.createElement('span');
  track.className = 'dojo-sync-track';
  track.setAttribute('aria-hidden', 'true');
  const fill = document.createElement('span');
  fill.className = 'dojo-sync-fill';
  track.append(fill);
  el.append(word, detail, track);

  let state: State = 'idle';
  let timer: unknown = null;
  /** "Synced!" has shown for this match: it stays gone until the decks come apart (no Marsta! item for a sample). */
  let spent = false;

  const stop = () => {
    if (timer !== null) cancel(timer);
    timer = null;
  };
  function set(next: State, sub = '', p = 0) {
    state = next;
    el.dataset.state = next;
    el.dataset.fading = 'false';
    word.textContent = next === 'syncing' ? 'Syncing…' : next === 'synced' ? 'Synced!' : '';
    detail.textContent = sub;
    detail.hidden = !sub;
    fill.style.setProperty('--p', String(Math.max(0, Math.min(1, p))));
    track.hidden = next !== 'syncing' || p <= 0;
  }
  set('idle');

  /** "Synced!", then fade away (and stay gone for this match). */
  function synced() {
    stop();
    spent = true;
    set('synced');
    timer = later(() => {
      el.dataset.fading = 'true';
      timer = later(() => {
        timer = null;
        set('idle');
      }, FADE_MS);
    }, SYNCED_MS);
  }

  /**
   * The engine's progress rows: the Marsta! one (the hold building, or the matching guide) drives the status.
   * "Synced!" only once the kicks are truly locked (within `LOCK_MS`, speeds matched), never on a looser match; after
   * it, the status stays gone until the decks clearly come apart (kicks over `UNLOCK_MS`, the speeds off, or no guide).
   */
  function progress(items: readonly Progress[]) {
    const m = items.find((p) => p.id === 'marsta' && p.unit !== 'tip');
    if (!m) {
      spent = false;
      if (state === 'syncing') set('idle');
      return;
    }
    const hint = m.hint ?? '';
    if (isLocked(hint)) {
      if (!spent) synced();
      return;
    }
    if (spent) {
      const ms = hintMs(hint);
      // Still close (a wobble round the lock, or back on the spot and holding): stay quiet. A speed gap names no
      // ms: that's apart.
      if (firstSentence(hint) === HOLD_WORDS || (ms !== null && ms <= UNLOCK_MS)) return;
      spent = false;
    }
    if (state === 'synced') return; // let it fade
    stop();
    // The live gap, one short line: the kicks' ms or the speed gap; no star tips.
    set('syncing', firstSentence(hint), m.value / m.max);
  }

  /** Gone at once (a lesson took over: the coach shows its own progress). */
  function clear() {
    stop();
    spent = false;
    set('idle');
  }

  return { el, progress, clear, state: () => state };
}

export type SyncStatus = ReturnType<typeof createSyncStatus>;
