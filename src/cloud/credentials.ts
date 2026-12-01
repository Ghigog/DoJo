import type { Credentials } from './source';

export interface LastBrowsed {
  mountId: string;
  path: string;
}

const credKey = (sourceId: string) => `dojo.cloud.${sourceId}.credentials`;
const browsedKey = (sourceId: string) => `dojo.cloud.${sourceId}.last`;

function isCredentials(value: unknown): value is Credentials {
  const v = value as Credentials | null;
  return !!v && typeof v.email === 'string' && typeof v.password === 'string';
}

/** Session storage by default; local storage only when the DJ asks to be remembered. */
export function saveCredentials(sourceId: string, creds: Credentials, remember: boolean): void {
  clearCredentials(sourceId);
  (remember ? localStorage : sessionStorage).setItem(credKey(sourceId), JSON.stringify(creds));
}

export function loadCredentials(sourceId: string): Credentials | null {
  for (const store of [sessionStorage, localStorage]) {
    const raw = store.getItem(credKey(sourceId));
    if (!raw) continue;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (isCredentials(parsed)) return parsed;
    } catch {
      /* corrupt entry: ignore */
    }
  }
  return null;
}

export function clearCredentials(sourceId: string): void {
  sessionStorage.removeItem(credKey(sourceId));
  localStorage.removeItem(credKey(sourceId));
}

export function saveLastBrowsed(sourceId: string, last: LastBrowsed): void {
  sessionStorage.setItem(browsedKey(sourceId), JSON.stringify(last));
}

export function loadLastBrowsed(sourceId: string): LastBrowsed | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(browsedKey(sourceId)) ?? 'null') as LastBrowsed | null;
    return v && typeof v.mountId === 'string' && typeof v.path === 'string' ? v : null;
  } catch {
    return null;
  }
}
