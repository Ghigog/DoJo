import { describe, expect, it, vi } from 'vitest';
import type { Mixer } from '../../audio/mixer/mixer';
import type { OutputChoice, OutputRoute } from '../../audio/mixer/route';
import { routeFor } from '../../audio/mixer/route';
import { createOutputPickers, deviceKind, deviceName } from './output-picker';

function fakeMixer(cued: () => boolean) {
  let outputs: OutputChoice = { main: '', cue: '' };
  let defaultId = '';
  const listeners: ((r: OutputRoute) => void)[] = [];
  const mixer = {
    getOutputs: () => ({ ...outputs }),
    getRoute: () => routeFor(outputs, cued(), true, defaultId),
    setDefaultOutput: (id: string) => {
      defaultId = id;
    },
    setOutputs: vi.fn(async (next: OutputChoice) => {
      outputs = { ...next };
      for (const l of listeners) l(mixer.getRoute());
    }),
    onRouteChange: (l: (r: OutputRoute) => void) => listeners.push(l),
  };
  return { mixer: mixer as unknown as Mixer, fire: () => listeners.forEach((l) => l(mixer.getRoute())) };
}

const flush = () => new Promise((r) => setTimeout(r, 0));
const devices = {
  enumerateDevices: async () => [
    { kind: 'audiooutput', deviceId: 'default', label: 'Default - MacBook Speakers' },
    { kind: 'audiooutput', deviceId: 'spk', label: 'MacBook Speakers' },
    { kind: 'audiooutput', deviceId: 'usb', label: 'USB Audio CODEC (08bb:2902)' },
    { kind: 'audioinput', deviceId: 'mic', label: 'Mic' },
  ],
};

describe('deviceName', () => {
  it('drops the default prefix and USB ids, and names unnamed devices', () => {
    expect(deviceName('Default - Speakers', 0)).toBe('Speakers');
    expect(deviceName('USB Audio CODEC (08bb:2902)', 1)).toBe('USB Audio CODEC');
    expect(deviceName('', 2)).toBe('Output 3');
  });
});

describe('deviceKind', () => {
  it('tells the computer, headphones and other outputs apart by name', () => {
    expect(deviceKind('MacBook Air Speakers')).toBe('laptop');
    expect(deviceKind('External Headphones')).toBe('phones');
    expect(deviceKind('AirPods Pro')).toBe('phones');
    expect(deviceKind('USB Audio CODEC')).toBe('speaker');
  });
});

describe('createOutputPickers', () => {
  it('lists the outputs and picks a device for the headphones', async () => {
    const { mixer } = fakeMixer(() => false);
    const pickers = createOutputPickers(mixer, devices, null);
    await flush();
    expect([...pickers.cue.options].map((o) => o.textContent)).toEqual(['MacBook Speakers', 'USB Audio CODEC']);
    expect(pickers.cue.value).toBe('spk');
    pickers.cue.value = 'usb';
    pickers.cue.dispatchEvent(new Event('change'));
    await flush();
    expect(mixer.setOutputs).toHaveBeenLastCalledWith({ main: '', cue: 'usb' });
  });

  it('lights the ear each mix gets while split on one device', async () => {
    let cued = false;
    const { mixer, fire } = fakeMixer(() => cued);
    const pickers = createOutputPickers(mixer, devices, null);
    await flush();
    expect(pickers.mainEl.querySelectorAll('.is-lit')).toHaveLength(0);
    cued = true;
    fire();
    expect(pickers.mainEl.dataset.ear).toBe('R');
    expect(pickers.cueEl.dataset.ear).toBe('L');
    expect(pickers.mainEl.querySelectorAll('.is-lit')).toHaveLength(1);
    expect(pickers.cueEl.querySelectorAll('.is-lit')).toHaveLength(1);
  });

  it('keeps the default device as Default, so it follows the system', async () => {
    const { mixer } = fakeMixer(() => false);
    const pickers = createOutputPickers(mixer, devices, null);
    await flush();
    pickers.main.value = 'spk';
    pickers.main.dispatchEvent(new Event('change'));
    await flush();
    expect(mixer.setOutputs).toHaveBeenLastCalledWith({ main: '', cue: '' });
  });

  it('keeps Default in the list while it is unknown which device that is', async () => {
    const { mixer } = fakeMixer(() => false);
    const pickers = createOutputPickers(mixer, {
      enumerateDevices: async () => [{ kind: 'audiooutput', deviceId: 'x', label: '' }],
      unlockNames: async () => {},
    }, null);
    await flush();
    expect([...pickers.cue.options].map((o) => o.textContent)).toEqual(['Default', 'Output 1', 'Show device names…']);
  });

  it('splits when one picker is Default and the other names the device the default is', async () => {
    const { mixer } = fakeMixer(() => true);
    const pickers = createOutputPickers(mixer, {
      enumerateDevices: async () => [
        { kind: 'audiooutput', deviceId: 'default', label: 'Default - External Headphones', groupId: 'g1' },
        { kind: 'audiooutput', deviceId: 'phones', label: 'External Headphones', groupId: 'g1' },
        { kind: 'audiooutput', deviceId: 'spk', label: 'MacBook Air Speakers', groupId: 'g2' },
      ],
    }, null);
    await flush();
    pickers.cue.value = 'phones';
    pickers.cue.dispatchEvent(new Event('change'));
    await flush();
    expect(mixer.getRoute()).toBe('split');
    pickers.main.value = 'spk';
    pickers.main.dispatchEvent(new Event('change'));
    await flush();
    expect(mixer.getRoute()).toBe('separate');
  });
});
