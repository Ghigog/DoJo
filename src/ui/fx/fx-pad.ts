import type { DeckFx } from '../../audio/fx/fx';
import { EFFECTS, describe, effectInfo, type EffectId } from '../../audio/fx/params';
import { createButton, createKnob } from '../controls';
import { playBlip } from '../ui-sounds';
import { effectIcon } from './icons';
import './fx-pad.css';

export interface FxPadOptions {
  deck: 'A' | 'B';
  fx: DeckFx;
  /** The deck's BPM as it plays now, for Echo's readout. */
  getBpm?: () => number | null;
}

/** Arrow keys move the puck this far (Shift: a tenth of it). */
const KEY_STEP = 0.05;

export const NO_EFFECT_TEXT = 'Pick an effect';

/**
 * The deck FX pad: an XY square that drives the chosen effect's two settings, six effect
 * buttons, Wet (how much of the effect you hear) and Bypass (the clean track alone).
 */
export function createFxPad({ deck, fx, getBpm = () => null }: FxPadOptions) {
  const el = document.createElement('section');
  el.className = 'dojo-fx';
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
  });
  wet.el.classList.add('dojo-fx-wet');
  const wetLabel = document.createElement('span');
  wetLabel.className = 'dojo-fx-wet-label';
  wetLabel.textContent = 'Wet';
  wetLabel.setAttribute('aria-hidden', 'true');
  const wetBox = document.createElement('div');
  wetBox.className = 'dojo-fx-wet-box';
  wetBox.append(wet.el, wetLabel);

  let bypassed = false;
  const bypass = createButton({
    label: 'Bypass',
    tool: 'fx',
    onPress: () => setBypass(!bypassed),
  });
  bypass.el.classList.add('is-ghost', 'dojo-fx-bypass');
  bypass.el.setAttribute('aria-pressed', 'false');
  bypass.el.title = 'Bypass: hear the clean track, keep the effect set up';

  const head = document.createElement('div');
  head.className = 'dojo-fx-head';
  head.append(chip, readout, wetBox, bypass.el);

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
    b.title = `${info.name}: X ${info.x}, Y ${info.y}`;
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

  function render() {
    const s = fx.getState();
    el.dataset.effect = s.effect ?? '';
    el.toggleAttribute('data-bypass', s.bypass);
    for (const [id, b] of buttons) {
      const on = id === s.effect;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', String(on));
    }
    bypass.el.classList.toggle('is-on', s.bypass);
    bypass.el.setAttribute('aria-pressed', String(s.bypass));
    const left = `${s.x * 100}%`;
    const top = `${(1 - s.y) * 100}%`;
    lineX.style.top = top;
    lineY.style.left = left;
    puck.style.left = left;
    puck.style.top = top;
    if (!s.effect) {
      readout.textContent = NO_EFFECT_TEXT;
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
    fx.select(id);
    render();
  }

  function setBypass(on: boolean) {
    bypassed = on;
    fx.setBypass(on);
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
  pad.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    dragging = e.pointerId;
    pad.setPointerCapture?.(e.pointerId);
    pad.classList.add('is-dragging');
    fromPointer(e);
  });
  pad.addEventListener('pointermove', (e) => {
    if (e.pointerId === dragging) fromPointer(e);
  });
  const end = (e: PointerEvent) => {
    if (e.pointerId !== dragging) return;
    dragging = null;
    pad.classList.remove('is-dragging');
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
