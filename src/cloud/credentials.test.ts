import { beforeEach, describe, expect, it } from 'vitest';
import { clearCredentials, loadCredentials, loadLastBrowsed, saveCredentials, saveLastBrowsed } from './credentials';

const creds = { email: 'dj@example.com', password: 'pw' };
beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});

describe('credential store', () => {
  it('keeps credentials in sessionStorage unless remembered, and clears both', () => {
    saveCredentials('koofr', creds, false);
    expect(loadCredentials('koofr')).toEqual(creds);
    expect(localStorage.length).toBe(0);
    clearCredentials('koofr');
    expect(loadCredentials('koofr')).toBeNull();
    expect(sessionStorage.length).toBe(0);
    expect(localStorage.length).toBe(0);
  });

  it('remembers in localStorage and prefers session on load', () => {
    saveCredentials('koofr', creds, true);
    expect(sessionStorage.length).toBe(0);
    expect(loadCredentials('koofr')).toEqual(creds);
    sessionStorage.setItem('dojo.cloud.koofr.credentials', JSON.stringify({ email: 's', password: 's' }));
    expect(loadCredentials('koofr')?.email).toBe('s');
    clearCredentials('koofr');
    expect(localStorage.length).toBe(0);
  });

  it('is keyed per source', () => {
    saveCredentials('koofr', creds, false);
    expect(loadCredentials('drive')).toBeNull();
  });

  it('stores last browsed in sessionStorage only', () => {
    saveLastBrowsed('koofr', { mountId: 'm1', path: '/Music' });
    expect(loadLastBrowsed('koofr')).toEqual({ mountId: 'm1', path: '/Music' });
    expect(localStorage.length).toBe(0);
  });
});
