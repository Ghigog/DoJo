import { describe, expect, it, vi } from 'vitest';
import type { DeckId, EqBand, Mixer } from '../../audio/mixer/mixer';
import { createMixerPanel } from './mixer-panel';

function setup() {
  const channels = {
    A: { input: {} as AudioNode, setVolume: vi.fn(), setEq: vi.fn() },
    B: { input: {} as AudioNode, setVolume: vi.fn(), setEq: vi.fn() },
  };
  const mixer: Mixer = {
    channel: (id: DeckId) => channels[id],
    setCrossfader: vi.fn(),
    getLevel: () => 0,
  };
  const { el } = createMixerPanel({ mixer });
  const find = (label: string) => el.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
  return { channels, mixer, el, find };
}
const key = (el: HTMLElement, k: string) =>
  el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

describe('mixer panel', () => {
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
    const input = find('Deck B Volume') as HTMLInputElement;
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
    expect(tools('crossfader')).toBe(1);
    expect(tools('eq-low') + tools('eq-mid') + tools('eq-high')).toBe(6);
    const text = [...el.querySelectorAll('.dojo-mixer-label, .dojo-mixer-deck')].map((n) => n.textContent);
    expect(text).toEqual(expect.arrayContaining(['A', 'B', 'Low', 'Mid', 'High', 'Volume', 'Crossfader']));
  });
});
