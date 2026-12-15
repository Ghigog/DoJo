import type { DeckFx } from '../../audio/fx/fx';
import { EFFECTS, describe, effectInfo, type EffectId } from '../../audio/fx/params';
import { createButton, createKnob } from '../controls';
import { playBlip } from '../ui-sounds';
import { effectIcon } from './icons';
import { keyCap } from '../key-hints/key-hints';
import './fx-pad.css';

export interface FxPadOptions {
  deck: 'A' | 'B';
  fx: DeckFx;
  /** The deck's BPM as it plays now, for Echo's readout. */
  getBpm?: () => number | null;
}

/** Arrow keys move the puck this far (Shift: a tenth of it). */
const KEY_STEP = 0.05;

/** What a screen reader hears for the pad with no effect picked (nothing is shown). */
export const NO_EFFECT_TEXT = 'No effect';

/** Side of the floating grid that a held FX key shows under the mouse, in CSS px. */
export const FLOAT_SIZE = 180;

/**
 * Where the floating grid goes so the puck at (x, y) sits under the pointer, kept inside the
 * window. Pure: left/top in CSS px.
 */
export function floatPlacement(
  pointer: { x: number; y: number },
  puck: { x: number; y: number },
  view: { width: number; height: number },
  size = FLOAT_SIZE,
): { left: number; top: number } {
  const clamp = (v: number, max: number) => Math.min(Math.max(0, max), Math.max(0, v));
  return {
    left: clamp(pointer.x - puck.x * size, view.width - size),
    top: clamp(pointer.y - (1 - puck.y) * size, view.height - size),
  };
}

/**
 * The deck FX pad: an XY square that drives the chosen effect's two settings, six effect
 * buttons, Wet (how much of the effect you hear) and Bypass (the clean track alone).
 */
export function createFxPad({ deck, fx, getBpm = () => null }: FxPadOptions) {
  const el = document.createElement('section');
  el.className = 'dojo-fx';
  /** Bypass as the DJ set it. A throw (holding the pad or an FX key) plays the effect through it. */
  let bypassed = false;
  let throws = 0;
  /** The effect picked last, kept when it is turned off: a hold plays it (or the first one). */
  let lastEffect: EffectId | null = null;
  const applyBypass = () => fx.setBypass(bypassed && throws === 0);
  el.setAttribute('aria-label', `Deck ${deck} effects`);

  // Head: FX chip, the readout, Wet and Bypass.
  const chip = document.createElement('span');
  chip.className = 'label dojo-fx-chip';
  chip.textContent = 'FX';
  chip.setAttribute('aria-hidden', 'true');
  const readout = document.createElement('output');
  readout.className = 'dojo-fx-readout';
  const wet = createKnob({
    label: `Deck ${deck} effect wet`,
    tool: 'fx',
    min: 0,
    max: 100,
    step: 1,
    wheelStep: 5,
    value: 100,
    defaultValue: 100,
    format: (v) => `${v}%`,
    onInput: (v) => fx.setWet(v / 100),
    face: 'WET',
  });
  wet.el.classList.add('dojo-fx-wet');
  const wetBox = document.createElement('div');
  wetBox.className = 'dojo-fx-wet-box';
  wetBox.append(wet.el);

  const bypass = createButton({
    label: 'Bypass',
    tool: 'fx',
    onPress: () => setBypass(!bypassed),
  });
  bypass.el.classList.add('is-ghost', 'dojo-fx-bypass');
  bypass.el.setAttribute('aria-pressed', 'false');

  // Hold T / Y for this deck's effect under the mouse; tap for Bypass.
  const fxKey = keyCap(deck === 'A' ? 'T' : 'Y', { always: true });
  const head = document.createElement('div');
  head.className = 'dojo-fx-head';
  head.append(chip, fxKey, readout, wetBox, bypass.el);

  // The XY pad.
  const pad = document.createElement('div');
  pad.className = 'dojo-fx-pad';
  pad.tabIndex = 0;
  pad.setAttribute('role', 'slider');
  pad.setAttribute('aria-label', `Deck ${deck} effect pad`);
  const lineX = document.createElement('span');
  lineX.className = 'dojo-fx-line is-x';
  const lineY = document.createElement('span');
  lineY.className = 'dojo-fx-line is-y';
  const puck = document.createElement('span');
  puck.className = 'dojo-fx-puck';
  const axisX = document.createElement('span');
  axisX.className = 'dojo-fx-axis is-x';
  const axisY = document.createElement('span');
  axisY.className = 'dojo-fx-axis is-y';
  for (const n of [lineX, lineY, puck, axisX, axisY]) n.setAttribute('aria-hidden', 'true');
  pad.append(lineX, lineY, puck, axisX, axisY);

  // Effect buttons.
  const grid = document.createElement('div');
  grid.className = 'dojo-fx-grid';
  const buttons = new Map<EffectId, HTMLButtonElement>();
  for (const info of EFFECTS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dojo-control dojo-fx-effect';
    b.dataset.tool = 'fx';
    b.dataset.effect = info.id;
    b.setAttribute('aria-pressed', 'false');
    b.setAttribute('aria-description', `X ${info.x}, Y ${info.y}`);
    b.innerHTML = `<span class="dojo-fx-effect-icon">${effectIcon(info.id)}</span>`;
    const name = document.createElement('span');
    name.className = 'dojo-fx-effect-name';
    name.textContent = info.name;
    b.append(name);
    b.addEventListener('mousedown', (e) => e.preventDefault()); // keep Space for Play / pause
    b.addEventListener('click', () => {
      playBlip('press');
      select(fx.getState().effect === info.id ? null : info.id);
    });
    buttons.set(info.id, b);
    grid.append(b);
  }

  const body = document.createElement('div');
  body.className = 'dojo-fx-body';
  body.append(pad, grid);
  el.append(head, body);

  // The floating grid a held FX key shows under the mouse: the same pad, fixed over the page.
  const floatEl = document.createElement('div');
  floatEl.className = 'dojo-fx-float';
  floatEl.dataset.deck = deck;
  floatEl.hidden = true;
  floatEl.setAttribute('aria-hidden', 'true');
  const floatPad = document.createElement('div');
  floatPad.className = 'dojo-fx-pad is-dragging';
  const floatLineX = document.createElement('span');
  floatLineX.className = 'dojo-fx-line is-x';
  const floatLineY = document.createElement('span');
  floatLineY.className = 'dojo-fx-line is-y';
  const floatPuck = document.createElement('span');
  floatPuck.className = 'dojo-fx-puck';
  const floatLabel = document.createElement('span');
  floatLabel.className = 'dojo-fx-float-label';
  floatPad.append(floatLineX, floatLineY, floatPuck);
  floatEl.append(floatLabel, floatPad);
  let floatAt: { left: number; top: number } | null = null;
  /** Where the pointer was when the hold began: the puck moves by how far it has gone since. */
  let floatFrom = { x: 0, y: 0 };

  function render() {
    const s = fx.getState();
    el.dataset.effect = s.effect ?? '';
    el.toggleAttribute('data-bypass', s.bypass);
    for (const [id, b] of buttons) {
      const on = id === s.effect;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', String(on));
    }
    bypass.el.classList.toggle('is-on', bypassed);
    bypass.el.setAttribute('aria-pressed', String(bypassed));
    const left = `${s.x * 100}%`;
    const top = `${(1 - s.y) * 100}%`;
    lineX.style.top = top;
    lineY.style.left = left;
    floatEl.dataset.effect = s.effect ?? '';
    floatEl.toggleAttribute('data-bypass', s.bypass);
    floatLineX.style.top = top;
    floatLineY.style.left = left;
    floatPuck.style.left = left;
    floatPuck.style.top = top;
    puck.style.left = left;
    puck.style.top = top;
    floatLabel.textContent = s.effect ? `${deck} · ${effectInfo(s.effect).name}` : deck;
    if (!s.effect) {
      readout.textContent = '';
      axisX.textContent = '';
      axisY.textContent = '';
      pad.setAttribute('aria-valuetext', NO_EFFECT_TEXT);
      return;
    }
    const info = effectInfo(s.effect);
    const now = describe(s.effect, s.x, s.y, getBpm());
    readout.textContent = `${info.name} · ${now.x} · ${now.y}`;
    axisX.textContent = `${info.x} →`;
    axisY.textContent = `${info.y} →`;
    pad.setAttribute(
      'aria-valuetext',
      `${info.name}${s.bypass ? ', bypassed' : ''}: ${info.x} ${now.x}, ${info.y} ${now.y}`,
    );
  }

  function select(id: EffectId | null) {
    if (id) lastEffect = id;
    fx.select(id);
    render();
  }

  function setBypass(on: boolean) {
    bypassed = on;
    applyBypass();
    render();
  }

  /** A throw starts: the effect plays even while bypassed, until the last throw ends. */
  function throwOn() {
    throws++;
    applyBypass();
    render();
  }
  function throwOff() {
    throws = Math.max(0, throws - 1);
    applyBypass();
    render();
  }

  function moveTo(x: number, y: number) {
    fx.setXY(x, y);
    render();
  }

  // Drag on the pad: the puck follows the pointer.
  const fromPointer = (e: PointerEvent) => {
    const r = pad.getBoundingClientRect();
    if (!r.width || !r.height) return;
    moveTo((e.clientX - r.left) / r.width, 1 - (e.clientY - r.top) / r.height);
  };
  let dragging: number | null = null;
  /** The effect a press turned on because none was on: it goes off again on let-go. */
  let pressEffect: EffectId | null = null;
  pad.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    dragging = e.pointerId;
    pad.setPointerCapture?.(e.pointerId);
    pad.classList.add('is-dragging');
    // Nothing on: the press plays the effect used last, or the first one (Filter), until let go.
    if (!fx.getState().effect) {
      pressEffect = lastEffect ?? EFFECTS[0].id;
      select(pressEffect);
    }
    fromPointer(e);
    throwOn();
  });
  pad.addEventListener('pointermove', (e) => {
    if (e.pointerId === dragging) fromPointer(e);
  });
  const end = (e: PointerEvent) => {
    if (e.pointerId !== dragging) return;
    dragging = null;
    pad.classList.remove('is-dragging');
    throwOff();
    if (pressEffect) {
      // Only if the DJ didn't pick another effect mid-press.
      if (fx.getState().effect === pressEffect) select(null);
      pressEffect = null;
    }
  };
  pad.addEventListener('pointerup', end);
  pad.addEventListener('pointercancel', end);
  // Double-click puts the puck back in the middle.
  pad.addEventListener('dblclick', () => moveTo(0.5, 0.5));

  pad.addEventListener('keydown', (e) => {
    const d = e.shiftKey ? KEY_STEP / 10 : KEY_STEP;
    const s = fx.getState();
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-d, 0],
      ArrowRight: [d, 0],
      ArrowUp: [0, d],
      ArrowDown: [0, -d],
    };
    const m = moves[e.key];
    if (!m) return;
    e.preventDefault();
    moveTo(s.x + m[0], s.y + m[1]);
  });

  render();

  return {
    el,
    /** Redraws the readout (the deck's BPM changed). */
    refresh: render,
    select,
    setBypass,
    moveTo,
    /**
     * Holds the FX key (or the phone's FX button): shows the floating grid centred under the
     * pointer, puts the puck in the middle (Nico: a hold always starts there) and plays the effect
     * (through Bypass) until `release`. With no effect on, it plays the one used last, or the
     * first (Filter) if none has been picked yet.
     */
    hold(pointer: { x: number; y: number }) {
      if (floatAt) return;
      if (!floatEl.isConnected) document.body.append(floatEl);
      // Nothing on: the hold plays the effect used last, or the first one.
      if (!fx.getState().effect) select(lastEffect ?? EFFECTS[0].id);
      moveTo(0.5, 0.5);
      floatFrom = { ...pointer };
      floatAt = floatPlacement(pointer, { x: 0.5, y: 0.5 }, { width: window.innerWidth, height: window.innerHeight });
      floatEl.style.left = `${floatAt.left}px`;
      floatEl.style.top = `${floatAt.top}px`;
      floatEl.style.setProperty('--fx-float', `${FLOAT_SIZE}px`);
      floatEl.hidden = false;
      throwOn();
    },
    /**
     * The pointer moved while the FX key is held: the puck moves with it from the middle, by the
     * pointer's travel since the hold began (so a grid kept inside the window at an edge still
     * starts in the middle rather than jumping to where the pointer is).
     */
    follow(pointer: { x: number; y: number }) {
      if (!floatAt) return;
      moveTo(0.5 + (pointer.x - floatFrom.x) / FLOAT_SIZE, 0.5 - (pointer.y - floatFrom.y) / FLOAT_SIZE);
    },
    /** Lets go of the FX key: the grid goes and the effect goes off (Bypass on), whatever it was before. */
    release() {
      if (!floatAt) return;
      floatAt = null;
      floatEl.hidden = true;
      bypassed = true;
      throwOff();
    },
    /** Toggles Bypass (a tap on the FX key). */
    toggleBypass() {
      setBypass(!bypassed);
      playBlip('press');
    },
    isHeld: () => floatAt !== null,
    /** No effect, the puck centred, Wet full, Bypass off: how the pad starts. */
    reset() {
      wet.setValue(100);
      fx.setWet(1);
      fx.setXY(0.5, 0.5);
      setBypass(false);
      select(null);
    },
  };
}

export type FxPad = ReturnType<typeof createFxPad>;
