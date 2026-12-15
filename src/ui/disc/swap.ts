/**
 * The record swap on a track change: the old record lifts and leaves through the top of the
 * screen, then the new one, in the new track's colours, rises from below the screen, spinning,
 * and settles in its place. Both fly over the whole page as copies in a fixed layer, so no panel
 * clips them; the real disc stays hidden until the new copy has landed.
 */

/** The old record: a small lift, then up and out. */
export const OUT_MS = 460;
/** The new record starts rising this long after the old one starts leaving. */
export const IN_DELAY_MS = 170;
/** The new record's rise, overshoot and settle. */
export const IN_MS = 700;
/** Its spin on the way up (it ends at the record's own angle). */
const SPIN_MS = 560;
const SPIN_DEG = 200;
/** Past the screen's edge, so the copies start and end out of sight. */
const MARGIN_PX = 40;

export interface Swap {
  /** Ends the swap at once: copies gone, real disc shown. */
  finish(): void;
  done: Promise<void>;
}

const flying = (disc: HTMLElement, r: DOMRect): HTMLElement => {
  const copy = disc.cloneNode(true) as HTMLElement;
  copy.classList.remove('is-disabled', 'is-dragging', 'is-pushing');
  copy.classList.add('is-flying');
  copy.removeAttribute('role');
  copy.removeAttribute('aria-label');
  copy.removeAttribute('aria-disabled');
  copy.setAttribute('aria-hidden', 'true');
  copy.style.left = `${r.left}px`;
  copy.style.top = `${r.top}px`;
  copy.style.width = `${r.width}px`;
  copy.style.height = `${r.height}px`;
  return copy;
};

/**
 * Flies `disc` out (when `hadRecord`) and back in after `apply` has put the new track's look on it.
 * Returns null, having just called `apply`, where there's nothing to see (hidden, no animation API).
 */
export function swapRecord(disc: HTMLElement, hadRecord: boolean, apply: () => void): Swap | null {
  const r = disc.getBoundingClientRect();
  if (r.width === 0 || typeof disc.animate !== 'function' || !disc.isConnected) {
    apply();
    return null;
  }
  const layer = disc.ownerDocument.body;
  const height = disc.ownerDocument.defaultView?.innerHeight ?? r.bottom;
  const outgoing = hadRecord ? flying(disc, r) : null;
  apply();
  const incoming = flying(disc, r);
  incoming.querySelector<HTMLElement>('.dojo-disc-record')?.style.setProperty('--disc-angle', '0deg');
  if (outgoing) layer.append(outgoing);
  layer.append(incoming);
  disc.style.visibility = 'hidden';

  const up = -(r.bottom + MARGIN_PX);
  const down = height - r.top + MARGIN_PX;
  const anims: Animation[] = [];
  if (outgoing) {
    anims.push(
      outgoing.animate(
        [
          { translate: '0 0', rotate: '0deg', offset: 0 },
          { translate: '-3px -8px', rotate: '-4deg', offset: 0.2 },
          { translate: `0 ${up}px`, rotate: '-25deg', offset: 1 },
        ],
        { duration: OUT_MS, easing: 'cubic-bezier(.45,0,.75,.5)', fill: 'both' },
      ),
    );
  }
  const delay = outgoing ? IN_DELAY_MS : 0;
  anims.push(
    incoming.animate(
      [
        { translate: `0 ${down}px`, offset: 0 },
        { translate: '-3px -10px', offset: 0.72 },
        { translate: '0 2px', offset: 0.88 },
        { translate: '0 0', offset: 1 },
      ],
      { duration: IN_MS, delay, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'both' },
    ),
  );
  const spin = incoming.querySelector<HTMLElement>('.dojo-disc-record');
  if (spin) {
    anims.push(
      spin.animate([{ rotate: `${-SPIN_DEG}deg` }, { rotate: '0deg' }], {
        duration: SPIN_MS,
        delay,
        easing: 'cubic-bezier(.2,.7,.3,1)',
        fill: 'both',
      }),
    );
  }

  let finished = false;
  let resolve = () => {};
  const done = new Promise<void>((r) => (resolve = r));
  const finish = () => {
    if (finished) return;
    finished = true;
    for (const a of anims) a.cancel();
    outgoing?.remove();
    incoming.remove();
    disc.style.visibility = '';
    resolve();
  };
  Promise.all(anims.map((a) => a.finished)).then(finish, finish);
  return { finish, done };
}
