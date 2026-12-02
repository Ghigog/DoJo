import type { Album, AlbumTrack } from '../../library/albums';
import { groupArtists, type ArtistGroup } from '../../library/artists';
import { albumChip, trackChip, type Chip } from '../../library/bpm-chip';
import type { CrateState, LibraryCrate } from '../../library/library';
import { createButton } from '../controls';
import { playBlip } from '../ui-sounds';
import {
  BACK_TAG_H,
  BACK_TAG_W,
  CARD_WINDOW,
  CRATE_TOP,
  NESTED_SCALE,
  NEST_MOVE_MS,
  NEST_TOTAL_MS,
  NEST_DROP_SCALE,
  SLEEVE_TOP,
  STAGE_H,
  STAGE_W,
  TAPE_WINDOW,
  cardTransform,
  clamp,
  crateLeft,
  dirFor,
  backTagBox,
  formatLength,
  nearestTape,
  nestDropTransform,
  nestStagger,
  pivotX,
  scrubBox,
  stageScale,
  tapeBox,
  tapePlace,
  thumbForFraction,
  windowStart,
  type Side,
} from './layout';
import './crate.css';

/** The slice of a library crate the crate UI needs. */
export type CrateSource = Pick<LibraryCrate, 'id' | 'name' | 'state' | 'subscribe' | 'focus'>;

export interface CratePick {
  source: CrateSource;
  album: Album;
  track: AlbumTrack;
}

export interface CrateAction {
  label: string;
  onPress: () => void;
}

export interface CrateOptions {
  side: Side;
  sources: CrateSource[];
  /** The other deck's current BPM (tempo included), or null. */
  getPeerBpm: () => number | null;
  onLoad: (pick: CratePick) => void;
  /** Buttons under the crate, e.g. "Add"; also offered when the crate is empty. */
  actions?: CrateAction[];
  /** Shows a 'Crates' card with a two-press Remove per crate; called with the source to remove. */
  onRemove?: (source: CrateSource) => void;
  /** Called after the crate closes (Esc, click outside, `close()`). */
  onClose?: () => void;
  /** Close the crate once a tape is loaded (the toast stays up). Default false: the album goes back into the crate. */
  closeOnLoad?: boolean;
}

export interface Crate {
  /** Root holding the stage (`.dojo-crate`) and the toast; append it once. */
  el: HTMLElement;
  /** Opens the crate. Presses on `opener` (the Browse button) don't count as outside clicks, so it can toggle. */
  open(opener?: HTMLElement): void;
  close(): void;
  toggle(opener?: HTMLElement): void;
  isOpen(): boolean;
  setSources(sources: CrateSource[]): void;
  /** Re-reads the peer BPM and the sources (call when the other deck's BPM or tempo changes). */
  refresh(): void;
  /** Shows a short note in the toast spot on paper (not the green "loaded" toast). */
  say(text: string): void;
  destroy(): void;
}

interface Entry {
  source: CrateSource;
  album: Album;
}

export const EMPTY_TITLE = 'No crate yet';
export const EMPTY_TEXT = 'Add a folder of tracks to flick through.';
export const READING_CRATE_TEXT = 'Reading your crate…';
export const loadedToast = (title: string, side: Side) => `${title} → deck ${side}`;

const PULL_TAPES_DELAY = 140;
const PUT_BACK_DELAY = 260;
const TOAST_MS = 1800;
const DISARM_MS = 3000;
const ACTIONS_TOP = 620;
const SVG = 'http://www.w3.org/2000/svg';
const TAPE_COLOURS = ['--color-tool-volume', '--color-tool-eq', '--color-tool-cue', '--color-card', '--color-tool-tempo', '--color-tool-crossfader'];

let crateCount = 0;

function h<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const cssVar = (token: string) => `var(${token})`;

function setChip(el: HTMLElement, chip: Chip): void {
  el.textContent = chip.text;
  el.dataset.kind = chip.kind;
}

function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function createCrate(options: CrateOptions): Crate {
  const { side, getPeerBpm, onLoad, onClose, onRemove, actions = [], closeOnLoad = false } = options;
  const uid = `dojo-crate-${crateCount++}`;
  const dir = dirFor(side);
  let sources: CrateSource[] = [];
  let unsubscribes: (() => void)[] = [];
  /** Every album of every source, and the same rolled up by artist. */
  let all: Entry[] = [];
  let groups: ArtistGroup<Entry>[] = [];
  /** The albums on show: those of the open artist (or of the only artist). */
  let entries: Entry[] = [];
  let single = false;
  /** An artist was opened from the artist stack (the album crate is nested, with a back tag). */
  let nested = false;
  let albumArtistId: string | null = null;
  let artistThumb = 0;
  let artistThumbId: string | null = null;
  let albumsBuilt = '';
  let artistsBuilt = '';
  let thumb = 0;
  let pulled: number | null = null;
  let pulledId: string | null = null;
  let nestTimer: ReturnType<typeof setTimeout> | undefined;
  let out = false;
  let raised = 0;
  let opened = false;
  let returnTo: HTMLElement | null = null;
  let openerEl: HTMLElement | null = null;
  let pullTimer: ReturnType<typeof setTimeout> | undefined;
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  let disarmTimer: ReturnType<typeof setTimeout> | undefined;
  let armedId: string | null = null;
  const coverUrls = new Map<string, string>();

  // ---- Stage ----
  const root = h('div', 'dojo-crate-root');
  const el = h('div', 'dojo-crate');
  el.dataset.side = side;
  el.hidden = true;
  el.style.setProperty('--crate-stage-w', `${STAGE_W}px`);
  el.style.setProperty('--crate-stage-h', `${STAGE_H}px`);

  const stack = h('div', 'dojo-crate-stack dojo-crate-albums');
  stack.id = `${uid}-stack`;
  stack.tabIndex = 0;
  stack.setAttribute('role', 'listbox');
  stack.style.left = `${crateLeft(side)}px`;
  stack.style.top = `${CRATE_TOP}px`;

  const artistStack = h('div', 'dojo-crate-stack dojo-crate-artists');
  artistStack.id = `${uid}-artists`;
  artistStack.tabIndex = 0;
  artistStack.setAttribute('role', 'listbox');
  artistStack.style.left = `${crateLeft(side)}px`;
  artistStack.style.top = `${CRATE_TOP}px`;

  const backTag = h('button', 'dojo-crate-back');
  backTag.type = 'button';
  backTag.hidden = true;
  const bt = backTagBox(side);
  Object.assign(backTag.style, { left: `${bt.l}px`, top: `${bt.t}px`, width: `${BACK_TAG_W}px`, height: `${BACK_TAG_H}px` });
  backTag.addEventListener('click', (ev) => {
    ev.stopPropagation();
    backToArtists();
  });

  const scrub = h('div', 'dojo-crate-scrub');
  scrub.setAttribute('aria-hidden', 'true');
  const sb = scrubBox(side);
  Object.assign(scrub.style, { left: `${sb.l}px`, top: `${sb.t}px`, width: `${sb.w}px`, height: `${sb.h}px` });

  const note = h('div', 'dojo-crate-note');
  note.style.left = `${crateLeft(side)}px`;
  note.style.top = `${CRATE_TOP}px`;
  const noteTitle = h('h2', 'dojo-crate-note-title');
  const noteText = h('p', 'dojo-crate-note-text');
  note.append(noteTitle, noteText);

  const actionRow = h('div', 'dojo-crate-actions');
  actionRow.style.left = `${crateLeft(side) - 40}px`;
  for (const a of actions) {
    const b = createButton({ label: a.label, tool: 'cue', onPress: a.onPress });
    b.el.classList.add('is-ghost', 'dojo-crate-action');
    actionRow.append(b.el);
  }
  actionRow.hidden = actions.length === 0 && !onRemove;

  // The 'Crates' card: one row per crate, each with a two-press Remove.
  const crateList = h('div', 'dojo-crate-list');
  crateList.id = `${uid}-list`;
  crateList.hidden = true;
  crateList.setAttribute('role', 'group');
  crateList.setAttribute('aria-label', 'Your crates');
  crateList.style.left = `${crateLeft(side) - 40}px`;
  crateList.style.bottom = `${STAGE_H - ACTIONS_TOP + 8}px`;
  const listTitle = h('h2', 'dojo-crate-list-title', 'Your crates');
  const listRows = h('ul', 'dojo-crate-list-rows');
  crateList.append(listTitle, listRows);

  let cratesButton: HTMLButtonElement | null = null;
  if (onRemove) {
    const b = createButton({ label: 'Crates', tool: 'cue', onPress: () => toggleList() });
    b.el.classList.add('is-ghost', 'dojo-crate-action');
    b.el.setAttribute('aria-haspopup', 'true');
    b.el.setAttribute('aria-expanded', 'false');
    b.el.setAttribute('aria-controls', crateList.id);
    b.el.hidden = true;
    cratesButton = b.el;
    actionRow.append(b.el);
  }

  const tapes = h('div', 'dojo-crate-tapes');
  const tapeHit = h('div', 'dojo-crate-tapebox');
  tapeHit.setAttribute('aria-hidden', 'true');
  const tb = tapeBox(side);
  Object.assign(tapeHit.style, { left: `${tb.l}px`, top: `${tb.t}px`, width: `${tb.w}px`, height: `${tb.h}px` });

  const sleeve = h('div', 'dojo-crate-sleeve');
  sleeve.style.left = `${pivotX(side) - 110}px`;
  sleeve.style.top = `${SLEEVE_TOP}px`;
  sleeve.setAttribute('aria-hidden', 'true');
  const sleeveFace = h('div', 'dojo-crate-face dojo-crate-sleeve-face');
  const sticker = h('div', 'dojo-crate-sticker');
  const stickerCount = h('span', 'dojo-crate-sticker-count');
  const stickerText = h('span', 'dojo-crate-sticker-text');
  sticker.append(stickerCount, stickerText);
  sleeve.append(sleeveFace, sticker);

  const toast = h('div', 'dojo-crate-toast');
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');

  el.style.setProperty('--nest-scale', String(NESTED_SCALE));
  el.style.setProperty('--nest-drop', nestDropTransform());
  el.style.setProperty('--nest-drop-scale', String(NEST_DROP_SCALE));
  el.append(artistStack, stack, backTag, scrub, note, crateList, actionRow, tapes, tapeHit, sleeve);
  root.append(el, toast);

  // ---- Faces ----
  function coverUrl(album: Album): string | null {
    if (!album.cover) return null;
    let url = coverUrls.get(album.id);
    if (!url && typeof URL.createObjectURL === 'function') {
      url = URL.createObjectURL(new Blob([album.cover.data as Uint8Array<ArrayBuffer>], { type: album.cover.mime }));
      coverUrls.set(album.id, url);
    }
    return url ?? null;
  }

  function coverArt(album: Album): Element {
    const url = coverUrl(album);
    if (url) {
      const img = h('img', 'dojo-crate-art');
      img.src = url;
      img.alt = '';
      return img;
    }
    const g = album.generated;
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('class', 'dojo-crate-art');
    svg.setAttribute('viewBox', '0 0 220 300');
    svg.setAttribute('aria-hidden', 'true');
    const shape = (tag: string, attrs: Record<string, number>, fill: string, stroke = false) => {
      const s = document.createElementNS(SVG, tag);
      for (const [k, v] of Object.entries(attrs)) s.setAttribute(k, String(v));
      s.setAttribute('style', `fill: ${cssVar(fill)}${stroke ? '; stroke: var(--color-ink); stroke-width: 3' : ''}`);
      svg.append(s);
    };
    shape('circle', { cx: g.cx, cy: g.cy, r: g.r }, g.c1, true);
    shape('rect', { x: g.bx, y: 0, width: g.bw, height: 300 }, g.c2);
    shape('rect', { x: g.bx + g.bw + 9, y: 0, width: 9, height: 300 }, g.c2);
    return svg;
  }

  function fillFace(face: HTMLElement, album: Album, big: boolean): HTMLElement {
    face.replaceChildren();
    face.style.setProperty('--cover-bg', cssVar(album.generated.bg));
    face.style.setProperty('--cover-edge', cssVar(album.generated.edge));
    face.dataset.kind = album.kind;
    const edge = h('div', 'dojo-crate-edge');
    const label = h('div', 'dojo-crate-label');
    const artist = h('span', 'dojo-crate-artist', album.artist);
    const title = h(big ? 'h2' : 'span', 'dojo-crate-album', album.title);
    let chip: HTMLElement | null = null;
    if (big) {
      label.append(artist, title);
    } else {
      chip = h('span', 'dojo-crate-chip mono');
      const row = h('span', 'dojo-crate-label-row');
      row.append(artist, chip);
      label.append(row, title);
    }
    face.append(coverArt(album), edge, label);
    return chip ?? face;
  }

  // ---- Cards ----
  interface CardEl {
    el: HTMLElement;
    chip: HTMLElement;
    index: number;
  }
  interface Level {
    stack: HTMLElement;
    cards: CardEl[];
    start: number;
  }
  const albumLevel: Level = { stack, cards: [], start: -1 };
  const artistLevel: Level = { stack: artistStack, cards: [], start: -1 };

  const entryId = (e: Entry) => `${e.source.id}\u0000${e.album.id}`;
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

  function cardLabel(e: Entry, chip: Chip): string {
    return `${e.album.artist}, ${e.album.title}, ${e.album.tracks.length} tracks, ${chip.label}`;
  }
  function artistLabel(g: ArtistGroup<Entry>, chip: Chip): string {
    return `${g.artist}, ${plural(g.albumCount, 'album')}, ${chip.label}`;
  }

  /** Draws the window of cards around `at`, back to front so the front card is last in paint order too. */
  function buildLevel(lvl: Level, count: number, at: number, idPrefix: string, make: (i: number, card: HTMLElement) => HTMLElement, onPick: (i: number) => void): void {
    const start = windowStart(count, at);
    lvl.start = start;
    const end = Math.min(count, start + CARD_WINDOW);
    lvl.cards = [];
    const nodes: HTMLElement[] = [];
    for (let i = end - 1; i >= start; i--) {
      const card = h('div', 'dojo-crate-card dojo-crate-face');
      card.id = `${uid}-${idPrefix}-${i}`;
      card.setAttribute('role', 'option');
      const chip = make(i, card);
      const index = i;
      card.addEventListener('click', (ev) => {
        ev.stopPropagation();
        onPick(index);
      });
      lvl.cards.push({ el: card, chip, index });
      nodes.push(card);
    }
    lvl.stack.replaceChildren(...nodes);
  }

  const buildCards = () =>
    buildLevel(albumLevel, entries.length, thumb, 'card', (i, card) => fillFace(card, entries[i].album, false) as HTMLElement, (i) => {
      if (pulled === null && onAlbums()) pull(i);
    });

  /** A record-shop divider: paper card, die-cut tab with the artist's name, up to three covers fanned, album count and BPM range. */
  function dividerFace(i: number, card: HTMLElement): HTMLElement {
    const g = groups[i];
    card.classList.add('dojo-crate-divider');
    card.style.setProperty('--tab-x', `${6 + (i % 3) * 30}px`);
    if (g.bucket) card.dataset.bucket = g.bucket;
    const tab = h('span', 'dojo-crate-divider-tab');
    tab.append(h('span', 'dojo-crate-divider-name', g.artist));
    const covers = h('div', 'dojo-crate-divider-covers');
    g.items.slice(0, 3).forEach((e, k) => {
      const c = h('div', 'dojo-crate-divider-cover');
      c.dataset.k = String(k);
      c.style.setProperty('--cover-bg', cssVar(e.album.generated.bg));
      c.append(coverArt(e.album));
      covers.append(c);
    });
    const label = h('div', 'dojo-crate-divider-label');
    const count = h('span', 'dojo-crate-divider-count', plural(g.albumCount, 'album'));
    const chip = h('span', 'dojo-crate-chip mono');
    label.append(count, chip);
    card.append(tab, covers, label);
    return chip;
  }

  const buildArtistCards = () =>
    buildLevel(artistLevel, groups.length, artistThumb, 'artist', dividerFace, (i) => {
      if (!onAlbums()) openArtist(i);
    });

  // ---- Tapes ----
  let tapeEls: { el: HTMLButtonElement; chip: HTMLElement; track: AlbumTrack; t: number }[] = [];
  let tapeStart = 0;

  function pulledEntry(): Entry | null {
    return pulled === null ? null : (entries[pulled] ?? null);
  }

  function buildTapes(): void {
    const e = pulledEntry();
    tapeEls = [];
    if (!e) {
      tapes.replaceChildren();
      return;
    }
    const n = e.album.tracks.length;
    tapeStart = n > TAPE_WINDOW ? clamp(raised - 10, 0, n - TAPE_WINDOW) : 0;
    const end = Math.min(n, tapeStart + TAPE_WINDOW);
    const nodes: HTMLButtonElement[] = [];
    for (let t = tapeStart; t < end; t++) {
      const track = e.album.tracks[t];
      const b = h('button', 'dojo-crate-tape');
      b.type = 'button';
      b.tabIndex = -1;
      b.style.setProperty('--tape-shell', cssVar(TAPE_COLOURS[(t + e.album.id.length) % TAPE_COLOURS.length]));
      const label = h('span', 'dojo-crate-tape-label');
      const row = h('span', 'dojo-crate-tape-row');
      const num = h('span', 'dojo-crate-tape-n mono', String(t + 1).padStart(2, '0'));
      const title = h('span', 'dojo-crate-tape-title', track.title);
      const chip = h('span', 'dojo-crate-chip dojo-crate-tape-chip mono');
      row.append(num, title, chip);
      const stripe = h('span', 'dojo-crate-tape-stripe');
      const length = formatLength(track.duration);
      const sideText = h('span', 'dojo-crate-tape-side mono', length ? `Side ${side} · ${length}` : `Side ${side}`);
      label.append(row, stripe, sideText);
      const windowEl = h('span', 'dojo-crate-tape-window');
      windowEl.append(h('span', 'dojo-crate-reel'), h('span', 'dojo-crate-tape-ribbon'), h('span', 'dojo-crate-reel'));
      const tab = h('span', 'dojo-crate-tape-tab');
      tab.append(h('span', 'dojo-crate-tape-hole'), h('span', 'dojo-crate-tape-hole'));
      b.append(label, windowEl, tab);
      const index = t;
      b.addEventListener('focus', () => setRaised(index));
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        load(index);
      });
      tapeEls.push({ el: b, chip, track, t });
      nodes.push(b);
    }
    tapes.replaceChildren(...nodes);
  }

  // ---- Content (chips, labels, status) ----
  function collect(): { states: CrateState[]; list: Entry[] } {
    const states = sources.map((s) => s.state());
    const list: Entry[] = [];
    states.forEach((st, i) => {
      for (const album of st.albums) list.push({ source: sources[i], album });
    });
    return { states, list };
  }

  /** True while the album stack is the one in front (an artist is open, or there is only one). */
  const onAlbums = () => single || nested;
  const activeStack = () => (onAlbums() ? stack : artistStack);

  function refreshContent(): void {
    const { states, list } = collect();
    const prevThumbId = entries[thumb] ? entryId(entries[thumb]) : null;
    const wasSingle = single;
    all = list;
    groups = groupArtists(list);
    single = groups.length === 1;

    const foundArtist = artistThumbId === null ? -1 : groups.findIndex((g) => g.id === artistThumbId);
    if (foundArtist >= 0) artistThumb = foundArtist;
    artistThumb = clamp(artistThumb, 0, Math.max(0, groups.length - 1));
    artistThumbId = groups[artistThumb]?.id ?? null;

    if (single) albumArtistId = groups[0].id;
    else if (albumArtistId !== null && !groups.some((g) => g.id === albumArtistId)) {
      // The open artist is gone: step back to the artists.
      albumArtistId = null;
      nested = false;
      pulled = null;
      pulledId = null;
      out = false;
      if (opened) artistStack.focus({ preventScroll: true });
    } else if (wasSingle && albumArtistId !== null) nested = true; // a second artist arrived: keep the open one
    entries = groups.find((g) => g.id === albumArtistId)?.items ?? [];

    if (prevThumbId) {
      const found = entries.findIndex((e) => entryId(e) === prevThumbId);
      if (found >= 0) thumb = found;
    }
    thumb = clamp(thumb, 0, Math.max(0, entries.length - 1));
    if (pulledId !== null) {
      const found = entries.findIndex((e) => entryId(e) === pulledId);
      if (found < 0) {
        pulled = null;
        pulledId = null;
        out = false;
      } else pulled = found;
    }

    const albumsKey = `${albumArtistId}\u0002${entries.map((e) => `${entryId(e)}\u0000${e.album.tracks.length}`).join('\u0001')}`;
    if (albumsKey !== albumsBuilt || windowStart(entries.length, thumb) !== albumLevel.start) {
      albumsBuilt = albumsKey;
      buildCards();
      buildTapes();
    } else if (pulled !== null && tapeEls.length === 0) {
      buildTapes();
    }
    const artistsKey = groups.map((g) => `${g.id}\u0000${g.albumCount}`).join('\u0001');
    if (artistsKey !== artistsBuilt || windowStart(groups.length, artistThumb) !== artistLevel.start) {
      artistsBuilt = artistsKey;
      buildArtistCards();
    }

    const peer = getPeerBpm();
    for (const c of albumLevel.cards) {
      const e = entries[c.index];
      const chip = albumChip(e.album.tracks.map((t) => t.bpm), peer);
      setChip(c.chip, chip);
      c.el.setAttribute('aria-label', cardLabel(e, chip));
    }
    for (const c of artistLevel.cards) {
      const g = groups[c.index];
      const chip = albumChip(g.tracks.map((t) => t.bpm), peer);
      setChip(c.chip, chip);
      c.el.setAttribute('aria-label', artistLabel(g, chip));
    }
    const pe = pulledEntry();
    if (pe) {
      const byKey = new Map(pe.album.tracks.map((t) => [t.key, t]));
      for (const tape of tapeEls) {
        const track = byKey.get(tape.track.key) ?? tape.track;
        const chip = trackChip(track.bpm, peer);
        setChip(tape.chip, chip);
        tape.el.setAttribute('aria-label', `Load ${track.title}, ${chip.label}, into deck ${side}`);
      }
      const range = albumChip(pe.album.tracks.map((t) => t.bpm), null);
      stickerCount.textContent = String(pe.album.tracks.length);
      stickerText.replaceChildren(
        document.createTextNode(pe.album.tracks.length === 1 ? 'Track' : 'Tracks'),
        h('br'),
        document.createTextNode(range.kind === 'plain' ? range.text : ''),
      );
    }

    if (cratesButton) cratesButton.hidden = sources.length === 0;
    if (!sources.length) setList(false);
    else if (!crateList.hidden) renderList();

    // Status note when there is nothing to flick through.
    const scanning = states.some((s) => s.status === 'scanning');
    const errors = states.filter((s) => s.status === 'error').map((s) => s.error ?? '');
    const empty = all.length === 0;
    note.hidden = !empty;
    el.dataset.state = empty ? (scanning ? 'reading' : errors.length ? 'error' : 'empty') : 'ready';
    if (empty) {
      if (scanning) {
        noteTitle.textContent = READING_CRATE_TEXT;
        noteText.textContent = '';
      } else if (errors.length) {
        noteTitle.textContent = 'Crate unavailable';
        noteText.textContent = errors.join(' ');
      } else {
        noteTitle.textContent = sources.length ? 'No tracks here' : EMPTY_TITLE;
        noteText.textContent = sources.length ? 'This folder has no MP3, WAV, OGG, FLAC or M4A files.' : EMPTY_TEXT;
      }
    }
    const openGroup = groups.find((g) => g.id === albumArtistId);
    stack.setAttribute(
      'aria-label',
      nested && openGroup
        ? `${openGroup.artist}: ${plural(entries.length, 'album')}. Arrow keys flip through, Enter pulls one out, Escape goes back to the artists.`
        : `Crate for deck ${side}: ${plural(entries.length, 'album')}. Arrow keys flip through, Enter pulls one out, Escape closes.`,
    );
    artistStack.setAttribute(
      'aria-label',
      `Crate for deck ${side}: ${plural(groups.length, 'artist')}. Arrow keys flip through, Enter opens one, Escape closes.`,
    );
    backTag.textContent = `‹ All artists · ${openGroup?.artist ?? ''}`;
    backTag.setAttribute('aria-label', `Back to all artists from ${openGroup?.artist ?? ''}`);
  }

  // ---- Crates card ----
  function disarm(): void {
    clearTimeout(disarmTimer);
    if (armedId === null) return;
    armedId = null;
    renderList();
  }

  function renderList(): void {
    const focusedId = listRows.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).dataset.sourceId
      : undefined;
    const rows = sources.map((source) => {
      const armed = source.id === armedId;
      const row = h('li', 'dojo-crate-list-row');
      row.classList.toggle('is-armed', armed);
      const b = createButton({
        label: armed ? 'Remove?' : 'Remove',
        tool: 'crossfader',
        onPress: () => {
          if (source.id !== armedId) {
            armedId = source.id;
            clearTimeout(disarmTimer);
            disarmTimer = setTimeout(disarm, DISARM_MS);
            renderList();
            return;
          }
          clearTimeout(disarmTimer);
          armedId = null;
          onRemove?.(source);
          showToast(`Removed ${source.name}.`, 'note');
        },
      });
      b.el.classList.add('dojo-crate-list-remove');
      b.el.setAttribute('aria-label', `Remove crate ${source.name}`);
      b.el.dataset.sourceId = source.id;
      row.append(h('span', 'dojo-crate-list-name', source.name), b.el);
      return row;
    });
    listRows.replaceChildren(...rows);
    // Rebuilding the rows must not drop a keyboard user's place between the two presses.
    if (focusedId) listRows.querySelector<HTMLElement>(`[data-source-id="${CSS.escape(focusedId)}"]`)?.focus({ preventScroll: true });
  }

  function setList(open: boolean): void {
    if (open && !sources.length) open = false;
    if (!open) disarm();
    if (open === !crateList.hidden) return;
    if (open) renderList();
    crateList.hidden = !open;
    cratesButton?.setAttribute('aria-expanded', String(open));
    if (open) {
      crateList.classList.remove('is-shown');
      void crateList.offsetWidth; // restart the fade/lift
      crateList.classList.add('is-shown');
    }
  }
  const toggleList = () => setList(Boolean(crateList.hidden));

  // ---- Layout ----
  function layout(): void {
    const isPulled = pulled !== null;
    if (isPulled) setList(false);
    el.classList.toggle('is-pulled', isPulled);
    el.classList.toggle('is-out', out);
    const showAlbums = onAlbums();
    const isNested = nested && !single;
    el.classList.toggle('is-nested', isNested);
    el.classList.toggle('is-single', single);
    backTag.hidden = !isNested || isPulled;
    for (const c of albumLevel.cards) {
      const j = c.index - albumLevel.start;
      c.el.style.transform = cardTransform(c.index, j, thumb, pulled, side);
      c.el.classList.toggle('is-pulled', c.index === pulled);
      c.el.setAttribute('aria-selected', String(c.index === thumb));
    }
    for (const c of artistLevel.cards) {
      const j = c.index - artistLevel.start;
      c.el.style.transform = cardTransform(c.index, j, artistThumb, null, side);
      c.el.setAttribute('aria-selected', String(c.index === artistThumb));
    }
    stack.classList.toggle('is-away', !showAlbums);
    stack.tabIndex = showAlbums ? 0 : -1;
    artistStack.tabIndex = showAlbums ? -1 : 0;
    stack.setAttribute('aria-hidden', String(!showAlbums));
    artistStack.setAttribute('aria-hidden', String(single));
    if (entries[thumb]) stack.setAttribute('aria-activedescendant', `${uid}-card-${thumb}`);
    else stack.removeAttribute('aria-activedescendant');
    if (groups[artistThumb]) artistStack.setAttribute('aria-activedescendant', `${uid}-artist-${artistThumb}`);
    else artistStack.removeAttribute('aria-activedescendant');

    const reduce = reducedMotion();
    const lifted = `translateY(0) rotate(${3 * dir}deg) scale(1)`;
    sleeve.style.transform = isPulled || reduce ? lifted : 'translateY(300px) rotate(0deg) scale(0.6)';
    sleeve.classList.toggle('is-shown', isPulled);
    sleeve.setAttribute('aria-hidden', String(!isPulled));

    const pe = pulledEntry();
    const n = pe?.album.tracks.length ?? 0;
    tapeHit.hidden = !out;
    for (const tape of tapeEls) {
      const k = tape.t - tapeStart;
      const on = tape.t === raised;
      const p = tapePlace(k, n, out, on, side);
      const s = tape.el.style;
      s.left = `${p.x.toFixed(1)}px`;
      s.top = `${p.y.toFixed(1)}px`;
      s.zIndex = String(10 + k);
      s.transform = `translate(${p.hx}px, ${p.hy}px) rotate(${p.rot.toFixed(1)}deg) scale(${p.scale})`;
      s.setProperty('--tape-delay', `${p.delay}ms`);
      tape.el.classList.toggle('is-raised', on && out);
      tape.el.classList.toggle('is-shown', isPulled);
      tape.el.tabIndex = out && on ? 0 : -1;
    }
  }

  function render(): void {
    if (!opened) return;
    refreshContent();
    layout();
  }

  // ---- Actions ----
  /** Cards on show in the front stack, and the one under the thumb. */
  const count = () => (onAlbums() ? entries.length : groups.length);

  function setThumb(n: number): void {
    if (pulled !== null || !count()) return;
    const next = clamp(n, 0, count() - 1);
    if (onAlbums()) {
      if (next === thumb) return;
      thumb = next;
      if (windowStart(entries.length, thumb) !== albumLevel.start) buildCards();
    } else {
      if (next === artistThumb) return;
      artistThumb = next;
      artistThumbId = groups[next].id;
      if (windowStart(groups.length, artistThumb) !== artistLevel.start) buildArtistCards();
    }
    refreshContent();
    layout();
  }

  /** Enter / click on the stack: pull the album under the thumb, or open the artist under it. */
  function activate(): void {
    if (pulled !== null) return;
    if (onAlbums()) pull(thumb);
    else openArtist(artistThumb);
  }

  const nestedMotion = () => !reducedMotion();

  /** Lifts the divider, drops the artists back and springs the artist's albums up card by card. */
  function openArtist(n: number): void {
    const g = groups[n];
    if (!g || onAlbums()) return;
    clearTimeout(nestTimer);
    artistThumb = n;
    artistThumbId = g.id;
    albumArtistId = g.id;
    nested = true;
    thumb = 0;
    playBlip('press');
    refreshContent();
    if (nestedMotion()) {
      for (const c of albumLevel.cards) {
        c.el.style.transitionDuration = `${NEST_MOVE_MS}ms`;
        c.el.style.transitionDelay = `${nestStagger(c.index - albumLevel.start)}ms`;
        c.el.style.opacity = '0';
        c.el.style.transform = `translate3d(0, 160px, 0) ${c.el.style.transform}`;
      }
      void stack.offsetWidth;
      for (const c of albumLevel.cards) c.el.style.opacity = '';
      nestTimer = setTimeout(settleCards, NEST_TOTAL_MS);
    }
    layout();
    stack.focus({ preventScroll: true });
  }

  function settleCards(): void {
    for (const c of [...albumLevel.cards, ...artistLevel.cards]) {
      c.el.style.transitionDuration = '';
      c.el.style.transitionDelay = '';
    }
  }

  /** Back to the artist stack with the open artist under the thumb. */
  function backToArtists(): void {
    if (!nested || single) return;
    clearTimeout(pullTimer);
    clearTimeout(nestTimer);
    pulled = null;
    pulledId = null;
    out = false;
    nested = false;
    for (const c of artistLevel.cards) {
      c.el.style.transitionDelay = '0ms';
    }
    layout();
    artistStack.focus({ preventScroll: true });
    // The albums fade out with the level change, then the stack empties.
    nestTimer = setTimeout(() => {
      settleCards();
      if (nested) return;
      albumArtistId = null;
      buildTapes();
      refreshContent();
      layout();
    }, NEST_TOTAL_MS);
  }

  function pull(n: number): void {
    const e = entries[n];
    if (!e) return;
    clearTimeout(pullTimer);
    pulled = n;
    pulledId = entryId(e);
    thumb = n;
    out = false;
    raised = 0;
    playBlip('press');
    e.source.focus(e.album.tracks.map((t) => t.key));
    fillFace(sleeveFace, e.album, true);
    buildTapes();
    refreshContent();
    layout();
    pullTimer = setTimeout(() => {
      out = true;
      layout();
      tapeEls.find((t) => t.t === raised)?.el.focus({ preventScroll: true });
    }, PULL_TAPES_DELAY);
  }

  function putBack(refocus = true): void {
    if (pulled === null) return;
    clearTimeout(pullTimer);
    out = false;
    layout();
    if (refocus) stack.focus({ preventScroll: true });
    pullTimer = setTimeout(() => {
      pulled = null;
      pulledId = null;
      buildTapes();
      layout();
    }, PUT_BACK_DELAY);
  }

  function setRaised(n: number): void {
    const e = pulledEntry();
    if (!e) return;
    const next = clamp(n, 0, e.album.tracks.length - 1);
    if (next === raised) return;
    raised = next;
    const k = raised - tapeStart;
    if (k < 0 || k >= tapeEls.length) {
      buildTapes();
      refreshContent();
    }
    layout();
  }

  function showToast(text: string, kind: 'loaded' | 'note' = 'loaded'): void {
    clearTimeout(toastTimer);
    toast.textContent = text;
    toast.dataset.kind = kind;
    toast.classList.add('is-shown');
    toastTimer = setTimeout(() => toast.classList.remove('is-shown'), TOAST_MS);
  }

  function load(t: number): void {
    const e = pulledEntry();
    const track = e?.album.tracks[t];
    if (!e || !track || !out) return;
    onLoad({ source: e.source, album: e.album, track });
    showToast(loadedToast(track.title, side));
    if (closeOnLoad) close();
    else putBack();
  }

  // ---- Pointer ----
  const stageY = (ev: MouseEvent, box: HTMLElement, top: number, height: number) => {
    const r = box.getBoundingClientRect();
    return top + ((ev.clientY - r.top) / (r.height || 1)) * height;
  };

  scrub.addEventListener('pointermove', (ev) => {
    const r = scrub.getBoundingClientRect();
    setThumb(thumbForFraction((ev.clientY - r.top) / (r.height || 1), count()));
  });
  // A fast flick can leave the box before the last move lands on the end card.
  scrub.addEventListener('pointerleave', (ev) => {
    if (pulled !== null || !count()) return;
    const r = scrub.getBoundingClientRect();
    if (ev.clientY >= r.bottom) setThumb(0);
    else if (ev.clientY <= r.top) setThumb(count() - 1);
  });
  scrub.addEventListener(
    'wheel',
    (ev) => {
      ev.preventDefault();
      setThumb((onAlbums() ? thumb : artistThumb) + (ev.deltaY > 0 ? -1 : 1));
    },
    { passive: false },
  );
  scrub.addEventListener('click', activate);

  function tapeYs(): number[] {
    const n = pulledEntry()?.album.tracks.length ?? 0;
    return tapeEls.map((t) => tapePlace(t.t - tapeStart, n, true, false, side).y);
  }
  tapeHit.addEventListener('pointermove', (ev) => {
    const sy = stageY(ev, tapeHit, tb.t, tb.h);
    const k = nearestTape(sy, tapeYs());
    setRaised(tapeStart + k);
  });
  tapeHit.addEventListener(
    'wheel',
    (ev) => {
      ev.preventDefault();
      setRaised(raised + (ev.deltaY > 0 ? 1 : -1));
    },
    { passive: false },
  );
  tapeHit.addEventListener('click', (ev) => {
    ev.stopPropagation();
    load(raised);
  });

  /** Elements that count as "inside" the crate for outside clicks. */
  const inside = (target: EventTarget | null) =>
    target instanceof Node && [artistStack, stack, backTag, scrub, note, crateList, actionRow, tapes, tapeHit, sleeve].some((n) => n.contains(target));

  function onDocPointerDown(ev: PointerEvent): void {
    if (!opened || inside(ev.target)) return;
    if (openerEl && ev.target instanceof Node && openerEl.contains(ev.target)) return;
    if (pulled !== null) putBack(false);
    else close();
  }

  // ---- Keyboard ----
  el.addEventListener('keydown', (ev) => {
    if (ev.defaultPrevented) return;
    const onTape = ev.target instanceof HTMLElement && ev.target.classList.contains('dojo-crate-tape');
    if (ev.key === 'Escape' && !crateList.hidden) {
      ev.preventDefault();
      setList(false);
      cratesButton?.focus({ preventScroll: true });
      return;
    }
    if (pulled !== null) {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        putBack();
      } else if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        setRaised(raised + (ev.key === 'ArrowDown' ? 1 : -1));
        tapeEls.find((t) => t.t === raised)?.el.focus({ preventScroll: true });
      } else if ((ev.key === 'Enter' || ev.key === ' ') && !onTape) {
        ev.preventDefault();
        load(raised);
      }
      return;
    }
    const at = onAlbums() ? thumb : artistThumb;
    if (ev.key === 'ArrowUp' || ev.key === 'ArrowRight') {
      ev.preventDefault();
      setThumb(at + 1);
    } else if (ev.key === 'ArrowDown' || ev.key === 'ArrowLeft') {
      ev.preventDefault();
      setThumb(at - 1);
    } else if ((ev.key === 'Enter' || ev.key === ' ') && ev.target === activeStack()) {
      ev.preventDefault();
      activate();
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      if (nested && !single) backToArtists();
      else close();
    }
  });

  // ---- Fit ----
  function fit(): void {
    el.style.setProperty('--crate-scale', String(stageScale(window.innerWidth, window.innerHeight)));
  }

  // ---- Public ----
  function setSources(list: CrateSource[]): void {
    for (const u of unsubscribes) u();
    sources = [...list];
    unsubscribes = sources.map((s) => s.subscribe(render));
    albumsBuilt = artistsBuilt = '\u0000stale'; // differs from any real key, so the cards rebuild
    render();
  }

  function open(opener?: HTMLElement): void {
    if (opened) return;
    opened = true;
    openerEl = opener ?? null;
    returnTo = opener ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    el.hidden = false;
    fit();
    window.addEventListener('resize', fit);
    document.addEventListener('pointerdown', onDocPointerDown, true);
    // Always open on the artists, with the last artist under the thumb.
    nested = false;
    single = false;
    albumArtistId = null;
    albumsBuilt = artistsBuilt = '\u0000stale';
    render();
    activeStack().focus({ preventScroll: true });
    // A mouse press focuses its button after pointerdown (where controls fire), so take focus again after it.
    setTimeout(() => {
      if (opened && !el.contains(document.activeElement)) activeStack().focus({ preventScroll: true });
    }, 0);
  }

  function close(): void {
    if (!opened) return;
    opened = false;
    const hadFocus = el.contains(document.activeElement);
    clearTimeout(pullTimer);
    setList(false);
    pulled = null;
    pulledId = null;
    out = false;
    clearTimeout(nestTimer);
    nested = false;
    albumArtistId = null;
    settleCards();
    refreshContent();
    layout();
    el.hidden = true;
    window.removeEventListener('resize', fit);
    document.removeEventListener('pointerdown', onDocPointerDown, true);
    if (hadFocus && returnTo?.isConnected) returnTo.focus();
    returnTo = null;
    openerEl = null;
    onClose?.();
  }

  setSources(options.sources);

  return {
    el: root,
    open,
    close,
    toggle: (opener) => (opened ? close() : open(opener)),
    isOpen: () => opened,
    setSources,
    refresh: render,
    say: (text) => showToast(text, 'note'),
    destroy() {
      close();
      for (const u of unsubscribes) u();
      unsubscribes = [];
      clearTimeout(toastTimer);
      clearTimeout(disarmTimer);
      clearTimeout(nestTimer);
      for (const url of coverUrls.values()) URL.revokeObjectURL(url);
      coverUrls.clear();
      root.remove();
    },
  };
}
