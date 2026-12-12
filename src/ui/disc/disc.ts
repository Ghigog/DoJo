import './disc.css';
import { wheelNotches } from '../controls';
import { createMomentumFilter } from './momentum';
import { angleDelta, angleFor, pointerAngle, secondsForDegrees, secondsForNotches } from './angle';

/**
 * A mouse wheel's notches: quiet time after the last one ends the scratch, a few of the
 * gaps the wheel has been sending at, so the record plays on as soon as the wheel stops.
 * A trackpad is different: two fingers resting on it hold the record still, like a hand on
 * the vinyl. Browsers send nothing while the fingers rest or when they lift, so a trackpad
 * scratch holds until the fingers lift mid-move (the coast that follows), the pointer moves
 * (fingers off, one finger moving the cursor), a click, or the window loses focus.
 */
const IDLE_GAPS = 2;
const MIN_IDLE_MS = 30;
const MAX_IDLE_MS = 120;
/** Before the gap is known. */
const FIRST_IDLE_MS = 60;
/** A wheel step this big (CSS px), or in lines or pages, is a mouse wheel notch, not a trackpad. */
const NOTCH_PX = 50;
/** The cursor moving this far (px) from where the trackpad scratch was means the fingers lifted. */
const LIFT_MOVE_PX = 4;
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
  const momentum = createMomentumFilter();
  let lastWheel = Number.NaN;
  let gap = Number.NaN; // smoothed time between wheel events in this scratch
  // Where the cursor was during a trackpad hold; null when no trackpad hold is on.
  let held: { x: number; y: number } | null = null;

  const letGoOnMove = (e: PointerEvent) => {
    if (held && Math.hypot(e.clientX - held.x, e.clientY - held.y) >= LIFT_MOVE_PX) letGo();
  };
  const letGo = () => {
    if (held) endScratch();
  };
  // A press on the disc itself takes the record by hand instead (see pointerdown).
  const letGoOnPress = (e: PointerEvent) => {
    if (!el.contains(e.target as Node)) letGo();
  };
  const stopHolding = () => {
    if (!held) return;
    held = null;
    window.removeEventListener('pointermove', letGoOnMove);
    window.removeEventListener('pointerdown', letGoOnPress, true);
    window.removeEventListener('blur', letGo);
  };
  const hold = (x: number, y: number) => {
    if (held) {
      held = { x, y };
      return;
    }
    held = { x, y };
    window.addEventListener('pointermove', letGoOnMove);
    window.addEventListener('pointerdown', letGoOnPress, true);
    window.addEventListener('blur', letGo);
  };

  const endScratch = () => {
    stopHolding();
    clearTimeout(idle);
    idle = undefined;
    lastWheel = Number.NaN;
    gap = Number.NaN;
    el.classList.remove('is-dragging');
    options.onScratchEnd();
  };

  el.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault(); // the page never scrolls
      if (disabled) return;
      // Scroll down or right turns the record forward. Every pixel counts: no notch steps.
      const notches = -wheelNotches({ deltaY: e.deltaY || e.deltaX, deltaMode: e.deltaMode });
      if (momentum.isMomentum(notches, Date.now())) {
        // The fingers have lifted: let go now, and let the coasting events pass.
        if (idle !== undefined || held) endScratch();
        return;
      }
      if (notches !== 0) {
        el.classList.add('is-dragging');
        options.onScratch(secondsForNotches(notches));
      }
      if (!el.classList.contains('is-dragging') || drag) return;
      const notch = e.deltaMode !== 0 || Math.abs(e.deltaY || e.deltaX) >= NOTCH_PX;
      if (!notch) {
        // Trackpad: the record stays held while the fingers rest, until they lift.
        clearTimeout(idle);
        idle = undefined;
        hold(e.clientX, e.clientY);
        return;
      }
      stopHolding();
      const now = Date.now();
      const since = now - lastWheel;
      lastWheel = now;
      if (since < MAX_IDLE_MS) gap = Number.isNaN(gap) ? since : gap * 0.6 + since * 0.4;
      const wait = Number.isNaN(gap)
        ? FIRST_IDLE_MS
        : Math.min(Math.max(gap * IDLE_GAPS, MIN_IDLE_MS), MAX_IDLE_MS);
      clearTimeout(idle);
      idle = setTimeout(endScratch, wait);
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
    clearTimeout(idle); // a wheel scratch hands over to the hand
    idle = undefined;
    stopHolding();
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
      if (next && (idle !== undefined || held)) endScratch();
      el.classList.toggle('is-disabled', next);
      el.setAttribute('aria-disabled', String(next));
    },
  };
}
