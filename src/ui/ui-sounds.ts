/** Soft UI blips. They go straight to ctx.destination, never through the mix bus or meter. */
export type BlipKind = 'press' | 'release' | 'reset';

const STORAGE_KEY = 'dojo.ui-sounds-muted';
const BLIPS: Record<BlipKind, { hz: number; seconds: number }> = {
  press: { hz: 660, seconds: 0.09 },
  release: { hz: 520, seconds: 0.07 },
  reset: { hz: 880, seconds: 0.12 },
};
const BLIP_GAIN = 0.08;

let mutedFallback = true;
let getCtx: () => AudioContext | null = () => null;

export function initUiSounds(source: () => AudioContext | null): void {
  getCtx = source;
}

export function isUiSoundsMuted(): boolean {
  try {
    // Off by default: only an explicit '0' (the person turned sounds on) unmutes.
    return localStorage.getItem(STORAGE_KEY) !== '0';
  } catch {
    return mutedFallback;
  }
}

export function setUiSoundsMuted(muted: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // Storage unavailable: the choice lasts only until reload.
    mutedFallback = muted;
  }
}

export function playBlip(kind: BlipKind): void {
  if (isUiSoundsMuted()) return;
  const ctx = getCtx();
  if (!ctx) return;
  if (ctx.state === 'suspended') void ctx.resume();
  const { hz, seconds } = BLIPS[kind];
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(hz, now);
  osc.frequency.exponentialRampToValueAtTime(hz * 1.25, now + seconds);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(BLIP_GAIN, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
  osc.connect(gain).connect(ctx.destination);
  osc.start(now);
  osc.stop(now + seconds + 0.02);
}
