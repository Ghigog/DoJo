/** What the crate's Cloud and Stream buttons open, chosen by right-clicking them; remembered per device. */
export interface ButtonChoice {
  cloud: string;
  stream: string;
}

export const BUTTONS_KEY = 'dojo.buttons';

/**
 * The remembered choice, with each slot checked against the live source ids for it:
 * an unknown or missing id falls back to the first live one ('' when there is none).
 */
export function loadButtonChoice(
  storage: Pick<Storage, 'getItem'> | undefined,
  live: { cloud: string[]; stream: string[] },
): ButtonChoice {
  let raw: Partial<ButtonChoice> = {};
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(BUTTONS_KEY) ?? '{}');
    if (parsed && typeof parsed === 'object') raw = parsed as Partial<ButtonChoice>;
  } catch {
    /* unreadable: defaults */
  }
  const pick = (id: unknown, ids: string[]) => (typeof id === 'string' && ids.includes(id) ? id : (ids[0] ?? ''));
  return { cloud: pick(raw.cloud, live.cloud), stream: pick(raw.stream, live.stream) };
}

export function saveButtonChoice(storage: Pick<Storage, 'setItem'> | undefined, choice: ButtonChoice): void {
  try {
    storage?.setItem(BUTTONS_KEY, JSON.stringify(choice));
  } catch {
    /* storage blocked: the choice lasts this session */
  }
}
