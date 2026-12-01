import { createKnob, createSlider, type RangeControl, type Tool } from '../controls';
import type { DeckId, EqBand, Mixer } from '../../audio/mixer/mixer';
import { playBlip } from '../ui-sounds';
import './mixer-panel.css';

export interface MixerPanelOptions {
  mixer: Mixer;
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

export interface MixerPanel {
  el: HTMLElement;
  crossfader: CrossfaderHandle;
}

const DECKS: DeckId[] = ['A', 'B'];
const BANDS: { band: EqBand; label: string; tool: Tool }[] = [
  { band: 'high', label: 'High', tool: 'eq-high' },
  { band: 'mid', label: 'Mid', tool: 'eq-mid' },
  { band: 'low', label: 'Low', tool: 'eq-low' },
];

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

export function createMixerPanel({ mixer }: MixerPanelOptions): MixerPanel {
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
    for (const { band, label, tool } of BANDS) {
      const knob = createKnob({
        label: `Deck ${id} ${label}`, min: -1, max: 1, step: 0.02, wheelStep: 0.1, value: 0, defaultValue: 0, tool,
        format: (v) => (v === 0 ? 'Flat' : v.toFixed(2)),
        onInput: (v) => channel.setEq(band, v),
      });
      knobs.append(labelled(label, knob, 'dojo-mixer-item dojo-mixer-knob'));
    }

    const volume = createSlider({
      label: `Deck ${id} Volume`, orientation: 'vertical', min: 0, max: 1, step: 0.01, wheelStep: 0.05,
      value: 0.8, defaultValue: 0.8, tool: 'volume', ticks: 11,
      format: (v) => `${Math.round(v * 100)}%`,
      onInput: (v) => channel.setVolume(v),
    });
    channel.setVolume(0.8);

    strip.append(title, knobs, labelled('Volume', volume, 'dojo-mixer-item dojo-mixer-volume'));
    channels.append(strip);
  }

  const crossfader = createSlider({
    label: 'Crossfader', orientation: 'horizontal', min: -1, max: 1, step: 0.01, wheelStep: 0.05,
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

  return { el, crossfader: crossfade };
}
