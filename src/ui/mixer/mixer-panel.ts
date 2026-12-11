import { createKnob, createSlider, type RangeControl, type Tool } from '../controls';
import type { DeckId, EqBand, Mixer } from '../../audio/mixer/mixer';
import { playBlip } from '../ui-sounds';
import { keyCap } from '../key-hints/key-hints';
import { altKey } from '../key-hints/modifier';
import type { KeyControl } from '../../app/glide';
import './mixer-panel.css';

export interface MixerPanelOptions {
  mixer: Mixer;
  /** A press on a deck's channel strip selects that deck for the keyboard. */
  onActivate?: (id: DeckId) => void;
}

/** The crossfader for the keys: A / D glide it, Alt snaps it to an end (its only stops). */
export interface CrossfaderHandle extends KeyControl {
  /** Snaps to Centre with the reset blip. */
  centre(): void;
  /** Jumps all the way to one end in one move: −1 deck A, 1 deck B (a click on an end, Alt+A / Alt+D). */
  snap(side: -1 | 1): void;
}

/** One channel strip, driven from the keyboard shortcuts. */
export interface ChannelHandle {
  /** The EQ knobs for the keys (stops: kill, Flat, full). */
  eq: Record<EqBand, KeyControl>;
  /** The channel fader for the keys (stops: 0, 80%, 100%). */
  volume: KeyControl;
  /** Puts every band back to Flat and the volume fader at `volume`, quietly (the tutorial's fresh start). */
  reset(volume: number): void;
  /** Every EQ band back to flat, silently (no blip); the fader stays. */
  resetEqs(): void;
  /** Q / E: every EQ band back to flat, with the reset blip and a glimpse of each knob. */
  flattenEqs(): void;
}

export interface MixerPanel {
  el: HTMLElement;
  crossfader: CrossfaderHandle;
  channels: Record<DeckId, ChannelHandle>;
  /** Marks the strip the keyboard shortcuts act on. */
  setActive(id: DeckId): void;
}

/** The fader's default: where it starts, and a stop for the keys between 0 and full. */
export const DEFAULT_VOLUME = 0.8;
/** How long the value bubble stays up after a key press. */
const SHOW_MS = 700;

const DECKS: DeckId[] = ['A', 'B'];
const BANDS: { band: EqBand; label: string; tool: Tool; keys: [string, string] }[] = [
  { band: 'high', label: 'High', tool: 'eq-high', keys: ['U', 'I'] },
  { band: 'mid', label: 'Mid', tool: 'eq-mid', keys: ['J', 'K'] },
  { band: 'low', label: 'Low', tool: 'eq-low', keys: ['N', 'M'] },
];

/** Shows the value bubble for a moment, as if the control were being turned. */
function flash(control: RangeControl, timers: Map<RangeControl, number>) {
  control.setHeld(true);
  clearTimeout(timers.get(control));
  timers.set(control, window.setTimeout(() => control.setHeld(false), SHOW_MS));
}

function labelled(text: string, control: RangeControl, className: string): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = className;
  const caption = document.createElement('span');
  caption.className = 'label dojo-mixer-label';
  caption.textContent = text;
  caption.setAttribute('aria-hidden', 'true');
  wrap.append(control.el, caption);
  return wrap;
}

export function createMixerPanel({ mixer, onActivate }: MixerPanelOptions): MixerPanel {
  const el = document.createElement('section');
  el.className = 'panel dojo-mixer';
  el.setAttribute('aria-label', 'Mixer');

  const bar = document.createElement('div');
  bar.className = 'panel-bar dojo-mixer-bar';
  const heading = document.createElement('h2');
  heading.textContent = 'Mixer';
  heading.setAttribute('aria-hidden', 'true');
  // Each channel's deck letter rides in the bar, over its channel (A left, B right), with its
  // Q / E cap (flattens that deck's EQ, whichever deck is selected, so the cap always shows).
  const tags = {} as Record<DeckId, HTMLElement>;
  for (const id of DECKS) {
    const tag = document.createElement('span');
    tag.className = 'dojo-mixer-deck';
    tag.dataset.deck = id;
    tag.textContent = id;
    tag.setAttribute('aria-hidden', 'true');
    const resetKey = id === 'A' ? 'Q' : 'E';
    const cap = keyCap(resetKey, { always: true });
    cap.classList.add('dojo-mixer-toggle-key');
    tag.append(cap);
    tag.title = `Deck ${id} channel · ${resetKey} puts its EQ back to flat`;
    tags[id] = tag;
  }
  bar.append(tags.A, heading, tags.B);

  const channels = document.createElement('div');
  channels.className = 'dojo-mixer-channels';
  const handles = {} as Record<DeckId, ChannelHandle>;
  const strips = {} as Record<DeckId, HTMLElement>;
  const timers = new Map<RangeControl, number>();

  for (const id of DECKS) {
    const channel = mixer.channel(id);
    const strip = document.createElement('div');
    strip.className = 'dojo-mixer-channel';
    strip.dataset.deck = id;
    const title = document.createElement('h3');
    title.className = 'dojo-mixer-head';
    title.textContent = 'EQ';
    title.setAttribute('aria-hidden', 'true');

    const knobs = document.createElement('div');
    knobs.className = 'dojo-mixer-eq';
    const eq = {} as Record<EqBand, RangeControl>;
    for (const { band, label, tool, keys } of BANDS) {
      const knob = createKnob({
        label: `Deck ${id} ${label}`, min: -1, max: 1, step: 0.01, value: 0, defaultValue: 0, tool,
        format: (v) => (v === 0 ? 'Flat' : v.toFixed(2)),
        onInput: (v) => channel.setEq(band, v),
      });
      knob.el.title = `${label}: tap ${keys[0]} / ${keys[1]} to turn it down / up (tap again: faster, Shift: twice as fast) · ${altKey(keys[0])} / ${altKey(keys[1])} jump to the next stop (kill, Flat, full) · selected deck`;
      eq[band] = knob;
      knob.el.dataset.coach = `${id}:${band}`;
      const row = labelled(label, knob, 'dojo-mixer-item dojo-mixer-knob');
      // Down key on the knob's left, up key on its right.
      row.prepend(keyCap(keys[0]));
      knob.el.after(keyCap(keys[1]));
      knobs.append(row);
    }

    const volume = createSlider({
      label: `Deck ${id} Fader`, orientation: 'vertical', min: 0, max: 1, step: 0.01,
      value: DEFAULT_VOLUME, defaultValue: DEFAULT_VOLUME, tool: 'volume', ticks: 11,
      format: (v) => `${Math.round(v * 100)}%`,
      onInput: (v) => channel.setVolume(v),
    });
    channel.setVolume(DEFAULT_VOLUME);
    volume.el.dataset.coach = `${id}:fader`;
    volume.el.title = `Fader: tap ↑ / ↓ to slide it (selected deck; tap again: faster, Shift: twice as fast) · ${altKey('↑')} / ${altKey('↓')} jump to 0, 80% or full`;

    /** A knob or fader as the keys see it: `apply` passes its (step-rounded) value to the sound. */
    const keyControl = (
      control: RangeControl, min: number, max: number, stops: number[], apply: (v: number) => void, home: number,
    ): KeyControl => ({
      min, max, stops,
      getValue: () => control.getValue(),
      setValue(value) {
        control.setValue(value);
        apply(control.getValue());
      },
      setHeld(held) {
        clearTimeout(timers.get(control));
        control.setHeld(held);
      },
      jump(value) {
        control.setValue(value);
        apply(control.getValue());
        playBlip(value === home ? 'reset' : 'press');
        flash(control, timers);
      },
    });
    const eqKeys = {} as Record<EqBand, KeyControl>;
    for (const { band } of BANDS) {
      eqKeys[band] = keyControl(eq[band], -1, 1, [-1, 0, 1], (v) => channel.setEq(band, v), 0);
    }
    handles[id] = {
      eq: eqKeys,
      volume: keyControl(volume, 0, 1, [0, DEFAULT_VOLUME, 1], (v) => channel.setVolume(v), DEFAULT_VOLUME),
      resetEqs() {
        for (const { band } of BANDS) {
          eq[band].setValue(0);
          channel.setEq(band, 0);
        }
      },
      flattenEqs() {
        for (const { band } of BANDS) {
          eq[band].setValue(0);
          channel.setEq(band, 0);
          flash(eq[band], timers);
        }
        playBlip('reset');
      },
      reset(value) {
        for (const { band } of BANDS) {
          eq[band].setValue(0);
          channel.setEq(band, 0);
        }
        volume.setValue(value);
        channel.setVolume(volume.getValue());
      },
    };
    strip.addEventListener('pointerdown', () => onActivate?.(id));
    strips[id] = strip;

    const volumeItem = labelled('Fader', volume, 'dojo-mixer-item dojo-mixer-volume');
    // ↑ / ↓ beside the Fader caption, on its line, so the strip doesn't grow.
    const volumeCaption = volumeItem.querySelector('.dojo-mixer-label')!;
    const volumeLine = document.createElement('span');
    volumeLine.className = 'dojo-mixer-keys';
    volumeCaption.replaceWith(volumeLine);
    volumeLine.append(keyCap('↑'), volumeCaption, keyCap('↓'));
    strip.append(title, knobs, volumeItem);
    channels.append(strip);
  }

  const crossfader = createSlider({
    label: 'Crossfader', orientation: 'horizontal', min: -1, max: 1, step: 0.01,
    value: 0, defaultValue: 0, tool: 'crossfader', ticks: 11,
    format: (v) => (v === 0 ? 'Centre' : v < 0 ? `A ${Math.round(-v * 100)}%` : `B ${Math.round(v * 100)}%`),
    onInput: (v) => mixer.setCrossfader(v),
  });

  const cross = document.createElement('div');
  cross.className = 'dojo-mixer-cross';
  const caption = document.createElement('span');
  caption.className = 'label dojo-mixer-label';
  caption.textContent = 'Crossfader';
  caption.setAttribute('aria-hidden', 'true');
  const centreKey = document.createElement('span');
  centreKey.className = 'dojo-mixer-keys dojo-mixer-cross-centre';
  centreKey.append(keyCap('C'), document.createTextNode('centre'));
  centreKey.setAttribute('aria-hidden', 'true');
  const head = document.createElement('div');
  head.className = 'dojo-mixer-cross-head';
  head.append(caption, centreKey);
  const track = document.createElement('div');
  track.className = 'dojo-mixer-cross-track';
  // Each end names its deck; with key hints on it shows the key that fades there instead (A / D).
  // A click on an end snaps the crossfader all the way there, in one move (a Kat!).
  const end = (letter: 'A' | 'B', key: string, value: -1 | 1) => {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'dojo-mixer-cross-end';
    node.dataset.coach = `${letter}:crossfader-end`;
    node.setAttribute('aria-label', `Snap the crossfader to deck ${letter}`);
    node.title = `Snap to deck ${letter} (${altKey(key)})`;
    const deck = document.createElement('span');
    deck.className = 'dojo-mixer-cross-letter';
    deck.textContent = letter;
    const cap = keyCap(key, { always: true });
    cap.classList.add('dojo-mixer-cross-key');
    node.append(deck, cap);
    node.addEventListener('mousedown', (e) => e.preventDefault()); // keep Space for Play / pause
    // Snap as the button goes down, not on the click (the release), which comes ~100 ms later and would land
    // a Kat! late. A click with no press before it (Enter / Space on a focused end) still snaps.
    let pressed = false;
    node.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      pressed = true;
      crossfade.snap(value);
    });
    node.addEventListener('click', () => {
      if (!pressed) crossfade.snap(value);
      pressed = false;
    });
    return node;
  };
  crossfader.el.dataset.coach = 'crossfader';
  track.append(end('A', 'A', -1), crossfader.el, end('B', 'D', 1));
  cross.append(head, track);

  el.append(bar, channels, cross);
  const crossfade: CrossfaderHandle = {
    min: -1,
    max: 1,
    stops: [-1, 1],
    getValue: () => crossfader.getValue(),
    setValue(value) {
      crossfader.setValue(value);
      mixer.setCrossfader(crossfader.getValue());
    },
    setHeld: (held) => crossfader.setHeld(held),
    centre() {
      if (crossfader.getValue() === 0) return;
      crossfade.setValue(0);
      playBlip('reset');
    },
    snap(side) {
      if (crossfader.getValue() === side) return;
      crossfade.setValue(side);
      playBlip('press');
    },
    jump: (value) => crossfade.snap(value < 0 ? -1 : 1),
  };

  crossfader.el.title = `Crossfader: tap A / D to fade (tap again: faster, Shift: twice as fast), ${altKey('A')} / ${altKey('D')} snap, C centre`;

  return {
    el,
    crossfader: crossfade,
    channels: handles,
    setActive(active) {
      for (const id of DECKS) {
        strips[id].toggleAttribute('data-active', id === active);
        tags[id].toggleAttribute('data-active', id === active);
      }
    },
  };
}
