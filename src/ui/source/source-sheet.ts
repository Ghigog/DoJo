import { formatSize } from '../../cloud/listing';
import {
  SourceError,
  type Credentials,
  type Listing,
  type MusicSource,
  type SourceDescriptor,
} from '../../cloud/source';
import type { LastBrowsed } from '../../cloud/credentials';
import { createButton } from '../controls';
import { playBlip } from '../ui-sounds';
import './source-sheet.css';

/** A source opened by pasting a link (YouTube) instead of signing in. */
export interface LinkEntry {
  /** Builds the source; its `connect()` checks it can be reached. */
  open: () => MusicSource;
  /** The pasted text as a port path; `direct` loads its only file instead of browsing. Null when it isn't a link. */
  parse: (text: string) => { path: string; direct: boolean } | null;
  label: string;
  hint: string;
  invalid: string;
  /** "Use this folder" wording for a link's listing, e.g. "Use this playlist". */
  useLabel?: string;
  /**
   * A link to a folder (a playlist) becomes a crate straight away (`onPickFolder`), without
   * the 'Use this' step. Needs `onPickFolder`.
   */
  autoUse?: boolean;
  /** Folders already made crates from this source (shared by both decks), listed under the form. */
  saved?: () => { name: string; open: (deckId: 'A' | 'B') => void }[];
  /** Heading over `saved`, e.g. "Your playlists". */
  savedLabel?: string;
}

/** One provider in the picker. Without `create` or `link` (or with `comingSoon`) it is shown disabled. */
export interface SourceEntry {
  descriptor: SourceDescriptor;
  comingSoon?: boolean;
  create?: (credentials: Credentials) => MusicSource;
  link?: LinkEntry;
}

/** Same shape as the exports of src/cloud/credentials.ts, so `import * as store` fits. */
export interface SourceStore {
  saveCredentials(sourceId: string, creds: Credentials, remember: boolean): void;
  loadCredentials(sourceId: string): Credentials | null;
  clearCredentials(sourceId: string): void;
  saveLastBrowsed(sourceId: string, last: LastBrowsed): void;
  loadLastBrowsed(sourceId: string): LastBrowsed | null;
}

export interface SourcePick {
  sourceId: string;
  name: string;
  size: number;
  mountId: string;
  /** Port path of the file, as `MusicSource.download` expects it. */
  path: string;
  deckId: 'A' | 'B';
}

/** A whole folder chosen as a crate ("Use this folder"). */
export interface FolderPick {
  sourceId: string;
  /** Port path of the folder. */
  path: string;
  /** Folder name for the crate (the mount's name at a mount root). */
  name: string;
  deckId: 'A' | 'B';
}

export interface SourceSheetOptions {
  sources: SourceEntry[];
  store: SourceStore;
  onPick: (pick: SourcePick) => void;
  /** When set, browsing shows "Use this folder", which hands the open folder over as a crate. */
  onPickFolder?: (pick: FolderPick) => void;
}

export interface SourceSheet {
  el: HTMLElement;
  /** Opens the picker, or straight into one source when `sourceId` names a live one. */
  open(deckId: 'A' | 'B', sourceId?: string): void;
  close(): void;
}

let sheetCount = 0;

const mountOf = (path: string): string => path.split('/')[1] ?? '';
const parentOf = (path: string): string => {
  const parts = path.split('/').filter(Boolean);
  parts.pop();
  return `/${parts.join('/')}`;
};

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createSourceSheet({ sources, store, onPick, onPickFolder }: SourceSheetOptions): SourceSheet {
  const titleId = `dojo-source-title-${sheetCount++}`;

  const el = h('div', 'dojo-source');
  el.hidden = true;
  const card = h('section', 'panel dojo-source-card');
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-labelledby', titleId);
  const bar = h('header', 'panel-bar dojo-source-bar');
  const title = h('h2', 'dojo-source-title');
  title.id = titleId;
  const barActions = h('div', 'dojo-source-actions');
  bar.append(title, barActions);
  const body = h('div', 'dojo-source-body');
  card.append(bar, body);
  el.append(card);

  let opened = false;
  let deckId: 'A' | 'B' = 'A';
  let returnTo: HTMLElement | null = null;
  let entry: SourceEntry | null = null;
  let source: MusicSource | null = null;
  /** Bumped on every view change so stale async results are dropped. */
  let token = 0;
  /** While the disconnect confirmation shows: goes back to the folder it was opened from. */
  let returnFromConfirm: (() => void) | null = null;

  const deckName = () => `Deck ${deckId}`;

  function setView(name: string, heading: string, actions: HTMLElement[] = []): void {
    token++;
    el.dataset.view = name;
    title.textContent = heading;
    barActions.replaceChildren(...actions);
    body.replaceChildren();
  }

  function barButton(label: string, onPress: () => void) {
    const b = createButton({ label, tool: 'crossfader', onPress });
    b.el.classList.add('dojo-source-barbtn');
    return b;
  }

  function rows(): HTMLButtonElement[] {
    return [...body.querySelectorAll<HTMLButtonElement>('.dojo-source-row:not(:disabled)')];
  }
  function focusFirst(): void {
    (rows()[0] ?? body.querySelector<HTMLElement>('input, button'))?.focus();
  }

  function makeRow(label: string, className: string, onActivate?: () => void): HTMLButtonElement {
    const row = h('button', `dojo-source-row ${className}`);
    row.type = 'button';
    if (!onActivate) {
      row.disabled = true;
    } else {
      row.addEventListener('click', onActivate);
      row.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        onActivate();
      });
    }
    row.setAttribute('aria-label', label);
    return row;
  }

  // ---- Picker ----
  function showPicker(): void {
    entry = null;
    source = null;
    setView('picker', 'Choose a source', [barButton('Close', close).el]);
    const list = h('ul', 'dojo-source-list');
    for (const s of sources) {
      const live = !!(s.create || s.link) && !s.comingSoon;
      const row = makeRow(
        live ? s.descriptor.displayName : `${s.descriptor.displayName}, coming soon`,
        'dojo-source-pick',
        live ? () => chooseSource(s) : undefined,
      );
      const icon = h('span', 'dojo-source-icon', s.descriptor.displayName.charAt(0).toUpperCase());
      icon.dataset.icon = s.descriptor.icon;
      icon.setAttribute('aria-hidden', 'true');
      const name = h('span', 'dojo-source-name', s.descriptor.displayName);
      row.append(icon, name);
      if (!live) row.append(h('span', 'dojo-source-tag', 'Coming soon'));
      const li = h('li');
      li.append(row);
      list.append(li);
    }
    body.append(list);
    focusFirst();
  }

  async function chooseSource(s: SourceEntry): Promise<void> {
    playBlip('press');
    entry = s;
    if (s.link) return showLink(s.link);
    const saved = store.loadCredentials(s.descriptor.id);
    if (!saved) return showConnect();
    // Stored credentials: connect silently, fall back to the form on a wrong password.
    const mine = ++token;
    body.setAttribute('aria-busy', 'true');
    try {
      const next = s.create!(saved);
      await next.connect();
      if (mine !== token) return;
      source = next;
      void showBrowse();
    } catch (err) {
      if (mine !== token) return;
      showConnect(err instanceof SourceError && err.kind === 'unreachable' ? err.message : undefined);
    } finally {
      body.removeAttribute('aria-busy');
    }
  }

  // ---- Connect ----
  function showConnect(initialError?: string): void {
    const s = entry!;
    const name = s.descriptor.displayName;
    setView('connect', `Connect ${name}`, [barButton('Back', showPicker).el]);

    const form = h('form', 'dojo-source-form');
    form.noValidate = true;
    const field = (label: string, type: string, autocomplete: string) => {
      const wrap = h('label', 'dojo-source-field');
      wrap.append(h('span', 'label', label));
      const input = h('input', 'dojo-source-input');
      input.type = type;
      input.autocomplete = autocomplete as AutoFill;
      input.spellcheck = false;
      wrap.append(input);
      form.append(wrap);
      return input;
    };
    const email = field('Email', 'email', 'username');
    const password = field('App password', 'password', 'current-password');
    form.append(h('p', 'dojo-source-hint', `Use a dedicated app password; you can revoke it in ${name} anytime`));

    const rememberWrap = h('label', 'dojo-source-remember');
    const remember = h('input');
    remember.type = 'checkbox';
    remember.checked = false;
    rememberWrap.append(remember, h('span', undefined, 'Remember on this device'));
    form.append(rememberWrap);

    const message = h('p', 'dojo-source-message');
    message.setAttribute('role', 'alert');
    const retry = createButton({ label: 'Retry', tool: 'tempo', onPress: () => void submit() });
    retry.el.hidden = true;
    const showMessage = (text: string, canRetry: boolean) => {
      message.textContent = text;
      retry.el.hidden = !canRetry;
    };
    if (initialError) showMessage(initialError, true);

    let busy = false;
    const connectBtn = createButton({ label: 'Connect', tool: 'cue', onPress: () => void submit() });

    async function submit(): Promise<void> {
      if (busy) return;
      const creds = { email: email.value.trim(), password: password.value };
      if (!creds.email || !creds.password) {
        showMessage('Enter your email and app password', false);
        return;
      }
      busy = true;
      connectBtn.setDisabled(true);
      showMessage('Connecting…', false);
      const mine = token;
      try {
        const next = s.create!(creds);
        await next.connect();
        if (mine !== token) return;
        store.saveCredentials(s.descriptor.id, creds, remember.checked);
        source = next;
        void showBrowse();
      } catch (err) {
        if (mine !== token) return;
        if (err instanceof SourceError && err.kind === 'auth') showMessage(err.message, false);
        else showMessage(err instanceof SourceError ? err.message : `Can't reach ${name}`, true);
      } finally {
        busy = false;
        connectBtn.setDisabled(false);
      }
    }
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      void submit();
    });
    form.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target instanceof HTMLInputElement && e.target.type !== 'checkbox') {
        e.preventDefault();
        void submit();
      }
    });

    const actions = h('div', 'dojo-source-formactions');
    actions.append(connectBtn.el, retry.el);
    body.append(form, message, actions);
    email.focus();
  }

  // ---- Link (no sign-in: paste a link) ----
  /**
   * The paste-a-link form. Without a source yet it checks one in place: the field stays
   * usable meanwhile, and a link sent during the check opens once the check passes.
   */
  function showLink(link: LinkEntry): void {
    const s = entry!;
    setView('link', `${s.descriptor.displayName} -> ${deckName()}`, [barButton('Back', showPicker).el]);
    const view = token;
    const form = h('form', 'dojo-source-form');
    form.noValidate = true;
    const wrap = h('label', 'dojo-source-field');
    wrap.append(h('span', 'label', link.label));
    const input = h('input', 'dojo-source-input');
    input.type = 'url';
    input.autocomplete = 'off';
    input.spellcheck = false;
    wrap.append(input);
    form.append(wrap, h('p', 'dojo-source-hint', link.hint));
    const message = h('p', 'dojo-source-message');
    message.setAttribute('role', 'alert');
    const openBtn = createButton({ label: 'Open', tool: 'cue', onPress: () => submit() });
    const retry = createButton({ label: 'Retry', tool: 'tempo', onPress: () => void check() });
    retry.el.hidden = true;
    let checking = false;
    let pending = false;

    async function check(): Promise<void> {
      checking = true;
      retry.el.hidden = true;
      openBtn.setDisabled(false);
      message.textContent = 'Checking…';
      const next = link.open();
      try {
        await next.connect();
        if (view !== token) return;
        source = next;
        checking = false;
        message.textContent = '';
        if (pending) submit();
      } catch (err) {
        if (view !== token) return;
        checking = false;
        pending = false;
        message.textContent = err instanceof Error ? err.message : `Can't reach ${s.descriptor.displayName}`;
        openBtn.setDisabled(true);
        retry.el.hidden = false;
      }
    }

    function submit(): void {
      const target = link.parse(input.value);
      if (!target) {
        message.textContent = link.invalid;
        return;
      }
      if (checking || !source) {
        pending = true;
        message.textContent = 'Checking…';
        return;
      }
      void browseTo(target.path, true, false, target.direct);
    }
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      submit();
    });
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      submit();
    });
    const actions = h('div', 'dojo-source-formactions');
    actions.append(openBtn.el, retry.el);
    body.append(form, message, actions);
    const saved = link.saved?.() ?? [];
    if (saved.length) {
      body.append(h('h3', 'dojo-source-subhead', link.savedLabel ?? 'Saved'));
      const list = h('ul', 'dojo-source-list');
      for (const f of saved) {
        const row = makeRow(f.name, 'dojo-source-folder', () => {
          playBlip('press');
          const id = deckId;
          close();
          f.open(id);
        });
        row.append(h('span', 'dojo-source-glyph', '▸'), h('span', 'dojo-source-name', f.name));
        const li = h('li');
        li.append(row);
        list.append(li);
      }
      body.append(list);
    }
    input.focus();
    if (!source) void check();
  }

  // ---- Browse ----
  const mountNames = new Map<string, string>();

  async function showBrowse(startPath?: string): Promise<void> {
    const s = entry!;
    const id = s.descriptor.id;
    const last = store.loadLastBrowsed(id);
    const path = startPath ?? (last && last.path !== '/' ? last.path : '/');
    await browseTo(path, true);
  }

  /** `root` is the shallowest path Up may reach: '/' or the only mount. */
  let rootPath = '/';

  async function browseTo(path: string, first = false, fromFolder = false, direct = false): Promise<void> {
    const s = entry!;
    const src = source!;
    const name = s.descriptor.displayName;
    const link = s.link;
    if (first) rootPath = link ? path : '/';
    setView('browse', `${name} -> ${deckName()}`);
    const mine = token;

    const up = barButton('Up', () => void browseTo(parentOf(path), false, true));
    up.setDisabled(path === rootPath || path === '/');
    const disconnect = link
      ? barButton('New link', () => showLink(link))
      : barButton('Disconnect', () => showDisconnect(path));
    barActions.replaceChildren(...(link ? [] : [up.el]), disconnect.el);
    const segsForName = path.split('/').filter(Boolean);
    let folderName =
      segsForName.length > 1 ? segsForName[segsForName.length - 1] : (mountNames.get(segsForName[0] ?? '') ?? name);
    // A playlist link that becomes a crate by itself needs no Use button: it would only race the load.
    const autoUse = !!(link?.autoUse && onPickFolder && !direct && path !== '/');
    let useEl: HTMLElement | null = null;
    if (onPickFolder && !autoUse) {
      const use = createButton({
        label: link?.useLabel ?? 'Use this folder',
        tool: 'cue',
        onPress: () => {
          const pick: FolderPick = { sourceId: s.descriptor.id, path, name: folderName, deckId };
          close();
          onPickFolder(pick);
        },
      });
      use.el.classList.add('dojo-source-use');
      use.setDisabled(path === '/');
      use.el.hidden = direct;
      useEl = use.el;
    }

    const crumbs = h('nav', 'dojo-source-crumbs');
    crumbs.setAttribute('aria-label', 'Folder path');
    const segs = path.split('/').filter(Boolean);
    crumbs.textContent = link ? '' : '/' + segs.map((seg, i) => (i === 0 ? (mountNames.get(seg) ?? seg) : seg)).join('/');
    const status = h('p', 'dojo-source-status', autoUse ? 'Reading the playlist. It opens as a crate on its own.' : 'Loading…');
    body.append(crumbs, ...(useEl ? [useEl] : []), status);
    body.setAttribute('aria-busy', 'true');
    if (fromFolder) playBlip('press');

    let listing: Listing;
    try {
      listing = await src.list(path);
    } catch (err) {
      if (mine !== token) return;
      body.removeAttribute('aria-busy');
      if (first && path !== '/' && !link) return browseTo('/', true); // last folder is gone: start over
      status.textContent = err instanceof Error ? err.message : `Can't reach ${name}`;
      status.setAttribute('role', 'alert');
      const retry = createButton({
        label: 'Retry',
        tool: 'tempo',
        onPress: () => void browseTo(path, first, false, direct),
      });
      body.append(retry.el);
      return;
    }
    if (mine !== token) return;
    body.removeAttribute('aria-busy');

    if (path === '/') {
      for (const f of listing.folders) mountNames.set(mountOf(f.path), f.name);
      if (listing.folders.length === 1 && listing.files.length === 0) {
        rootPath = listing.folders[0].path; // a single mount opens directly
        return browseTo(rootPath, false);
      }
    }

    if (listing.title) {
      folderName = listing.title;
      crumbs.textContent = listing.title;
    }
    if (autoUse && onPickFolder) {
      const pick: FolderPick = { sourceId: s.descriptor.id, path, name: folderName, deckId };
      close();
      onPickFolder(pick);
      return;
    }
    if (direct && listing.files.length === 1) {
      const f = listing.files[0];
      close();
      onPick({ sourceId: s.descriptor.id, name: f.name, size: f.size, mountId: mountOf(f.path), path: f.path, deckId });
      return;
    }
    if (!link) store.saveLastBrowsed(s.descriptor.id, { mountId: mountOf(path), path });
    status.remove();
    const list = h('ul', 'dojo-source-list');
    for (const f of listing.folders) {
      const row = makeRow(`Folder ${f.name}`, 'dojo-source-folder', () => void browseTo(f.path, false, true));
      row.append(h('span', 'dojo-source-glyph', '▸'), h('span', 'dojo-source-name', f.name));
      const li = h('li');
      li.append(row);
      list.append(li);
    }
    for (const f of listing.files) {
      const detail = f.detail ?? formatSize(f.size);
      const shown = link ? f.name.replace(/\.[a-z0-9]{2,4}$/i, '') : f.name;
      const row = makeRow(detail ? `${shown}, ${detail}` : shown, 'dojo-source-file', () => {
        playBlip('press');
        const pick: SourcePick = {
          sourceId: s.descriptor.id,
          name: f.name,
          size: f.size,
          mountId: mountOf(f.path),
          path: f.path,
          deckId,
        };
        close();
        onPick(pick);
      });
      row.append(h('span', 'dojo-source-name', shown), h('span', 'dojo-source-size', detail));
      const li = h('li');
      li.append(row);
      list.append(li);
    }
    if (!listing.folders.length && !listing.files.length) {
      body.append(h('p', 'dojo-source-status', 'No folders or audio files here'));
    }
    body.append(list);
    focusFirst();
  }

  // ---- Disconnect confirmation ----
  /** Asks before forgetting the sign-in; Cancel, Back and Escape return to `returnPath`. */
  function showDisconnect(returnPath: string): void {
    const s = entry!;
    const name = s.descriptor.displayName;
    const back = () => void browseTo(returnPath, false, true);
    setView('confirm', `Disconnect ${name}?`, [barButton('Back', back).el]);
    returnFromConfirm = back;
    body.append(
      h(
        'p',
        'dojo-source-status',
        `DoJo will forget your ${name} sign-in on this device. To browse ${name} again you'll need to enter your email and app password.`,
      ),
      h('p', 'dojo-source-hint', 'Tracks already loaded on the decks keep playing.'),
    );
    const confirmBtn = createButton({
      label: 'Disconnect',
      tool: 'crossfader',
      onPress: () => {
        returnFromConfirm = null;
        store.clearCredentials(s.descriptor.id);
        store.saveLastBrowsed(s.descriptor.id, { mountId: '', path: '/' });
        source = null;
        showConnect();
      },
    });
    confirmBtn.el.setAttribute('aria-label', `Yes, disconnect ${name}`);
    const cancel = createButton({ label: 'Cancel', tool: 'tempo', onPress: back });
    const actions = h('div', 'dojo-source-formactions');
    actions.append(cancel.el, confirmBtn.el);
    body.append(actions);
    cancel.el.focus();
  }

  // ---- Keyboard & lifecycle ----
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (el.dataset.view === 'picker') close();
      else if (el.dataset.view === 'confirm' && returnFromConfirm) returnFromConfirm();
      else showPicker();
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const list = rows();
      if (!list.length) return;
      e.preventDefault();
      const i = list.indexOf(document.activeElement as HTMLButtonElement);
      const next = e.key === 'ArrowDown' ? Math.min(list.length - 1, i + 1) : Math.max(0, i < 0 ? 0 : i - 1);
      list[next].focus();
      return;
    }
    if (e.key === 'Tab') {
      const focusable = [...card.querySelectorAll<HTMLElement>('button:not(:disabled), input')].filter(
        (n) => !n.hidden,
      );
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });
  el.addEventListener('pointerdown', (e) => {
    if (e.target === el) close();
  });

  function open(id: 'A' | 'B', sourceId?: string): void {
    if (opened) return;
    opened = true;
    deckId = id;
    returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    el.hidden = false;
    playBlip('press');
    showPicker();
    const direct = sources.find((s) => s.descriptor.id === sourceId && !s.comingSoon && (s.create || s.link));
    if (direct) void chooseSource(direct);
  }

  function close(): void {
    if (!opened) return;
    opened = false;
    token++;
    el.hidden = true;
    const target = returnTo;
    returnTo = null;
    if (target?.isConnected) target.focus();
  }

  return { el, open, close };
}
