import type { Mixer } from '../../audio/mixer/mixer';
import { defaultOutputId } from '../../audio/mixer/route';

/** The browser calls the picker needs; injectable for tests. */
export interface DeviceSource {
  enumerateDevices(): Promise<{ kind: string; deviceId: string; label: string; groupId?: string }[]>;
  /** Asks once for device names (browsers hide them until the page may use a microphone). */
  unlockNames?(): Promise<void>;
  onChange?(listener: () => void): void;
}

export interface OutputPickers {
  main: HTMLSelectElement;
  cue: HTMLSelectElement;
  /** Re-reads the device list. */
  refresh(): Promise<void>;
}

const NAMES = '__names';
const STORAGE_KEY = 'dojo.outputs';

/** A device's name in the list, without the browser's "Default - " prefix or USB ids. */
export function deviceName(label: string, index: number): string {
  const name = label.replace(/^Default - /, '').replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '').trim();
  return name || `Output ${index + 1}`;
}

/**
 * The two device pickers under the Main and headphone dials. When both use the same device the mix is split,
 * and each picker says which ear it has: "Speakers · R" (main) and "Speakers · L" (headphones).
 */
export function createOutputPickers(
  mixer: Mixer, devices: DeviceSource, storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeStorage(),
): OutputPickers {
  const make = (label: string) => {
    const select = document.createElement('select');
    select.className = 'dojo-mixer-out-pick';
    select.setAttribute('aria-label', label);
    return select;
  };
  const main = make('Main output device');
  const cue = make('Headphone output device');
  let list: { id: string; name: string }[] = [{ id: '', name: 'Default' }];
  let named = false;

  const saved = (() => {
    try {
      return JSON.parse(storage?.getItem(STORAGE_KEY) ?? '') as { main: string; cue: string };
    } catch {
      return null;
    }
  })();

  const render = () => {
    const outputs = mixer.getOutputs();
    const split = mixer.getRoute() === 'split';
    for (const [select, chosen, ear] of [[main, outputs.main, 'R'], [cue, outputs.cue, 'L']] as const) {
      select.replaceChildren();
      for (const device of list) {
        const option = document.createElement('option');
        option.value = device.id;
        option.textContent = split && device.id === chosen ? `${device.name} · ${ear}` : device.name;
        select.append(option);
      }
      if (!named && devices.unlockNames) {
        const option = document.createElement('option');
        option.value = NAMES;
        option.textContent = 'Show device names…';
        select.append(option);
      }
      select.value = list.some((d) => d.id === chosen) ? chosen : '';
    }
  };

  const refresh = async () => {
    const all = await devices.enumerateDevices().catch(() => []);
    const outs = all.filter((d) => d.kind === 'audiooutput' && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications');
    named = outs.some((d) => d.label);
    mixer.setDefaultOutput(defaultOutputId(all));
    list = [{ id: '', name: 'Default' }, ...outs.map((d, i) => ({ id: d.deviceId, name: deviceName(d.label, i) }))];
    // A saved device that is gone falls back to the default.
    const outputs = mixer.getOutputs();
    const known = (id: string) => (list.some((d) => d.id === id) ? id : '');
    if (known(outputs.main) !== outputs.main || known(outputs.cue) !== outputs.cue) {
      await mixer.setOutputs({ main: known(outputs.main), cue: known(outputs.cue) });
    }
    render();
  };

  const pick = async (which: 'main' | 'cue', select: HTMLSelectElement) => {
    if (select.value === NAMES) {
      await devices.unlockNames?.().catch(() => {});
      await refresh();
      return;
    }
    const next = { ...mixer.getOutputs(), [which]: select.value };
    await mixer.setOutputs(next);
    storage?.setItem(STORAGE_KEY, JSON.stringify(next));
    render();
  };
  main.addEventListener('change', () => void pick('main', main));
  cue.addEventListener('change', () => void pick('cue', cue));
  mixer.onRouteChange(render);
  devices.onChange?.(() => void refresh());

  render();
  void (async () => {
    await refresh();
    if (saved && typeof saved.main === 'string' && typeof saved.cue === 'string') {
      const known = (id: string) => (list.some((d) => d.id === id) ? id : '');
      await mixer.setOutputs({ main: known(saved.main), cue: known(saved.cue) });
      render();
    }
  })();
  return { main, cue, refresh };
}

/** The browser's device list, with a one-time microphone ask to reveal device names. */
export function browserDevices(): DeviceSource | null {
  const media = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
  if (!media?.enumerateDevices) return null;
  return {
    enumerateDevices: () => media.enumerateDevices(),
    async unlockNames() {
      const stream = await media.getUserMedia({ audio: true });
      for (const track of stream.getTracks()) track.stop();
    },
    onChange: (listener) => media.addEventListener?.('devicechange', listener),
  };
}

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
