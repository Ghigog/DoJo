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

export function routeFor(choice: OutputChoice, anyCued: boolean, canPickDevice: boolean): OutputRoute {
  if (canPickDevice && choice.main !== choice.cue) return 'separate';
  return anyCued ? 'split' : 'stereo';
}
