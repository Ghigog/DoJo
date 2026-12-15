import type { Target, Way } from '../../game/tutorial/targets';

/** The key a control carries in `data-coach`: "B:play", "A:low", "B:crossfader-end", "crossfader". */
export const coachKey = (t: Target): string => (t.deck ? `${t.deck}:${t.control}` : t.control);

export const MARK_CLASS = 'dojo-coach-mark';

/** Room between a control and its glow, in px. */
export const MARK_PAD = 8;
/** A knob's sweep (min to max), as `knob.ts` turns it. */
const KNOB_SWEEP = 270;
/** A sweep shorter than this (in px along a slider, degrees on a knob) is stretched back from the goal, so it reads. */
const MIN_SLIDE = 28;
const MIN_TURN = 50;
/** How often the glows follow their controls (a knob turning moves its sweep's start), in ms. */
const LAYOUT_MS = 100;

export type MarkKind = 'knob' | 'vslider' | 'hslider' | 'other';

export interface MarkGeometry {
  rect: { left: number; top: number; width: number; height: number };
  kind: MarkKind;
  /** Round controls (a knob, the record, Play) get a round glow; the rest a rounded box. */
  round: boolean;
  /** Where a knob or slider sits, 0 (min) to 1 (max); null for anything else. */
  fraction: number | null;
}

export interface MarkLayout {
  /** The glow's box on screen. */
  box: { left: number; top: number; width: number; height: number };
  round: boolean;
  /** The dot's path, in the box's own px: round the outline, or the way the control should go. */
  path: string;
  motion: 'orbit' | 'sweep';
}

const f1 = (n: number) => (Math.round(n * 10) / 10).toString();

/** A circle round (cx, cy), clockwise from the top. */
const circlePath = (cx: number, cy: number, r: number) =>
  `M${f1(cx)} ${f1(cy - r)}A${f1(r)} ${f1(r)} 0 1 1 ${f1(cx)} ${f1(cy + r)}A${f1(r)} ${f1(r)} 0 1 1 ${f1(cx)} ${f1(cy - r)}`;

/** A rounded box's outline, clockwise from the top left. */
function boxPath(w: number, h: number, r: number) {
  const k = Math.min(r, w / 2, h / 2);
  return `M${f1(k)} 0H${f1(w - k)}A${f1(k)} ${f1(k)} 0 0 1 ${f1(w)} ${f1(k)}V${f1(h - k)}A${f1(k)} ${f1(k)} 0 0 1 ${f1(w - k)} ${f1(h)}`
    + `H${f1(k)}A${f1(k)} ${f1(k)} 0 0 1 0 ${f1(h - k)}V${f1(k)}A${f1(k)} ${f1(k)} 0 0 1 ${f1(k)} 0`;
}

/** A point on a circle at `deg` clockwise from the top. */
const onCircle = (cx: number, cy: number, r: number, deg: number) => {
  const a = (deg * Math.PI) / 180;
  return [cx + r * Math.sin(a), cy - r * Math.cos(a)] as const;
};

/**
 * Where a control's glow goes and the path its dot runs: with a `way`, from where the control is now toward where
 * the step wants it (a knob round its rim, a fader or the crossfader along its track); without one, round the outline.
 */
export function markLayout(g: MarkGeometry, way?: Way, pad = MARK_PAD): MarkLayout {
  const { rect, kind, fraction } = g;
  if (kind === 'knob') {
    const r = Math.max(rect.width, rect.height) / 2 + pad;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const box = { left: cx - r, top: cy - r, width: 2 * r, height: 2 * r };
    if ((way === 'up' || way === 'down') && fraction !== null) {
      const goal = way === 'down' ? -KNOB_SWEEP / 2 : 0;
      let from = (fraction - 0.5) * KNOB_SWEEP;
      if (Math.abs(goal - from) < MIN_TURN) from = goal + (way === 'down' ? MIN_TURN : -MIN_TURN);
      const [x0, y0] = onCircle(r, r, r, from);
      const [x1, y1] = onCircle(r, r, r, goal);
      const large = Math.abs(goal - from) > 180 ? 1 : 0;
      const clockwise = goal > from ? 1 : 0;
      return { box, round: true, motion: 'sweep', path: `M${f1(x0)} ${f1(y0)}A${f1(r)} ${f1(r)} 0 ${large} ${clockwise} ${f1(x1)} ${f1(y1)}` };
    }
    return { box, round: true, motion: 'orbit', path: circlePath(r, r, r) };
  }
  if (g.round) {
    const r = Math.max(rect.width, rect.height) / 2 + pad;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    return { box: { left: cx - r, top: cy - r, width: 2 * r, height: 2 * r }, round: true, motion: 'orbit', path: circlePath(r, r, r) };
  }
  const box = { left: rect.left - pad, top: rect.top - pad, width: rect.width + 2 * pad, height: rect.height + 2 * pad };
  if (kind === 'vslider' && fraction !== null && (way === 'up' || way === 'down')) {
    const x = box.width / 2;
    const goal = way === 'up' ? pad : pad + rect.height;
    let from = pad + (1 - fraction) * rect.height;
    if (Math.abs(goal - from) < MIN_SLIDE) from = goal + (way === 'up' ? MIN_SLIDE : -MIN_SLIDE);
    return { box, round: false, motion: 'sweep', path: `M${f1(x)} ${f1(from)}V${f1(goal)}` };
  }
  if (kind === 'hslider' && fraction !== null && (way === 'A' || way === 'B' || way === 'centre')) {
    const y = box.height / 2;
    const goal = way === 'A' ? pad : way === 'B' ? pad + rect.width : pad + rect.width / 2;
    let from = pad + fraction * rect.width;
    // Toward the middle from whichever side it's on now.
    const back = way === 'A' || (way === 'centre' && from > goal) ? MIN_SLIDE : -MIN_SLIDE;
    if (Math.abs(goal - from) < MIN_SLIDE) from = goal + back;
    return { box, round: false, motion: 'sweep', path: `M${f1(from)} ${f1(y)}H${f1(goal)}` };
  }
  return { box, round: false, motion: 'orbit', path: boxPath(box.width, box.height, 12) };
}

/** Reads a marked control's shape, place and value off the page. */
function geometryOf(el: Element): MarkGeometry {
  const r = el.getBoundingClientRect();
  const rect = { left: r.left, top: r.top, width: r.width, height: r.height };
  const ratio = (v: number, min: number, max: number) => (max > min ? Math.max(0, Math.min(1, (v - min) / (max - min))) : null);
  if (el.classList.contains('dojo-knob')) {
    const num = (a: string) => Number(el.getAttribute(a));
    return { rect, kind: 'knob', round: true, fraction: ratio(num('aria-valuenow'), num('aria-valuemin'), num('aria-valuemax')) };
  }
  const input = el.classList.contains('dojo-slider') ? el.querySelector('input') : null;
  if (input) {
    const fraction = ratio(Number(input.value), Number(input.min), Number(input.max));
    return { rect, kind: el.classList.contains('is-vertical') ? 'vslider' : 'hslider', round: false, fraction };
  }
  const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
  const round = el.classList.contains('dojo-disc') || (rect.width > 0 && radius >= Math.min(rect.width, rect.height) / 2 - 1);
  return { rect, kind: 'other', round, fraction: null };
}

/**
 * Marks the controls the open lesson step needs (`data-coach` elements under `root`): each gets the mark class and
 * a yellow glow drawn over it (in `layer`, fixed to the screen), with a dot that runs round its outline, or, where
 * the step wants it moved one way, travels that way from where the control is now. `set` with the same targets
 * only lets the glows follow their controls.
 */
export function createCoachMarks(root: ParentNode, layer: HTMLElement = document.body) {
  let marked: { el: Element; way?: Way; glow: HTMLElement; dots: HTMLElement[]; path: string }[] = [];
  let last = '';
  let laidOutAt = -Infinity;

  function layout() {
    laidOutAt = performance.now();
    for (const m of marked) {
      const g = geometryOf(m.el);
      if (g.rect.width === 0 && g.rect.height === 0) {
        m.glow.hidden = true;
        continue;
      }
      m.glow.hidden = false;
      const l = markLayout(g, m.way);
      const s = m.glow.style;
      s.left = `${l.box.left}px`;
      s.top = `${l.box.top}px`;
      s.width = `${l.box.width}px`;
      s.height = `${l.box.height}px`;
      m.glow.dataset.round = String(l.round);
      m.glow.dataset.motion = l.motion;
      if (l.path !== m.path) {
        m.path = l.path;
        for (const d of m.dots) d.style.setProperty('offset-path', `path('${l.path}')`);
      }
    }
  }

  function onResize() {
    if (marked.length) layout();
  }
  window.addEventListener('resize', onResize);

  return {
    set(targets: readonly Target[]) {
      const sig = targets.map((t) => `${coachKey(t)}${t.way ? `>${t.way}` : ''}`).join(' ');
      if (sig === last) {
        if (marked.length && performance.now() - laidOutAt >= LAYOUT_MS) layout();
        return;
      }
      last = sig;
      for (const m of marked) {
        m.el.classList.remove(MARK_CLASS);
        m.glow.remove();
      }
      marked = targets.flatMap((t) =>
        [...root.querySelectorAll(`[data-coach="${coachKey(t)}"]`)].map((el) => {
          el.classList.add(MARK_CLASS);
          const glow = document.createElement('div');
          glow.className = 'dojo-coach-glow';
          glow.setAttribute('aria-hidden', 'true');
          const dots = [0, 1, 2].map((i) => {
            const d = document.createElement('span');
            d.className = 'dojo-coach-dot';
            d.dataset.trail = String(i);
            return d;
          });
          glow.append(...dots);
          layer.append(glow);
          return { el, way: t.way, glow, dots, path: '' };
        }),
      );
      layout();
    },
    clear() {
      this.set([]);
    },
    /** Puts each glow back over its control (after the layout moved). */
    layout,
  };
}
