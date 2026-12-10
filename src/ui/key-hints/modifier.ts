/**
 * How to write Alt / Option, the modifier that snaps a control to its next stop. Pure and
 * import-free (the tutorial's copy uses it too): "⌥A" on a Mac, "Alt+A" everywhere else.
 */
export const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform ?? '');

export function altKey(key: string, mac = IS_MAC): string {
  return mac ? `⌥${key}` : `Alt+${key}`;
}
