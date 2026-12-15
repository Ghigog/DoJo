import { createKnob, createSlider, type RangeControl, type Tool } from '../controls';
import type { DeckId, EqBand, Mixer } from '../../audio/mixer/mixer';
import { playBlip } from '../ui-sounds';
import { keyCap } from '../key-hints/key-hints';
import type { KeyControl } from '../../app/glide';
import { PHONES_ICON, SPEAKER_ICON } from './icons';
import { browserDevices, createOutputPickers, type DeviceSource } from './output-picker';
import './mixer-panel.css';

export interface MixerPanelOptions {
  mixer: Mixer;
  /** A press on a deck's channel strip selects that deck for the keyboard. */
  onActivate?: (id: DeckId) => void;
  /** The output devices for the pickers (default: the browser's). */
  devices?: DeviceSource | null;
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
  /** L: this deck to the headphones, or back out. */
  togglePhones(): void;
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

export function createMixerPanel({ mixer, onActivate, devices = browserDevices() }: MixerPanelOptions): MixerPanel {
  const el = document.createElement('section');
  el.className = 'panel dojo-mixer';
  el.setAttribute('aria-label', 'Mixer');

  const bar = document.createElement('div');
  bar.className = 'panel-bar dojo-mixer-bar';
  const heading = document.createElement('h2');
  heading.textContent = 'Mixer';
  heading.setAttribute('aria-hidden', 'true');
  // Each channel's deck letter rides in the bar, over its channel (A left, B right).
  const tags = {} as Record<DeckId, HTMLElement>;
  for (const id of DECKS) {
    const tag = document.createElement('span');
    tag.className = 'dojo-mixer-deck';
    tag.dataset.deck = id;
    tag.textContent = id;
    tag.setAttribute('aria-hidden', 'true');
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
    // 'EQ', with the Q / E cap on the mixer's side (flattens that deck's EQ whichever deck is selected,
    // so the cap always shows).
    const title = document.createElement('h3');
    title.className = 'dojo-mixer-head';
    title.setAttribute('aria-hidden', 'true');
    const resetCap = keyCap(id === 'A' ? 'Q' : 'E', { always: true });
    resetCap.classList.add('dojo-mixer-toggle-key');
    title.append(document.createTextNode('EQ'));
    if (id === 'A') title.append(resetCap);
    else title.prepend(resetCap);

    const knobs = document.createElement('div');
    knobs.className = 'dojo-mixer-eq';
    const eq = {} as Record<EqBand, RangeControl>;
    for (const { band, label, tool, keys } of BANDS) {
      const knob = createKnob({
        label: `Deck ${id} ${label}`, min: -1, max: 1, step: 0.01, value: 0, defaultValue: 0, tool, stops: band === 'low',
        face: label.toUpperCase(),
        format: (v) => (v === 0 ? 'Flat' : v.toFixed(2)),
        onInput: (v) => channel.setEq(band, v),
      });
      eq[band] = knob;
      knob.el.dataset.coach = `${id}:${band}`;
      const row = document.createElement('div');
      row.className = 'dojo-mixer-item dojo-mixer-knob';
      // Down key on the knob's left, up key on its right.
      row.append(keyCap(keys[0]), knob.el, keyCap(keys[1]));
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
      togglePhones() {},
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
    // Under the fader: this deck to the headphones (heard there whatever its fader and the crossfader say).
    const phones = document.createElement('button');
    phones.type = 'button';
    phones.className = 'dojo-mixer-phones';
    phones.dataset.coach = `${id}:phones`;
    phones.setAttribute('aria-label', `Deck ${id} to headphones`);
    phones.setAttribute('aria-pressed', 'false');
    phones.innerHTML = PHONES_ICON;
    phones.append(keyCap('L', { corner: true }));
    phones.addEventListener('mousedown', (e) => e.preventDefault()); // keep Space for Play / pause
    const setPhones = (on: boolean) => {
      channel.setCue(on);
      phones.setAttribute('aria-pressed', String(on));
      showCued();
      playBlip(on ? 'press' : 'release');
    };
    phones.addEventListener('click', () => setPhones(phones.getAttribute('aria-pressed') !== 'true'));
    handles[id].togglePhones = () => setPhones(phones.getAttribute('aria-pressed') !== 'true');
    volumeItem.append(phones);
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
  // The two outputs: Main (what the room hears) and the headphones, each a volume dial and, where the
  // browser can send sound to a chosen device, a device picker.
  const outs = document.createElement('div');
  outs.className = 'dojo-mixer-out';
  const pickers = devices && mixer.canPickDevices() ? createOutputPickers(mixer, devices) : null;
  const outDial = (label: string, icon: string, tool: Tool, set: (v: number) => void, picker?: HTMLElement) => {
    const dial = createKnob({
      label, min: 0, max: 1, step: 0.01, value: 1, defaultValue: 1, tool, face: icon,
      format: (v) => `${Math.round(v * 100)}%`,
      onInput: set,
    });
    const item = document.createElement('div');
    item.className = 'dojo-mixer-out-item';
    item.append(dial.el);
    if (picker) item.append(picker);
    return item;
  };
  const phonesOut = outDial('Headphone volume', PHONES_ICON, 'cue', (v) => mixer.setPhonesVolume(v), pickers?.cueEl);
  outs.append(
    outDial('Main volume', SPEAKER_ICON, 'crossfader', (v) => mixer.setMainVolume(v), pickers?.mainEl),
    phonesOut,
  );
  // Greyed while no deck is in the headphones: the headphone buttons are what feed it.
  const showCued = () => {
    const { A, B } = mixer.getState().channels;
    phonesOut.toggleAttribute('data-idle', !A.cue && !B.cue);
  };
  showCued();
  const head = document.createElement('div');
  head.className = 'dojo-mixer-cross-head';
  head.append(outs, caption, centreKey);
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
