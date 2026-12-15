/**
 * Where the main mix and the headphone (cue) mix go, from the two device choices.
 *
 * - `stereo`: nothing is cued, so the main mix plays in stereo and the headphone mix is silent.
 * - `split`: both use the same device, so the headphone mix plays in the left ear and the main mix
 *   in the right (each folded to mono).
 * - `separate`: two devices, so the main mix plays on one and the headphone mix on the other.
 */
export type OutputRoute = 'stereo' | 'split' | 'separate';

/** A device id from `enumerateDevices`; '' is the system default. */
export interface OutputChoice {
  main: string;
  cue: string;
}

/**
 * `defaultId` is the device the system default is right now (plugging headphones into a Mac makes them
 * the default), so "Default" on one picker and that same device named on the other is one device: split,
 * not two mixes on top of each other in the same headphones.
 */
export function routeFor(choice: OutputChoice, anyCued: boolean, canPickDevice: boolean, defaultId = ''): OutputRoute {
  const device = (id: string) => id || defaultId;
  if (canPickDevice && device(choice.main) !== device(choice.cue)) return 'separate';
  return anyCued ? 'split' : 'stereo';
}

/**
 * Which real device the system default is, from `enumerateDevices`: Chrome lists it twice, as 'default'
 * ("Default - MacBook Air Speakers") and under its own id, with the same group. '' when it can't tell.
 */
export function defaultOutputId(devices: { kind: string; deviceId: string; label: string; groupId?: string }[]): string {
  const outs = devices.filter((d) => d.kind === 'audiooutput');
  const def = outs.find((d) => d.deviceId === 'default');
  if (!def) return '';
  const real = outs.filter((d) => d.deviceId !== 'default' && d.deviceId !== 'communications');
  const name = def.label.replace(/^Default - /, '');
  const byLabel = name ? real.filter((d) => d.label === name) : [];
  if (byLabel.length === 1) return byLabel[0].deviceId;
  const byGroup = def.groupId ? real.filter((d) => d.groupId === def.groupId) : [];
  return byGroup.length === 1 ? byGroup[0].deviceId : '';
}
