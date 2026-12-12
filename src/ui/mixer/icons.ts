/** Line icons for the mixer's outputs, drawn in currentColor on a 24 x 24 grid. */
const svg = (body: string) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square">${body}</svg>`;

/** Half a pair of headphones: one tilted earpad, its headband rising and cut off. The headphone mix. */
export const PHONES_ICON = svg(
  '<path d="M9.5 10.5L10.5 7C12 3 17 1.5 21 3.5"/>'
  + '<rect x="4.5" y="10" width="8" height="12" rx="2" transform="rotate(15 8.5 16)" fill="currentColor"/>',
);

/** A loudspeaker sounding out. The main mix (what the room hears). */
export const SPEAKER_ICON = svg(
  '<path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor"/><path d="M16 9a4.5 4.5 0 0 1 0 6M19 6a9 9 0 0 1 0 12"/>',
);
