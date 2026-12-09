import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as store from '../../cloud/credentials';
import { createFakeSource, FAKE_DESCRIPTOR } from './fake-source';
import { createSourceSheet, type FolderPick, type SourcePick } from './source-sheet';

const flush = () => new Promise((r) => setTimeout(r, 0));

function mount(onPick: (p: SourcePick) => void = () => {}, onPickFolder?: (p: FolderPick) => void) {
  const opener = document.createElement('button');
  document.body.append(opener);
  opener.focus();
  const sheet = createSourceSheet({
    store,
    onPick,
    onPickFolder,
    sources: [
      { descriptor: FAKE_DESCRIPTOR, create: (c) => createFakeSource(c, { failing: c.password === 'down' }) },
      { descriptor: { ...FAKE_DESCRIPTOR, id: 'dropbox', displayName: 'Dropbox' }, comingSoon: true },
    ],
  });
  document.body.append(sheet.el);
  return { sheet, opener };
}
const q = (s: string) => document.querySelector<HTMLElement>(s)!;
const btn = (text: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === text) as HTMLButtonElement;
const press = (el: Element, key: string) =>
  el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
const names = () => [...document.querySelectorAll('.dojo-source-row .dojo-source-name')].map((n) => n.textContent);

async function connect(password = 'right') {
  (q('.dojo-source-pick') as HTMLButtonElement).click();
  const inputs = document.querySelectorAll<HTMLInputElement>('.dojo-source-input');
  inputs[0].value = 'dj@example.com';
  inputs[1].value = password;
  btn('Connect').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
  await flush();
}

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});
afterEach(() => {
  document.body.innerHTML = '';
});

describe('source picker', () => {
  it('lists Koofr enabled and the other providers disabled as coming soon', () => {
    const { sheet } = mount();
    sheet.open('A');
    const dialog = q('[role="dialog"]');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBeTruthy();
    const rows = [...document.querySelectorAll<HTMLButtonElement>('.dojo-source-pick')];
    expect(rows[0].disabled).toBe(false);
    expect(rows[1].disabled).toBe(true);
    expect(rows[1].textContent).toContain('Coming soon');
    expect(document.activeElement).toBe(rows[0]);
    (rows[0] as HTMLButtonElement).click();
    expect(q('.dojo-source-hint').textContent).toBe(
      'Use a dedicated app password; you can revoke it in Koofr anytime',
    );
    expect(q('.dojo-source-remember input').matches(':checked')).toBe(false);
  });

  it('closes on Esc and returns focus to the opener', () => {
    const { sheet, opener } = mount();
    sheet.open('A');
    press(q('.dojo-source-pick'), 'Escape');
    expect(sheet.el.hidden).toBe(true);
    expect(document.activeElement).toBe(opener);
  });
});

describe('connect', () => {
  it('shows the auth error and stays on the connect view', async () => {
    const { sheet } = mount();
    sheet.open('A');
    await connect('wrong');
    expect(q('.dojo-source-message').textContent).toBe('Wrong email or app password');
    expect(q('.dojo-source').dataset.view).toBe('connect');
  });

  it('shows the offline message with Retry when unreachable', async () => {
    const { sheet } = mount();
    sheet.open('A');
    await connect('down');
    expect(q('.dojo-source-message').textContent).toContain("Can't reach Koofr");
    expect(btn('Retry').hidden).toBe(false);
  });

  it('Back returns to the picker', async () => {
    const { sheet } = mount();
    sheet.open('A');
    (q('.dojo-source-pick') as HTMLButtonElement).click();
    btn('Back').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    expect(q('.dojo-source').dataset.view).toBe('picker');
  });
});

describe('browse', () => {
  it('shows folders first then audio only with sizes, titled with the deck', async () => {
    const { sheet } = mount();
    sheet.open('B');
    await connect();
    await flush();
    expect(q('.dojo-source-title').textContent).toBe('Koofr -> Deck B');
    expect(q('.dojo-source').dataset.view).toBe('browse');
    expect(names()).toEqual(['Music', 'Shared']);
  });

  it('opens folders with Enter, moves with arrows, picks a file, Esc returns to the picker', async () => {
    const onPick = vi.fn();
    const { sheet, opener } = mount(onPick);
    sheet.open('A');
    await connect();
    await flush();
    press(q('.dojo-source-folder'), 'Enter'); // Music
    await flush();
    expect(names()).toEqual(['Breaks', 'House', 'intro.mp3']);
    expect(q('.dojo-source-size').textContent).toBe('3.2 MB');
    const rows = [...document.querySelectorAll<HTMLElement>('.dojo-source-row')];
    expect(document.activeElement).toBe(rows[0]);
    press(rows[0], 'ArrowDown');
    expect(document.activeElement).toBe(rows[1]);
    press(rows[1], 'ArrowUp');
    expect(document.activeElement).toBe(rows[0]);
    press(rows[2], 'Enter');
    expect(onPick).toHaveBeenCalledWith({
      sourceId: 'koofr', name: 'intro.mp3', size: 3_400_000, mountId: 'Music', path: '/Music/intro.mp3', deckId: 'A',
    });
    expect(sheet.el.hidden).toBe(true);
    expect(document.activeElement).toBe(opener);

    sheet.open('A');
    (q('.dojo-source-pick') as HTMLButtonElement).click();
    await flush();
    // reopens at the last browsed folder (credentials kept for the session)
    expect(q('.dojo-source').dataset.view).toBe('browse');
    expect(q('.dojo-source-crumbs').textContent).toBe('/Music');
    press(q('.dojo-source-row'), 'Escape');
    expect(q('.dojo-source').dataset.view).toBe('picker');
  });

  it('offers "Use this folder" only when asked, and hands the open folder over as a crate', async () => {
    const onPickFolder = vi.fn();
    const { sheet } = mount(() => {}, onPickFolder);
    sheet.open('B');
    await connect();
    await flush();
    expect(btn('Use this folder').disabled).toBe(true); // the root lists mounts
    press(q('.dojo-source-folder'), 'Enter'); // Music
    await flush();
    press(q('.dojo-source-folder'), 'Enter'); // Breaks
    await flush();
    const use = btn('Use this folder');
    expect(use.disabled).toBe(false);
    use.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    expect(onPickFolder).toHaveBeenCalledWith({ sourceId: 'koofr', path: '/Music/Breaks', name: 'Breaks', deckId: 'B' });
    expect(sheet.el.hidden).toBe(true);
  });

  it('has no "Use this folder" without onPickFolder', async () => {
    const { sheet } = mount();
    sheet.open('A');
    await connect();
    await flush();
    expect(btn('Use this folder')).toBeUndefined();
  });

  it('Disconnect clears stored credentials and shows the connect view', async () => {
    const { sheet } = mount();
    sheet.open('A');
    (q('.dojo-source-pick') as HTMLButtonElement).click();
    const inputs = document.querySelectorAll<HTMLInputElement>('.dojo-source-input');
    inputs[0].value = 'dj@example.com';
    inputs[1].value = 'right';
    (q('.dojo-source-remember input') as HTMLInputElement).checked = true;
    btn('Connect').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    await flush();
    expect(localStorage.getItem('dojo.cloud.koofr.credentials')).toBeTruthy();
    btn('Disconnect').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    // First press only asks: nothing is forgotten yet.
    expect(q('.dojo-source').dataset.view).toBe('confirm');
    expect(q('.dojo-source-title').textContent).toBe('Disconnect Koofr?');
    expect(localStorage.getItem('dojo.cloud.koofr.credentials')).toBeTruthy();
    expect(document.activeElement).toBe(btn('Cancel'));
    btn('Disconnect').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    expect(localStorage.getItem('dojo.cloud.koofr.credentials')).toBeNull();
    expect(sessionStorage.getItem('dojo.cloud.koofr.credentials')).toBeNull();
    expect(store.loadCredentials('koofr')).toBeNull();
    expect(q('.dojo-source').dataset.view).toBe('connect');
  });

  it('Cancel or Escape on the disconnect confirmation keeps the connection', async () => {
    const { sheet } = mount();
    sheet.open('A');
    await connect();
    expect(q('.dojo-source').dataset.view).toBe('browse');
    const path = q('.dojo-source-crumbs').textContent;

    btn('Disconnect').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    btn('Cancel').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    await flush();
    expect(q('.dojo-source').dataset.view).toBe('browse');
    expect(q('.dojo-source-crumbs').textContent).toBe(path);
    expect(store.loadCredentials('koofr')).not.toBeNull();

    btn('Disconnect').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    press(btn('Cancel'), 'Escape');
    await flush();
    expect(q('.dojo-source').dataset.view).toBe('browse');
    expect(store.loadCredentials('koofr')).not.toBeNull();
    expect(sheet.el.hidden).toBe(false);
  });
});
