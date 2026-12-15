import { describe, expect, it, vi } from 'vitest';
import type { DeckId, EqBand, Mixer } from '../../audio/mixer/mixer';
import { createMixerPanel } from './mixer-panel';

function setup(onActivate?: (id: DeckId) => void) {
  const channels = {
    A: { input: {} as AudioNode, setVolume: vi.fn(), setEq: vi.fn(), setCue: vi.fn() },
    B: { input: {} as AudioNode, setVolume: vi.fn(), setEq: vi.fn(), setCue: vi.fn() },
  };
  const mixer: Mixer = {
    channel: (id: DeckId) => channels[id],
    setCrossfader: vi.fn(),
    getLevel: () => 0,
    getState: () => ({
      crossfader: 0,
      channels: { A: { volume: 1, eq: { low: 0, mid: 0, high: 0 }, cue: false }, B: { volume: 1, eq: { low: 0, mid: 0, high: 0 }, cue: false } },
      main: 1,
      phones: 1,
    }),
    setMainVolume: vi.fn(),
    setPhonesVolume: vi.fn(),
    setOutputs: vi.fn(async () => {}),
    getOutputs: () => ({ main: '', cue: '' }),
    setDefaultOutput: () => {},
    getRoute: () => 'stereo',
    canPickDevices: () => false,
    onRouteChange: vi.fn(),
  };
  const panel = createMixerPanel({ mixer, onActivate, devices: null });
  const { el, crossfader } = panel;
  const find = (label: string) => el.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
  return { channels, mixer, el, find, crossfader, panel };
}
const key = (el: HTMLElement, k: string) =>
  el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

describe('mixer panel', () => {
  it('key controls move the EQ and the fader, with their stops', () => {
    const { channels, find, panel } = setup();
    const high = panel.channels.B.eq.high;
    expect(high.stops).toEqual([-1, 0, 1]);
    high.setValue(0.2);
    expect(channels.B.setEq).toHaveBeenLastCalledWith('high', 0.2);
    expect(find('Deck B High').getAttribute('aria-valuenow')).toBe('0.2');
    high.jump(-1);
    expect(channels.B.setEq).toHaveBeenLastCalledWith('high', -1);
    expect(high.getValue()).toBe(-1);
    const fader = panel.channels.A.volume;
    expect(fader.stops).toEqual([0, 0.8, 1]);
    fader.setValue(0.75);
    expect(channels.A.setVolume).toHaveBeenLastCalledWith(0.75);
    expect((find('Deck A Fader') as HTMLInputElement).value).toBe('0.75');
    expect(channels.B.setVolume).not.toHaveBeenCalledWith(0.75);
  });

  it('puts A / B in the mixer bar, and EQ with its Q / E cap over the knobs, whichever deck is selected', () => {
    const { el } = setup();
    const cap = (id: string) => el.querySelector(`.dojo-mixer-channel[data-deck="${id}"] .dojo-mixer-head .dojo-mixer-toggle-key`)!;
    const bar = [...el.querySelectorAll('.dojo-mixer-bar > *')].map((n) => n.textContent);
    expect(bar).toEqual(['A', 'Mixer', 'B']);
    const heads = [...el.querySelectorAll('.dojo-mixer-channel .dojo-mixer-head')];
    expect(heads.map((n) => [...n.childNodes].filter((c) => c.nodeType === 3).map((c) => c.textContent).join(''))).toEqual(['EQ', 'EQ']);
    expect(cap('A').textContent).toBe('Q');
    expect(cap('B').textContent).toBe('E');
    expect(cap('A').classList.contains('is-always')).toBe(true);
    // The knobs wear their band on their face.
    expect([...el.querySelectorAll('.dojo-mixer-channel[data-deck="A"] .dojo-knob-face')].map((n) => n.textContent)).toEqual(['HIGH', 'MID', 'LOW']);
  });

  it('sends a deck to the headphones from the button under its fader, or with togglePhones (L)', () => {
    const { channels, find, panel } = setup();
    const button = find('Deck B to headphones');
    button.click();
    expect(channels.B.setCue).toHaveBeenLastCalledWith(true);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    panel.channels.B.togglePhones();
    expect(channels.B.setCue).toHaveBeenLastCalledWith(false);
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(channels.A.setCue).not.toHaveBeenCalled();
  });

  it('has Main and headphone volume dials, and no device pickers where none can be chosen', () => {
    const { el, mixer, find } = setup();
    const main = find('Main volume');
    main.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    expect(mixer.setMainVolume).toHaveBeenLastCalledWith(0.99);
    expect(find('Headphone volume')).toBeTruthy();
    expect(el.querySelector('.dojo-mixer-out-pick')).toBeNull();
  });

  it('a press on a strip selects that deck', () => {
    const onActivate = vi.fn();
    const { find } = setup(onActivate);
    find('Deck B High').dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(onActivate).toHaveBeenLastCalledWith('B');
    find('Deck A Fader').dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(onActivate).toHaveBeenLastCalledWith('A');
  });

  it('marks the selected strip', () => {
    const { el, panel } = setup();
    panel.setActive('B');
    const strip = (id: string) => el.querySelector(`.dojo-mixer-channel[data-deck="${id}"]`)!;
    expect(strip('B').hasAttribute('data-active')).toBe(true);
    expect(strip('A').hasAttribute('data-active')).toBe(false);
    const tag = (id: string) => el.querySelector(`.dojo-mixer-bar .dojo-mixer-deck[data-deck="${id}"]`)!;
    expect(tag('B').hasAttribute('data-active')).toBe(true);
    expect(tag('A').hasAttribute('data-active')).toBe(false);
  });

  it('flattens one deck\'s EQ and leaves its fader and the other deck alone', () => {
    const { channels, panel, find } = setup();
    panel.channels.A.eq.low.setValue(-1);
    panel.channels.A.eq.high.setValue(0.5);
    panel.channels.B.eq.mid.setValue(0.3);
    panel.channels.A.volume.setValue(0.4);
    panel.channels.A.flattenEqs();
    expect(find('Deck A Low').getAttribute('aria-valuetext')).toBe('Flat');
    expect(find('Deck A High').getAttribute('aria-valuetext')).toBe('Flat');
    expect(channels.A.setEq).toHaveBeenLastCalledWith('low', 0);
    expect(panel.channels.A.volume.getValue()).toBe(0.4);
    expect(panel.channels.B.eq.mid.getValue()).toBe(0.3);
  });

  it('moves the crossfader and centres it on double-click', () => {
    const { mixer, find } = setup();
    const input = find('Crossfader') as HTMLInputElement;
    input.value = '-1';
    input.dispatchEvent(new Event('input'));
    expect(mixer.setCrossfader).toHaveBeenLastCalledWith(-1);
    input.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(mixer.setCrossfader).toHaveBeenLastCalledWith(0);
  });

  it('sets volume per deck, starting at 0.8', () => {
    const { channels, find } = setup();
    const input = find('Deck B Fader') as HTMLInputElement;
    expect(input.value).toBe('0.8');
    input.value = '0.5';
    input.dispatchEvent(new Event('input'));
    expect(channels.B.setVolume).toHaveBeenLastCalledWith(0.5);
    expect(channels.A.setVolume).not.toHaveBeenCalledWith(0.5);
  });

  it.each<[EqBand, string]>([['low', 'Low'], ['mid', 'Mid'], ['high', 'High']])(
    'sets the %s EQ per deck and springs back to flat on double-click',
    (band, label) => {
      const { channels, find } = setup();
      const knob = find(`Deck B ${label}`);
      key(knob, 'Home');
      expect(channels.B.setEq).toHaveBeenLastCalledWith(band, -1);
      knob.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      expect(channels.B.setEq).toHaveBeenLastCalledWith(band, 0);
      expect(channels.A.setEq).not.toHaveBeenCalled();
    },
  );

  it('colour-codes tools and labels every control', () => {
    const { el } = setup();
    const tools = (t: string) => el.querySelectorAll(`[data-tool="${t}"]`).length;
    expect(tools('volume')).toBe(2);
    expect(tools('crossfader')).toBe(2); // the crossfader and the Main dial
    expect(tools('cue')).toBe(1); // the headphone dial
    expect(tools('eq-low') + tools('eq-mid') + tools('eq-high')).toBe(6);
    const text = [...el.querySelectorAll('.dojo-mixer-label, .dojo-mixer-deck')].map((n) => n.textContent);
    expect(text).toEqual(expect.arrayContaining(['A', 'B', 'Fader', 'Crossfader']));
  });

  const notch = (el: HTMLElement, n = 1) => {
    for (let i = 0; i < n; i++) el.dispatchEvent(new WheelEvent('wheel', { deltaY: -40, bubbles: true, cancelable: true }));
  };

  it('turns an EQ knob by 0.01 per wheel notch', () => {
    const { channels, find } = setup();
    const knob = find('Deck A Mid');
    notch(knob);
    expect(knob.getAttribute('aria-valuetext')).toBe('0.01');
    expect(channels.A.setEq).toHaveBeenLastCalledWith('mid', 0.01);
  });

  it('lands an EQ knob on any hundredth', () => {
    const { find } = setup();
    const knob = find('Deck A Mid');
    notch(knob, 37);
    expect(knob.getAttribute('aria-valuetext')).toBe('0.37');
    knob.dispatchEvent(new WheelEvent('wheel', { deltaY: 40, bubbles: true, cancelable: true }));
    knob.dispatchEvent(new WheelEvent('wheel', { deltaY: 40, bubbles: true, cancelable: true }));
    knob.dispatchEvent(new WheelEvent('wheel', { deltaY: 40, bubbles: true, cancelable: true }));
    expect(knob.getAttribute('aria-valuetext')).toBe('0.34');
  });

  it('moves a volume fader by 1% per wheel notch', () => {
    const { channels, find } = setup();
    const fader = find('Deck A Fader');
    notch(fader);
    expect(fader.getAttribute('aria-valuetext')).toBe('81%');
    expect(channels.A.setVolume).toHaveBeenLastCalledWith(0.81);
  });

  it('moves the crossfader by 1% per wheel notch', () => {
    const { find } = setup();
    const fader = find('Crossfader');
    notch(fader);
    expect(fader.getAttribute('aria-valuetext')).toBe('B 1%');
  });

  it('snaps the crossfader to an end when that end is clicked', () => {
    const { mixer, el, crossfader } = setup();
    const ends = el.querySelectorAll<HTMLButtonElement>('.dojo-mixer-cross-end');
    ends[1].click();
    expect(crossfader.getValue()).toBe(1);
    expect(mixer.setCrossfader).toHaveBeenLastCalledWith(1);
    ends[0].click();
    expect(crossfader.getValue()).toBe(-1);
    // A mouse press snaps on the way down, before the release.
    ends[1].dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    expect(crossfader.getValue()).toBe(1);
    expect(ends[0].getAttribute('aria-label')).toBe('Snap the crossfader to deck A');
  });

  it('sets the crossfader from code and centres it', () => {
    const { mixer, find, crossfader, el } = setup();
    crossfader.setValue(0.6);
    expect(mixer.setCrossfader).toHaveBeenLastCalledWith(0.6);
    expect(crossfader.getValue()).toBe(0.6);
    crossfader.setValue(-0.6);
    expect(find('Crossfader').getAttribute('aria-valuetext')).toBe('A 60%');
    crossfader.centre();
    expect(find('Crossfader').getAttribute('aria-valuetext')).toBe('Centre');
    expect(mixer.setCrossfader).toHaveBeenLastCalledWith(0);
    crossfader.setHeld(true);
    expect(el.querySelector('.dojo-mixer-cross-track [data-tool="crossfader"]')!.classList.contains('is-dragging')).toBe(true);
    crossfader.setHeld(false);
    expect(el.querySelector('.dojo-mixer-cross-track [data-tool="crossfader"]')!.classList.contains('is-dragging')).toBe(false);
  });
});
