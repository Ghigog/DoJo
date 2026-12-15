import './disc.css';
import { wheelNotches } from '../controls';
import { createMomentumFilter } from './momentum';
import { isLightVinyl, type DiscLook } from './look';
import { swapRecord, type Swap } from './swap';
import { angleDelta, angleFor, pointerAngle, secondsForDegrees, secondsForNotches } from './angle';

/**
 * A mouse wheel's notches: quiet time after the last one ends the scratch, a few of the
 * gaps the wheel has been sending at, so the record plays on as soon as the wheel stops.
 */
const IDLE_GAPS = 2;
const MIN_IDLE_MS = 30;
const MAX_IDLE_MS = 120;
/** Before the gap is known. */
const FIRST_IDLE_MS = 60;
/**
 * A trackpad scratch ends this long after its last step. Browsers send nothing while two
 * fingers rest, and nothing when they lift (checked in Chrome on macOS), so resting can't hold
 * the record: the hold is a press on the record instead (see pointerdown), and fingers that
 * stop let it play. Longer than the pauses a back-and-forth scratch makes (about 70 ms).
 */
const TRACKPAD_IDLE_MS = 150;
/** A wheel step this big (CSS px), or in lines or pages, is a mouse wheel notch, not a trackpad. */
const NOTCH_PX = 50;
/**
 * Lifting the fingers mid-move makes macOS coast on. Fingers slowing down look the same at
 * first: both send shrinking steps. So the record waits, held still, until the shrinking has
 * run this long and this many steps, then lets go as of when the coast began, so the music
 * lands where it would have. Only a run from a real push (COAST_FROM_PX a step) can be a coast:
 * macOS only coasts after a flick, and a slow creep is the hand.
 */
const COAST_CONFIRM_MS = 100;
const COAST_CONFIRM_STEPS = 5;
const COAST_FROM_PX = 6;
/**
 * Pushing a playing record (two-finger scroll): the share of macOS's coast after the fingers lift that still
 * pushes it, like a record sliding on a little (Nico tried 35% in the Record feel lab and liked it).
 */
export const PUSH_COAST = 0.35;
/** Pointer this close to the spindle (fraction of the radius) gives no usable angle. */
const DEAD_ZONE = 0.12;
/** Marker angle when motion is reduced: the disc does not turn. */
const REDUCED_ANGLE = 0;

export interface DiscOptions {
  label: string;
  /** Audio seconds to move, positive = forward. */
  onScratch: (deltaSeconds: number) => void;
  /** `agoSeconds`: the hand let go that long before this call (a trackpad coast, told apart late). */
  onScratchEnd: (agoSeconds?: number) => void;
  /**
   * Two-finger scroll on a playing record pushes it on (or holds it back) by `deltaSeconds` without stopping it.
   * Without this, scrolling a playing record scratches it.
   */
  onPush?: (deltaSeconds: number) => void;
  /** The pushes stopped. */
  onPushEnd?: () => void;
}

export interface Disc {
  el: HTMLElement;
  setPosition(seconds: number): void;
  setPlaying(playing: boolean): void;
  setDisabled(disabled: boolean): void;
  /** Puts the record in these colours at once. */
  setLook(look: DiscLook): void;
  /**
   * A new track is on: the old record (if any) flies out through the top and one in `look`'s
   * colours rises from below the screen into its place. Without motion it just takes the colours.
   */
  swap(look: DiscLook): void;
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
  /** A track's record has been put on (so a swap has one to fly out). */
  let hasRecord = false;
  let current: Swap | null = null;
  function setLook(look: DiscLook) {
    el.style.setProperty('--disc-vinyl', `var(${look.vinyl})`);
    el.style.setProperty('--disc-label', `var(${look.label})`);
    el.toggleAttribute('data-light', isLightVinyl(look));
  }
  let playing = false;
  let idle: ReturnType<typeof setTimeout> | undefined;
  let pushIdle: ReturnType<typeof setTimeout> | undefined;
  const endPush = () => {
    if (pushIdle === undefined) return;
    clearTimeout(pushIdle);
    pushIdle = undefined;
    el.classList.remove('is-pushing');
    options.onPushEnd?.();
  };
  /** A hand took the record (a press, a scratch): the push is over, without handing back to the motor. */
  const dropPush = () => {
    clearTimeout(pushIdle);
    pushIdle = undefined;
    el.classList.remove('is-pushing');
  };
  const momentum = createMomentumFilter({ from: COAST_FROM_PX / 100 });
  let lastWheel = Number.NaN;
  let gap = Number.NaN; // smoothed time between wheel events in this scratch
  // A trackpad's shrinking steps not yet told apart: a coast (fingers lifted) or fingers coming to rest.
  let coast: { since: number; steps: number; pending: number; rest?: ReturnType<typeof setTimeout> } | null = null;
  const dropCoast = () => {
    if (!coast) return 0;
    clearTimeout(coast.rest);
    const { pending } = coast;
    coast = null;
    return pending;
  };
  /** The steps held back were the hand's after all: play them now. */
  const applyCoast = () => {
    const pending = dropCoast();
    if (pending !== 0) options.onScratch(secondsForNotches(pending));
  };

  const endScratch = (agoMs = 0) => {
    dropCoast();
    clearTimeout(idle);
    idle = undefined;
    lastWheel = Number.NaN;
    gap = Number.NaN;
    el.classList.remove('is-dragging');
    if (agoMs > 0) options.onScratchEnd(agoMs / 1000);
    else options.onScratchEnd();
  };

  el.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault(); // the page never scrolls
      if (disabled) return;
      // Scroll down or right turns the record forward. Every pixel counts: no notch steps.
      const notches = -wheelNotches({ deltaY: e.deltaY || e.deltaX, deltaMode: e.deltaMode });
      const now = Date.now();
      const notch = e.deltaMode !== 0 || Math.abs(e.deltaY || e.deltaX) >= NOTCH_PX;
      const scratching = el.classList.contains('is-dragging');
      const coasting = momentum.isMomentum(notches, now);
      if (options.onPush && playing && !notch && !scratching && !drag) {
        // Trackpad on a playing record: push it, the motor still turning it. Part of the coast after the fingers
        // lift slides it on too; it hands back to the motor once the steps stop.
        const push = coasting ? notches * PUSH_COAST : notches;
        if (push !== 0) {
          el.classList.add('is-pushing');
          options.onPush(secondsForNotches(push));
        }
        clearTimeout(pushIdle);
        pushIdle = setTimeout(endPush, TRACKPAD_IDLE_MS);
        return;
      }
      if (coasting) {
        if (!scratching || drag) return; // a coast after the scratch ended, or the hand has the record
        if (notch) {
          endScratch(); // a mouse wheel's free spin running down: let go now
          return;
        }
        // Trackpad: a coast, or fingers slowing to a stop? Hold still until it is clear.
        coast ??= { since: now, steps: 0, pending: 0 };
        coast.steps++;
        coast.pending += notches;
        clearTimeout(idle);
        idle = undefined;
        clearTimeout(coast.rest);
        if (coast.steps >= COAST_CONFIRM_STEPS && now - coast.since >= COAST_CONFIRM_MS) {
          // The fingers lifted: let go as of when the coast began, and let the rest of it pass.
          endScratch(now - coast.since);
          return;
        }
        // The steps stopped: the fingers slowed to a stop. Play those last steps, then let go.
        coast.rest = setTimeout(() => {
          applyCoast();
          endScratch();
        }, TRACKPAD_IDLE_MS);
        return;
      }
      applyCoast(); // pushing again: those steps were the hand's
      if (notches !== 0) {
        el.classList.add('is-dragging');
        options.onScratch(secondsForNotches(notches));
      }
      if (!el.classList.contains('is-dragging') || drag) return;
      let wait = TRACKPAD_IDLE_MS;
      if (notch) {
        const since = now - lastWheel;
        lastWheel = now;
        if (since < MAX_IDLE_MS) gap = Number.isNaN(gap) ? since : gap * 0.6 + since * 0.4;
        wait = Number.isNaN(gap) ? FIRST_IDLE_MS : Math.min(Math.max(gap * IDLE_GAPS, MIN_IDLE_MS), MAX_IDLE_MS);
      }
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
    dropCoast();
    dropPush();
    el.setPointerCapture?.(e.pointerId);
    drag = { id: e.pointerId, angle: angleAt(e) ?? NaN };
    el.classList.add('is-dragging');
    // A hand on the record holds it still at once, until the press lets go.
    options.onScratch(0);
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
    setPlaying(next) {
      playing = next;
      if (!next) endPush();
      el.classList.toggle('is-playing', next);
    },
    setLook,
    swap(look) {
      current?.finish();
      if (reduced()) {
        setLook(look);
        hasRecord = true;
        return;
      }
      const run = swapRecord(el, hasRecord, () => setLook(look));
      hasRecord = true;
      current = run;
      void run?.done.then(() => {
        if (current === run) current = null;
      });
    },
    setDisabled(next) {
      disabled = next;
      if (next && drag) endDrag();
      if (next) endPush();
      if (next && el.classList.contains('is-dragging')) endScratch();
      el.classList.toggle('is-disabled', next);
      el.setAttribute('aria-disabled', String(next));
    },
  };
}
