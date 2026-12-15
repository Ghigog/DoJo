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
  /** Each picker as shown: the chosen device's icon, with the native list over it. */
  mainEl: HTMLElement;
  cueEl: HTMLElement;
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

export type DeviceKind = 'laptop' | 'phones' | 'speaker';

/** What a device looks like, from its name: the computer's own speakers, headphones, or any other output. */
export function deviceKind(name: string): DeviceKind {
  if (/head(phone|set)|ear(phone|bud)|airpods|buds|beats/i.test(name)) return 'phones';
  if (/macbook|imac|built-?in|internal|laptop/i.test(name)) return 'laptop';
  return 'speaker';
}

const icon = (body: string) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square">${body}</svg>`;
/** Headphones, each cup lit or not: `ear` lights one (the split's ear), 'both' both, null none. */
export function deviceIcon(kind: DeviceKind, ear: 'L' | 'R' | 'both' | null): string {
  if (kind === 'laptop' && !ear) return icon('<rect x="4" y="5" width="16" height="11"/><path d="M1.5 19.5h21"/>');
  if (kind === 'speaker' && !ear) return icon('<rect x="5" y="2.5" width="14" height="19"/><circle cx="12" cy="14.5" r="3.5"/><path d="M12 6.5v.5"/>');
  const lit = (on: boolean) => (on ? ' class="is-lit"' : '');
  return icon('<path d="M4 15v-3a8 8 0 0 1 16 0v3"/>'
    + `<rect x="2.5" y="14" width="5" height="7"${lit(ear === 'L' || ear === 'both')}/>`
    + `<rect x="16.5" y="14" width="5" height="7"${lit(ear === 'R' || ear === 'both')}/>`);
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
    select.className = 'dojo-mixer-out-select';
    select.setAttribute('aria-label', label);
    const face = document.createElement('span');
    face.className = 'dojo-mixer-out-face';
    const el = document.createElement('span');
    el.className = 'dojo-mixer-out-pick';
    el.append(face, select);
    return { el, face, select };
  };
  const mainPick = make('Main output device');
  const cuePick = make('Headphone output device');
  const main = mainPick.select;
  const cue = cuePick.select;
  let list: { id: string; name: string }[] = [{ id: '', name: 'Default' }];
  let named = false;
  /** The device the system default is now ('' if unknown). */
  let defaultId = '';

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
    // Default is listed under the device it is, once that's known: the list names devices, never "Default".
    const shown = defaultId && list.some((d) => d.id === defaultId) ? list.filter((d) => d.id !== '') : list;
    const pairs = [[mainPick, outputs.main, 'R'], [cuePick, outputs.cue, 'L']] as const;
    for (const [{ select, face, el }, picked, ear] of pairs) {
      const chosen = picked || (shown === list ? '' : defaultId);
      select.replaceChildren();
      for (const device of shown) {
        const option = document.createElement('option');
        option.value = device.id;
        option.textContent = device.name;
        select.append(option);
      }
      if (!named && devices.unlockNames) {
        const option = document.createElement('option');
        option.value = NAMES;
        option.textContent = 'Show device names…';
        select.append(option);
      }
      select.value = shown.some((d) => d.id === chosen) ? chosen : (shown[0]?.id ?? '');
      const name = shown.find((d) => d.id === select.value)?.name ?? '';
      // Split: headphones on that device with the ear it gets lit. Else the device itself, the headphone
      // picker's headphones lit whole.
      const kind = deviceKind(name);
      face.innerHTML = deviceIcon(kind, split ? ear : ear === 'L' && kind === 'phones' ? 'both' : null);
      el.dataset.ear = split ? ear : '';
    }
  };

  const refresh = async () => {
    const all = await devices.enumerateDevices().catch(() => []);
    const outs = all.filter((d) => d.kind === 'audiooutput' && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications');
    named = outs.some((d) => d.label);
    defaultId = defaultOutputId(all);
    mixer.setDefaultOutput(defaultId);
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
    // The device that is the default stays "Default", so it follows the system when headphones go in or out.
    const value = select.value === defaultId ? '' : select.value;
    const next = { ...mixer.getOutputs(), [which]: value };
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
  return { mainEl: mainPick.el, cueEl: cuePick.el, main, cue, refresh };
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
