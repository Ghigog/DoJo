/**
 * The longest track a crate takes, in seconds (Nico: no tracks over 15 minutes, so an hour-long
 * mix in a playlist doesn't land in the crate). YouTube listings leave them out up front; other
 * sources drop them once a decode says how long they are.
 */
export const MAX_TRACK_SECONDS = 15 * 60;

export const tooLong = (seconds: number | null | undefined): boolean =>
  typeof seconds === 'number' && seconds > MAX_TRACK_SECONDS;
