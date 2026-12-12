import { describe, expect, it, vi } from 'vitest';
import type { Mixer } from '../../audio/mixer/mixer';
import type { OutputChoice, OutputRoute } from '../../audio/mixer/route';
import { routeFor } from '../../audio/mixer/route';
import { createOutputPickers, deviceName } from './output-picker';

function fakeMixer(cued: () => boolean) {
  let outputs: OutputChoice = { main: '', cue: '' };
  const listeners: ((r: OutputRoute) => void)[] = [];
  const mixer = {
    getOutputs: () => ({ ...outputs }),
    getRoute: () => routeFor(outputs, cued(), true),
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

describe('createOutputPickers', () => {
  it('lists the outputs and picks a device for the headphones', async () => {
    const { mixer } = fakeMixer(() => false);
    const pickers = createOutputPickers(mixer, devices, null);
    await flush();
    expect([...pickers.cue.options].map((o) => o.textContent)).toEqual(['Default', 'MacBook Speakers', 'USB Audio CODEC']);
    pickers.cue.value = 'usb';
    pickers.cue.dispatchEvent(new Event('change'));
    await flush();
    expect(mixer.setOutputs).toHaveBeenLastCalledWith({ main: '', cue: 'usb' });
  });

  it('names the ear on the shared device while the mix is split', async () => {
    let cued = false;
    const { mixer, fire } = fakeMixer(() => cued);
    const pickers = createOutputPickers(mixer, devices, null);
    await flush();
    cued = true;
    fire();
    expect(pickers.main.selectedOptions[0].textContent).toBe('Default · R');
    expect(pickers.cue.selectedOptions[0].textContent).toBe('Default · L');
  });
});
