import type { Album, AlbumTrack } from '../../library/albums';
import { harmonicMatch } from '../../audio/key/key';
import { trackChip } from '../../library/bpm-chip';
import { NO_GENRE_KEY } from '../../library/genre';
import type { LibraryCrate } from '../../library/library';
import type { ArtistGenres } from '../../library/genre-lookup/artist-genres';
import {
  artistsWithoutGenre,
  buildTrackIndex,
  listGenres,
  queryTracks,
  sameArtist,
  sameCrate,
  type IndexedTrack,
  type TrackSort,
} from '../../library/track-index';
import { createButton } from '../controls';
import { playBlip } from '../ui-sounds';
import './genre-browser.css';

/** The slice of a library crate the genre browser needs. */
export type GenreSource = Pick<LibraryCrate, 'id' | 'name' | 'state' | 'subscribe' | 'setGenre'>;

export type DeckSide = 'A' | 'B';

export interface GenrePick {
  sourceId: string;
  album: Album;
  track: AlbumTrack;
}

export interface GenreBrowserOptions {
  /** Every crate, local and cloud; read on open and whenever one changes. */
  getSources: () => GenreSource[];
  /** The BPM of the deck that is *not* being loaded (tempo included), or null. */
  getPeerBpm: (side: DeckSide) => number | null;
  /** The other deck's key (Camelot code), for the key chips and 'Key fits'. */
  getPeerKey?: (side: DeckSide) => string | null;
  onLoad: (side: DeckSide, pick: GenrePick) => void;
  /** Online genres by artist for untagged tracks; offers 'Find genres online' when set. */
  artistGenres?: ArtistGenres;
  /** Remembers the last genre and sort between visits. */
  storage?: Pick<Storage, 'getItem' | 'setItem'>;
}

export interface GenreBrowser {
  el: HTMLElement;
  /** Opens the browser to load into deck `side`. */
  open(side: DeckSide): void;
  close(): void;
  isOpen(): boolean;
  /** Re-reads the sources (call when crates are added or removed). */
  refresh(): void;
}

/** Rows drawn at once; a search narrows the rest. */
export const ROW_LIMIT = 200;
export const PREFS_KEY = 'dojo.genres';
export const EMPTY_TEXT = 'No crates yet. Add a folder or a Koofr folder from the crate first.';

const SORTS: { sort: TrackSort; label: string }[] = [
  { sort: 'bpm', label: 'BPM' },
  { sort: 'nearest', label: 'Nearest' },
  { sort: 'artist', label: 'A–Z' },
];

let browserCount = 0;

const nextFrame = (cb: () => void) =>
  typeof requestAnimationFrame === 'function' ? requestAnimationFrame(cb) : setTimeout(cb, 16);

function h<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function safeStorage(): Pick<Storage, 'getItem' | 'setItem'> | undefined {
  try {
    return localStorage;
  } catch {
    return undefined;
  }
}

/**
 * Browse every crate by genre: genre chips (one tap to switch), instant search,
 * a flat track list sorted by BPM, and the DJ's own genre for a track or for
 * everything by its artist. Folder layouts don't matter here.
 */
export function createGenreBrowser(options: GenreBrowserOptions): GenreBrowser {
  const { getSources, getPeerBpm, getPeerKey = () => null, onLoad, artistGenres, storage = safeStorage() } = options;
  const uid = `dojo-genres-${browserCount++}`;

  let side: DeckSide = 'A';
  let opened = false;
  let returnTo: HTMLElement | null = null;
  let index: IndexedTrack[] = [];
  let genre: string | null = null;
  let sort: TrackSort = 'bpm';
  let inReachOnly = false;
  let keyFitsOnly = false;
  let editing: string | null = null;
  let unsubscribes: (() => void)[] = [];
  let pending = false;
  let lookupAbort: AbortController | null = null;
  let lookupNote = '';

  try {
    const saved = JSON.parse(storage?.getItem(PREFS_KEY) ?? '{}') as { genre?: unknown; sort?: unknown };
    if (typeof saved.genre === 'string') genre = saved.genre;
    if (SORTS.some((s) => s.sort === saved.sort)) sort = saved.sort as TrackSort;
  } catch {
    /* nothing remembered */
  }
  const savePrefs = () => {
    try {
      storage?.setItem(PREFS_KEY, JSON.stringify({ genre, sort }));
    } catch {
      /* storage blocked: fine for this session */
    }
  };

  // ---- Frame ----
  const el = h('div', 'dojo-genres');
  el.hidden = true;
  const card = h('section', 'panel dojo-genres-card');
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-labelledby', `${uid}-title`);

  const bar = h('header', 'panel-bar dojo-genres-bar');
  const title = h('h2', 'dojo-genres-title', 'Genres');
  title.id = `${uid}-title`;
  const deckTag = h('span', 'dojo-genres-deck');
  const closeButton = createButton({ label: 'Close', tool: 'crossfader', onPress: () => close() });
  bar.append(title, deckTag, closeButton.el);

  const tools = h('div', 'dojo-genres-tools');
  const search = h('input', 'dojo-genres-search');
  search.type = 'search';
  search.placeholder = 'Search title, artist, album';
  search.setAttribute('aria-label', 'Search tracks');
  search.autocomplete = 'off';
  search.addEventListener('input', () => renderList());

  const sortGroup = h('div', 'dojo-genres-sort');
  sortGroup.setAttribute('role', 'group');
  sortGroup.setAttribute('aria-label', 'Sort');
  const sortButtons = SORTS.map(({ sort: s, label }) => {
    const b = h('button', 'dojo-genres-toggle', label);
    b.type = 'button';
    b.dataset.sort = s;
    b.addEventListener('click', () => {
      sort = s;
      savePrefs();
      playBlip('press');
      renderTools();
      renderList();
    });
    sortGroup.append(b);
    return b;
  });
  const reachButton = h('button', 'dojo-genres-toggle dojo-genres-reach', 'In reach');
  reachButton.type = 'button';
  reachButton.title = 'Only tracks the tempo slider can bring to the other deck';
  reachButton.addEventListener('click', () => {
    inReachOnly = !inReachOnly;
    playBlip('press');
    renderTools();
    renderList();
  });
  const keyButton = h('button', 'dojo-genres-toggle dojo-genres-keyfit', 'Key fits');
  keyButton.type = 'button';
  keyButton.title = "Only tracks in a key that mixes with the other deck's (same, one step, or relative)";
  keyButton.addEventListener('click', () => {
    keyFitsOnly = !keyFitsOnly;
    playBlip('press');
    renderTools();
    renderList();
  });
  tools.append(search, sortGroup, reachButton, keyButton);

  const chips = h('div', 'dojo-genres-chips');
  chips.setAttribute('role', 'toolbar');
  chips.setAttribute('aria-label', 'Genres');

  const lookupBar = h('div', 'dojo-genres-lookup');
  lookupBar.hidden = true;
  const lookupText = h('p', 'dojo-genres-lookup-text');
  lookupText.setAttribute('role', 'status');
  const lookupButton = h('button', 'dojo-genres-action dojo-genres-lookup-go');
  lookupButton.type = 'button';
  lookupButton.addEventListener('click', () => {
    if (lookupAbort) lookupAbort.abort();
    else void findOnline();
  });
  lookupBar.append(lookupText, lookupButton);

  const status = h('p', 'dojo-genres-status');
  status.setAttribute('role', 'status');

  const list = h('ul', 'dojo-genres-list');
  list.id = `${uid}-list`;
  const more = h('p', 'dojo-genres-more');

  const datalist = h('datalist');
  datalist.id = `${uid}-names`;

  card.append(bar, tools, chips, lookupBar, status, list, more, datalist);
  el.append(card);

  // ---- Data ----
  function rebuild(): void {
    index = buildTrackIndex(getSources(), artistGenres ? { artistGenres: (a) => artistGenres.genresFor(a) } : {});
  }

  /** Artists with untagged tracks that haven't been looked up yet. */
  const lookupTodo = () => (artistGenres ? artistsWithoutGenre(index).filter((a) => !artistGenres.known(a)) : []);

  async function findOnline(): Promise<void> {
    if (!artistGenres || lookupAbort) return;
    const todo = lookupTodo();
    if (!todo.length) return;
    lookupAbort = new AbortController();
    lookupNote = `Looking up ${todo.length} artist${todo.length === 1 ? '' : 's'} on MusicBrainz…`;
    renderLookup();
    const result = await artistGenres.run(todo, {
      signal: lookupAbort.signal,
      onProgress: (p) => {
        lookupNote = `Looking up artists on MusicBrainz: ${p.done} of ${p.total}, ${p.found} with a genre…`;
        rebuild();
        if (opened) render();
      },
    });
    const stopped = lookupAbort.signal.aborted;
    lookupAbort = null;
    lookupNote =
      result.done < result.total && !stopped
        ? `Couldn't reach MusicBrainz after ${result.done} of ${result.total}. Try again later.`
        : `Found genres for ${result.found} of ${result.done} artist${result.done === 1 ? '' : 's'}.`;
    rebuild();
    if (opened) render();
  }

  function subscribeAll(): void {
    unsubscribes.forEach((u) => u());
    unsubscribes = getSources().map((s) =>
      s.subscribe(() => {
        // Crates batch their own updates; one redraw per frame is plenty.
        if (pending) return;
        pending = true;
        nextFrame(() => {
          pending = false;
          if (!opened) return;
          rebuild();
          render();
        });
      }),
    );
  }

  // ---- Rendering ----
  function renderLookup(): void {
    const todo = lookupTodo().length;
    lookupBar.hidden = !artistGenres || (!todo && !lookupAbort && !lookupNote);
    if (lookupAbort) {
      lookupText.textContent = lookupNote;
      lookupButton.textContent = 'Stop';
      lookupButton.hidden = false;
    } else {
      const ask = todo
        ? `${todo} artist${todo === 1 ? ' has' : 's have'} tracks with no genre. Only artist names are sent to MusicBrainz.`
        : '';
      lookupText.textContent = [lookupNote, ask].filter(Boolean).join(' ');
      lookupButton.textContent = 'Find genres online';
      lookupButton.hidden = !todo;
    }
  }

  function render(): void {
    renderLookup();
    renderChips();
    renderTools();
    renderList();
  }

  function renderTools(): void {
    const peer = getPeerBpm(side);
    for (const b of sortButtons) {
      const on = b.dataset.sort === sort;
      b.setAttribute('aria-pressed', String(on));
      // Nearest needs the other deck's BPM.
      b.disabled = b.dataset.sort === 'nearest' && !peer;
    }
    reachButton.hidden = !peer;
    reachButton.setAttribute('aria-pressed', String(inReachOnly && !!peer));
    const peerKey = getPeerKey(side);
    keyButton.hidden = !peerKey;
    keyButton.textContent = peerKey ? `Key fits ${peerKey}` : 'Key fits';
    keyButton.setAttribute('aria-pressed', String(keyFitsOnly && !!peerKey));
  }

  function renderChips(): void {
    const genres = listGenres(index);
    // A remembered genre that these crates don't have (yet) shows as All, but stays remembered.
    const chip = (key: string | null, name: string, count: number) => {
      const b = h('button', 'dojo-genres-chip');
      b.type = 'button';
      b.dataset.key = key ?? '*';
      if (key === NO_GENRE_KEY) b.dataset.none = 'true';
      const label = h('span', 'dojo-genres-chip-name', name);
      const n = h('span', 'dojo-genres-chip-count', String(count));
      b.append(label, n);
      b.setAttribute('aria-pressed', String(effectiveGenre(genres.map((g) => g.key)) === key));
      b.addEventListener('click', () => {
        genre = key;
        editing = null;
        savePrefs();
        playBlip('press');
        renderChips();
        renderList();
        list.scrollTop = 0;
      });
      return b;
    };
    chips.hidden = !index.length;
    chips.replaceChildren(chip(null, 'All', index.length), ...genres.map((g) => chip(g.key, g.name, g.count)));
    datalist.replaceChildren(
      ...genres
        .filter((g) => g.key !== NO_GENRE_KEY)
        .map((g) => {
          const o = h('option');
          o.value = g.name;
          return o;
        }),
    );
  }

  /** The chosen genre when the index has it, otherwise all. */
  function effectiveGenre(keys = listGenres(index).map((g) => g.key)): string | null {
    return genre !== null && keys.includes(genre) ? genre : null;
  }

  function renderList(): void {
    const sources = getSources();
    const peer = getPeerBpm(side);
    const rows = queryTracks(index, {
      genre: effectiveGenre(),
      text: search.value,
      sort: sort === 'nearest' && !peer ? 'bpm' : sort,
      peerBpm: peer,
      inReachOnly: inReachOnly && !!peer,
      peerKey: getPeerKey(side),
      keyFitsOnly: keyFitsOnly && !!getPeerKey(side),
    });
    const unread = index.filter((t) => !t.tagsRead).length;
    if (!sources.length) status.textContent = EMPTY_TEXT;
    else if (!index.length) status.textContent = 'Reading your crates…';
    else if (!rows.length) status.textContent = 'No tracks match. Try another genre or search.';
    else {
      const parts = [`${rows.length} track${rows.length === 1 ? '' : 's'}`];
      if (unread) parts.push(`still reading tags for ${unread}`);
      status.textContent = parts.join(' · ');
    }
    list.replaceChildren(...rows.slice(0, ROW_LIMIT).map((t) => row(t, peer)));
    more.textContent = rows.length > ROW_LIMIT ? `Showing ${ROW_LIMIT} of ${rows.length}. Search to narrow it down.` : '';
    more.hidden = rows.length <= ROW_LIMIT;
  }

  function row(t: IndexedTrack, peer: number | null): HTMLLIElement {
    const li = h('li', 'dojo-genres-item');
    li.dataset.id = t.id;
    const load = h('button', 'dojo-genres-row');
    load.type = 'button';
    const text = h('span', 'dojo-genres-text');
    text.append(h('span', 'dojo-genres-name', t.title), h('span', 'dojo-genres-by', [t.artist, t.album].filter(Boolean).join(' · ')));
    const c = trackChip(t.bpm, peer);
    const chipEl = h('span', 'dojo-genres-bpm', c.text);
    chipEl.dataset.kind = c.kind;
    load.append(text);
    if (t.musicKey) {
      const match = harmonicMatch(t.musicKey, getPeerKey(side));
      const keyEl = h('span', 'dojo-genres-key', t.musicKey);
      if (match) keyEl.dataset.match = match;
      keyEl.title = match === 'same' ? 'Same key as the other deck' : match === 'near' ? "Mixes with the other deck's key" : `Key ${t.musicKey}`;
      load.append(keyEl);
    }
    load.append(chipEl);
    load.setAttribute(
      'aria-label',
      `Load ${t.title}${t.artist ? ` by ${t.artist}` : ''} into deck ${side}, ${c.label}${t.musicKey ? `, key ${t.musicKey}` : ''}`,
    );
    load.addEventListener('click', () => {
      playBlip('press');
      onLoad(side, { sourceId: t.sourceId, album: t.albumRef, track: t.trackRef });
      close();
    });

    const tag = h('button', 'dojo-genres-tag', t.genres.length ? t.genres.join(' · ') : 'Set genre');
    tag.type = 'button';
    tag.dataset.from = t.genreFrom;
    if (t.genreFrom === 'online') tag.title = `Found on MusicBrainz for ${t.artist}. Tap to change it`;
    tag.setAttribute('aria-expanded', String(editing === t.id));
    tag.setAttribute('aria-label', t.genres.length ? `Genre ${t.genres.join(', ')}. Change it` : `Set a genre for ${t.title}`);
    tag.addEventListener('click', () => {
      editing = editing === t.id ? null : t.id;
      renderList();
      list.querySelector<HTMLInputElement>(`.dojo-genres-edit input`)?.focus();
    });

    li.append(load, tag);
    if (editing === t.id) li.append(editor(t));
    return li;
  }

  function editor(t: IndexedTrack): HTMLFormElement {
    const form = h('form', 'dojo-genres-edit');
    const input = h('input', 'dojo-genres-input');
    input.setAttribute('list', datalist.id);
    input.setAttribute('aria-label', `Genre for ${t.title}`);
    input.placeholder = 'Genre';
    input.value = t.genres.join('; ');
    const peers = sameArtist(index, t);
    const save = async (targets: IndexedTrack[], value: string | null) => {
      const bySource = new Map<string, string[]>();
      for (const x of targets) bySource.set(x.sourceId, [...(bySource.get(x.sourceId) ?? []), x.key]);
      const sources = getSources();
      await Promise.all([...bySource].map(([id, keys]) => sources.find((s) => s.id === id)?.setGenre(keys, value)));
      editing = null;
      rebuild();
      render();
    };
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      void save([t], input.value.trim() || null);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        editing = null;
        renderList();
      }
    });
    const one = h('button', 'dojo-genres-action', 'Set');
    one.type = 'submit';
    form.append(input, one);
    if (t.artist && peers.length > 1) {
      const all = h('button', 'dojo-genres-action', `All ${peers.length} by ${t.artist}`);
      all.type = 'button';
      all.addEventListener('click', () => void save(peers, input.value.trim() || null));
      form.append(all);
    }
    const crate = sameCrate(index, t);
    if (crate.length > 1 && crate.length !== peers.length) {
      const all = h('button', 'dojo-genres-action', `All ${crate.length} in ${t.sourceName}`);
      all.type = 'button';
      all.title = 'A playlist or folder that is all one genre';
      all.addEventListener('click', () => void save(crate, input.value.trim() || null));
      form.append(all);
    }
    if (t.genreFrom === 'mine') {
      const clear = h('button', 'dojo-genres-action dojo-genres-clear', 'Use tags');
      clear.type = 'button';
      clear.title = "Forget your genre and use the file's own";
      clear.addEventListener('click', () => void save([t], null));
      form.append(clear);
    }
    return form;
  }

  // ---- Open / close ----
  el.addEventListener('pointerdown', (e) => {
    if (e.target === el) close();
  });
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'Tab') {
      // Keep focus inside the dialog.
      const focusable = [...card.querySelectorAll<HTMLElement>('button:not(:disabled):not([hidden]), input')].filter(
        (n) => !n.closest('[hidden]'),
      );
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    }
  });

  function open(to: DeckSide): void {
    side = to;
    deckTag.textContent = `→ Deck ${side}`;
    el.dataset.side = side;
    if (!opened) {
      opened = true;
      returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      el.hidden = false;
    }
    editing = null;
    if (!getPeerBpm(side)) inReachOnly = false;
    if (!getPeerKey(side)) keyFitsOnly = false;
    subscribeAll();
    rebuild();
    render();
    search.focus();
    search.select();
  }

  function close(): void {
    if (!opened) return;
    opened = false;
    el.hidden = true;
    unsubscribes.forEach((u) => u());
    unsubscribes = [];
    lookupAbort?.abort();
    lookupNote = '';
    const target = returnTo;
    returnTo = null;
    if (target?.isConnected) target.focus();
  }

  return {
    el,
    open,
    close,
    isOpen: () => opened,
    refresh() {
      if (!opened) return;
      subscribeAll();
      rebuild();
      render();
    },
  };
}
