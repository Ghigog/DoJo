let ctx: AudioContext | null = null;

/** One shared AudioContext, created on first use. */
export function getAudioContext(): AudioContext {
  ctx ??= new AudioContext();
  return ctx;
}

/** Resume the context; call from the first user gesture (browsers start it suspended). */
export async function unlockAudio(): Promise<void> {
  const c = getAudioContext();
  if (c.state === 'suspended') await c.resume();
}
