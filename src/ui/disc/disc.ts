import './disc.css';
import { createWheelAccumulator } from '../controls';
import { angleDelta, angleFor, pointerAngle, secondsForDegrees, secondsForNotches } from './angle';

/** Quiet time after the last wheel event that ends a scratch. */
const IDLE_MS = 120;
/** Pointer this close to the spindle (fraction of the radius) gives no usable angle. */
const DEAD_ZONE = 0.12;
/** Marker angle when motion is reduced: the disc does not turn. */
const REDUCED_ANGLE = 0;

export interface DiscOptions {
  label: string;
  /** Audio seconds to move, positive = forward. */
  onScratch: (deltaSeconds: number) => void;
  onScratchEnd: () => void;
}

export interface Disc {
  el: HTMLElement;
  setPosition(seconds: number): void;
  setPlaying(playing: boolean): void;
  setDisabled(disabled: boolean): void;
}

export function createDisc(options: DiscOptions): Disc {
  const el = document.createElement('div');
  el.className = 'dojo-disc is-disabled';
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', options.label);
  el.setAttribute('aria-disabled', 'true');

  const record = document.createElement('div');
  record.className = 'dojo-disc-record';
  const marker = document.createElement('span');
  marker.className = 'dojo-disc-marker';
  const centre = document.createElement('span');
  centre.className = 'dojo-disc-label';
  record.append(centre, marker);
  el.append(record);

  const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const turn = (deg: number) => record.style.setProperty('--disc-angle', `${deg}deg`);
  turn(0);

  let disabled = true;
  let idle: ReturnType<typeof setTimeout> | undefined;
  const wheel = createWheelAccumulator();

  const endScratch = () => {
    idle = undefined;
    el.classList.remove('is-dragging');
    options.onScratchEnd();
  };

  el.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault(); // the page never scrolls
      if (disabled) return;
      // Scroll down or right turns the record forward; the accumulator counts up as positive.
      const notches = -wheel.add({ deltaY: e.deltaY || e.deltaX, deltaMode: e.deltaMode });
      if (notches !== 0) {
        el.classList.add('is-dragging');
        options.onScratch(secondsForNotches(notches));
      }
      if (el.classList.contains('is-dragging') && !drag) {
        clearTimeout(idle);
        idle = setTimeout(endScratch, IDLE_MS);
      }
    },
    { passive: false },
  );

  // Drag: grab the record and turn it by hand, like a platter. Clockwise is forward.
  let drag: { id: number; angle: number } | null = null;
  const angleAt = (e: PointerEvent): number | null => {
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const radius = Math.min(r.width, r.height) / 2;
    if (Math.hypot(e.clientX - cx, e.clientY - cy) < radius * DEAD_ZONE) return null;
    return pointerAngle(e.clientX, e.clientY, cx, cy);
  };
  const endDrag = (e?: PointerEvent) => {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    if (el.hasPointerCapture?.(drag.id)) el.releasePointerCapture(drag.id);
    drag = null;
    endScratch();
  };
  el.addEventListener('pointerdown', (e) => {
    if (disabled || drag || e.button !== 0) return;
    e.preventDefault();
    if (idle !== undefined) {
      clearTimeout(idle); // a wheel scratch hands over to the hand
      idle = undefined;
    }
    el.setPointerCapture?.(e.pointerId);
    drag = { id: e.pointerId, angle: angleAt(e) ?? NaN };
    el.classList.add('is-dragging');
  });
  el.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const angle = angleAt(e);
    if (angle === null) return;
    const prev = drag.angle;
    drag.angle = angle;
    if (Number.isNaN(prev)) return;
    const delta = angleDelta(prev, angle);
    if (delta !== 0) options.onScratch(secondsForDegrees(delta));
  });
  el.addEventListener('pointerup', endDrag);
  el.addEventListener('pointercancel', endDrag);
  el.addEventListener('lostpointercapture', endDrag);

  return {
    el,
    setPosition(seconds) {
      turn(reduced() ? REDUCED_ANGLE : angleFor(seconds));
    },
    setPlaying(playing) {
      el.classList.toggle('is-playing', playing);
    },
    setDisabled(next) {
      disabled = next;
      if (next && drag) endDrag();
      if (next && idle !== undefined) {
        clearTimeout(idle);
        endScratch();
      }
      el.classList.toggle('is-disabled', next);
      el.setAttribute('aria-disabled', String(next));
    },
  };
}
