/** Calls `unlock` once, on the first pointerdown or keydown (browsers start audio suspended). */
export function unlockOnFirstGesture(target: EventTarget, unlock: () => void): void {
  const events = ['pointerdown', 'keydown'] as const;
  const handler = () => {
    for (const name of events) target.removeEventListener(name, handler, true);
    unlock();
  };
  for (const name of events) target.addEventListener(name, handler, true);
}
