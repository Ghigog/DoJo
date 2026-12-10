import type { EffectId } from '../../audio/fx/params';

/** Line icons for the effect buttons, drawn in currentColor on a 24 x 24 grid. */
const PATHS: Record<EffectId, string> = {
  // A low-pass curve: flat, then rolling off.
  filter: '<path d="M2 8h10c4 0 5 3 7 11M2 21h20"/>',
  // Echoes: the same hit, quieter each time.
  echo: '<path d="M4 4v16M10 7v10M16 10v4M21 11v2"/>',
  // A stopwatch: time set by hand.
  delay: '<circle cx="12" cy="13" r="8"/><path d="M12 13V9M10 3h4"/>',
  // A source sounding out into a room.
  reverb: '<circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 4.9a10 10 0 0 0 0 14.2M19.1 4.9a10 10 0 0 1 0 14.2"/>',
  // Two waves sliding past each other.
  flanger: '<path d="M2 9c3-4 5-4 7 0s4 4 7 0 4-4 6 0M2 15c3-4 5-4 7 0s4 4 7 0 4-4 6 0"/>',
  // Notches in the sound: a comb.
  phaser: '<path d="M3 19v-8a2 2 0 0 1 4 0v8M10 19v-8a2 2 0 0 1 4 0v8M17 19v-8a2 2 0 0 1 4 0v8"/>',
};

export function effectIcon(id: EffectId): string {
  return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square">${PATHS[id]}</svg>`;
}
