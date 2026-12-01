import { createKnob, createSlider, type RangeControl, type Tool } from '../controls';
import type { DeckId, EqBand, Mixer } from '../../audio/mixer/mixer';
import './mixer-panel.css';

export interface MixerPanelOptions {
  mixer: Mixer;
}

export interface MixerPanel {
  el: HTMLElement;
}

const DECKS: DeckId[] = ['A', 'B'];
const BANDS: { band: EqBand; label: string; tool: Tool }[] = [
  { band: 'low', label: 'Low', tool: 'eq-low' },
  { band: 'mid', label: 'Mid', tool: 'eq-mid' },
  { band: 'high', label: 'High', tool: 'eq-high' },
];

function labelled(text: string, control: RangeControl, className: string): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = className;
  const caption = document.createElement('span');
  caption.className = 'dojo-mixer-label';
  caption.textContent = text;
  caption.setAttribute('aria-hidden', 'true');
  wrap.append(control.el, caption);
  return wrap;
}

export function createMixerPanel({ mixer }: MixerPanelOptions): MixerPanel {
  const el = document.createElement('section');
  el.className = 'glass dojo-mixer';
  el.setAttribute('aria-label', 'Mixer');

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
        label: `Deck ${id} ${label}`, min: -1, max: 1, step: 0.1, value: 0, defaultValue: 0, tool,
        format: (v) => (v === 0 ? 'Flat' : v.toFixed(1)),
        onInput: (v) => channel.setEq(band, v),
      });
      knobs.append(labelled(label, knob, 'dojo-mixer-item'));
    }

    const volume = createSlider({
      label: `Deck ${id} Volume`, orientation: 'vertical', min: 0, max: 1, step: 0.01,
      value: 0.8, defaultValue: 0.8, tool: 'volume',
      format: (v) => `${Math.round(v * 100)}%`,
      onInput: (v) => channel.setVolume(v),
    });
    channel.setVolume(0.8);

    strip.append(title, knobs, labelled('Volume', volume, 'dojo-mixer-item'));
    channels.append(strip);
  }

  const crossfader = createSlider({
    label: 'Crossfader', orientation: 'horizontal', min: -1, max: 1, step: 0.01,
    value: 0, defaultValue: 0, tool: 'crossfader',
    format: (v) => (v === 0 ? 'Centre' : v < 0 ? `A ${Math.round(-v * 100)}%` : `B ${Math.round(v * 100)}%`),
    onInput: (v) => mixer.setCrossfader(v),
  });

  el.append(channels, labelled('Crossfader', crossfader, 'dojo-mixer-cross'));
  return { el };
}
