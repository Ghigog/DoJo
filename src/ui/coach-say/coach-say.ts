import './coach-say.css';

/** How long the coach's one line stays up. */
export const SAY_MS = 4000;
export const SAY_FADE_MS = 300;

/**
 * The coach's own speech bubble beside him in the header: one short line, such as a landed trick's next-star tip
 * (Nico: the tip comes from the coach, not the trick card), then it fades. It never takes a pointer.
 */
export function createCoachSay(options: {
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (handle: unknown) => void;
} = {}) {
  const later = options.setTimeout ?? ((fn, ms) => window.setTimeout(fn, ms));
  const cancel = options.clearTimeout ?? ((h) => window.clearTimeout(h as number));
  const el = document.createElement('p');
  el.className = 'dojo-coach-say';
  el.setAttribute('aria-live', 'polite');
  el.hidden = true;
  let timer: unknown = null;

  function stop() {
    if (timer !== null) cancel(timer);
    timer = null;
  }
  function clear() {
    stop();
    el.hidden = true;
    el.dataset.fading = 'false';
    el.textContent = '';
  }
  function say(text: string) {
    stop();
    el.textContent = text;
    el.dataset.fading = 'false';
    el.hidden = false;
    // Restart the pop-in for a new line.
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
    timer = later(() => {
      el.dataset.fading = 'true';
      timer = later(clear, SAY_FADE_MS);
    }, SAY_MS);
  }
  return { el, say, clear, isShowing: () => !el.hidden };
}

export type CoachSay = ReturnType<typeof createCoachSay>;
