import { describe, expect, it } from 'vitest';
import { BUTTONS_KEY, loadButtonChoice, saveButtonChoice } from './source-buttons';

const memory = () => {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
};

describe('button choice', () => {
  const live = { cloud: ['koofr', 'dropbox'], stream: ['youtube'] };

  it('defaults to the first live source of each kind', () => {
    expect(loadButtonChoice(memory(), live)).toEqual({ cloud: 'koofr', stream: 'youtube' });
    expect(loadButtonChoice(undefined, { cloud: ['koofr'], stream: [] })).toEqual({ cloud: 'koofr', stream: '' });
  });

  it('remembers a choice and drops one that is no longer live', () => {
    const storage = memory();
    saveButtonChoice(storage, { cloud: 'dropbox', stream: 'youtube' });
    expect(loadButtonChoice(storage, live)).toEqual({ cloud: 'dropbox', stream: 'youtube' });
    expect(loadButtonChoice(storage, { cloud: ['koofr'], stream: [] })).toEqual({ cloud: 'koofr', stream: '' });
  });

  it('ignores junk', () => {
    const storage = memory();
    storage.setItem(BUTTONS_KEY, 'not json');
    expect(loadButtonChoice(storage, live)).toEqual({ cloud: 'koofr', stream: 'youtube' });
    storage.setItem(BUTTONS_KEY, JSON.stringify({ cloud: 3 }));
    expect(loadButtonChoice(storage, live).cloud).toBe('koofr');
  });
});
