import { createKnob, createSlider, type RangeControl, type Tool } from '../controls';
import type { DeckId, EqBand, Mixer } from '../../audio/mixer/mixer';
import { playBlip } from '../ui-sounds';
import './mixer-panel.css';

export interface MixerPanelOptions {
  mixer: Mixer;
  /** A press on a deck's channel strip selects that deck for the keyboard. */
  onActivate?: (id: DeckId) => void;
}

export interface CrossfaderHandle {
  getValue(): number;
  /** Moves the slider and the mixer's crossfader. */
  setValue(value: number): void;
  /** Shows the dragging look while the keys drive the crossfader. */
  setHeld(held: boolean): void;
  /** Snaps to Centre with the reset blip. */
  centre(): void;
}

/** One channel strip, driven from the keyboard shortcuts. */
export interface ChannelHandle {
  /** Turns a band one step up or down. */
  nudgeEq(band: EqBand, direction: -1 | 1): void;
  /** Turns a band all the way down. */
  killEq(band: EqBand): void;
  /** Puts a band back to the middle (Flat). */
  resetEq(band: EqBand): void;
  /** Moves the volume fader one step up or down. */
  nudgeVolume(direction: -1 | 1): void;
}

export interface MixerPanel {
  el: HTMLElement;
  crossfader: CrossfaderHandle;
  channels: Record<DeckId, ChannelHandle>;
  /** Marks the strip the keyboard shortcuts act on. */
  setActive(id: DeckId): void;
}

/** Keyboard step per press: EQ knobs run -1..1, volume 0..1. */
export const EQ_KEY_STEP = 0.1;
export const VOLUME_KEY_STEP = 0.05;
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
  bar.append(heading);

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
    const title = document.createElement('h2');
    title.className = 'dojo-mixer-deck';
    title.textContent = id;

    const knobs = document.createElement('div');
    knobs.className = 'dojo-mixer-eq';
    const eq = {} as Record<EqBand, RangeControl>;
    for (const { band, label, tool, keys } of BANDS) {
      const knob = createKnob({
        label: `Deck ${id} ${label}`, min: -1, max: 1, step: 0.01, value: 0, defaultValue: 0, tool,
        format: (v) => (v === 0 ? 'Flat' : v.toFixed(2)),
        onInput: (v) => channel.setEq(band, v),
      });
      knob.el.title = `${label}: ${keys[0]} down, ${keys[1]} up · Shift+${keys[0]} kill, Shift+${keys[1]} Flat (selected deck)`;
      eq[band] = knob;
      knobs.append(labelled(label, knob, 'dojo-mixer-item dojo-mixer-knob'));
    }

    const volume = createSlider({
      label: `Deck ${id} Volume`, orientation: 'vertical', min: 0, max: 1, step: 0.01,
      value: 0.8, defaultValue: 0.8, tool: 'volume', ticks: 11,
      format: (v) => `${Math.round(v * 100)}%`,
      onInput: (v) => channel.setVolume(v),
    });
    channel.setVolume(0.8);
    volume.el.title = 'Volume: ↑ up, ↓ down (selected deck)';

    const setEq = (band: EqBand, value: number) => {
      const knob = eq[band];
      knob.setValue(value);
      channel.setEq(band, knob.getValue());
      flash(knob, timers);
    };
    handles[id] = {
      nudgeEq: (band, direction) => setEq(band, eq[band].getValue() + direction * EQ_KEY_STEP),
      killEq: (band) => setEq(band, -1),
      resetEq(band) {
        if (eq[band].getValue() !== 0) playBlip('reset');
        setEq(band, 0);
      },
      nudgeVolume(direction) {
        volume.setValue(volume.getValue() + direction * VOLUME_KEY_STEP);
        channel.setVolume(volume.getValue());
        flash(volume, timers);
      },
    };
    strip.addEventListener('pointerdown', () => onActivate?.(id));
    strips[id] = strip;

    strip.append(title, knobs, labelled('Volume', volume, 'dojo-mixer-item dojo-mixer-volume'));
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
  const track = document.createElement('div');
  track.className = 'dojo-mixer-cross-track';
  const end = (letter: string) => {
    const node = document.createElement('span');
    node.className = 'dojo-mixer-cross-end';
    node.textContent = letter;
    node.setAttribute('aria-hidden', 'true');
    return node;
  };
  track.append(end('A'), crossfader.el, end('B'));
  cross.append(caption, track);

  el.append(bar, channels, cross);
  const crossfade: CrossfaderHandle = {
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
  };

  crossfader.el.title = 'Crossfader: A / D fade, C centre';

  return {
    el,
    crossfader: crossfade,
    channels: handles,
    setActive(active) {
      for (const id of DECKS) strips[id].toggleAttribute('data-active', id === active);
    },
  };
}
