import type { Album, AlbumTrack } from '../../library/albums';
import { groupArtists } from '../../library/artists';
import { albumChip, trackChip, type Chip } from '../../library/bpm-chip';
import type { CrateState, LibraryCrate } from '../../library/library';
import { createButton } from '../controls';
import { playBlip } from '../ui-sounds';
import { keyCap } from '../key-hints/key-hints';
import {
  CARD_WINDOW,
  CRATE_TOP,
  SLEEVE_TOP,
  STAGE_H,
  STAGE_W,
  TAPE_WINDOW,
  cardTransform,
  clamp,
  crateLeft,
  dirFor,
  formatLength,
  nearestTape,
  pivotX,
  scrubBox,
  thumbForFraction,
  stageScale,
  tapeBox,
  tapePlace,
  tagRowBox,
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

/**
 * A row of a button's right-click menu: a choice (what the button points at), a crate with a
 * two-press Remove, the button's current crate as plain text (`current`, cut with an ellipsis),
 * a heading, or a one-line field (paste a link). A field's `onSubmit` resolves
 * to an error to show under it, or null to close the menu.
 */
export type CrateMenuItem =
  | { kind: 'choice'; label: string; checked?: boolean; disabled?: boolean; note?: string; onPress: () => void }
  | { kind: 'remove'; label: string; onPress: () => void }
  | { kind: 'heading'; label: string }
  | { kind: 'current'; label: string }
  | {
      kind: 'field';
      label: string;
      placeholder?: string;
      /** The submit button's text, e.g. "Set". */
      submit: string;
      /** Shown while `onSubmit` runs, e.g. "Reading the playlist…". */
      busy?: string;
      onSubmit: (text: string) => Promise<string | null> | string | null;
    };

export interface CrateMenu {
  title: string;
  items: CrateMenuItem[];
}

export interface CrateAction {
  label: string;
  onPress: () => void;
  /** Right-click (or long-press) menu, built when it opens. */
  menu?: () => CrateMenu;
  /** Tooltip, e.g. 'Cloud: Koofr'. Read again on every refresh. */
  title?: () => string;
  /** Tags only: hide the tag while this is true. Read again on every refresh. */
  hidden?: () => boolean;
  /** Tags only: the keyboard key that does the same, shown as a key hint. */
  key?: string;
  /** Actions only: shown pressed while this is true (what the crate shows now). Read again on every refresh. */
  active?: () => boolean;
}

export interface CrateOptions {
  side: Side;
  sources: CrateSource[];
  /** The other deck's current BPM (tempo included), or null. */
  getPeerBpm: () => number | null;
  onLoad: (pick: CratePick) => void;
  /** Buttons under the crate, e.g. "Add"; also offered when the crate is empty. A `menu` opens on right-click. */
  actions?: CrateAction[];
  /** Small paper tags above the crate, e.g. "Genres". */
  tags?: CrateAction[];
  /** Called after the crate closes (Esc, click outside, `close()`). */
  onClose?: () => void;
  /**
   * Esc in the crate, with no menu open. Default: put a pulled album back, else close.
   * The app passes one that closes every open crate, the pulled album and all.
   */
  onEscape?: () => void;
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
  /** Opens the crate (if needed) with the first album of `sourceId` under the thumb. */
  show(sourceId: string, opener?: HTMLElement): void;
  /** Re-reads the peer BPM and the sources (call when the other deck's BPM or tempo changes). */
  refresh(): void;
  /** Shows a short note in the toast spot on paper (not the green "loaded" toast). */
  say(text: string): void;
  /** Opens the crate (if needed) and the right-click menu of the action labelled `label`. */
  openMenu(label: string): void;
  destroy(): void;
}

interface Entry {
  source: CrateSource;
  album: Album;
  /** Index of the album's artist among the artists, A–Z; its albums sit together. */
  group: number;
  /** First album of its artist: its card carries the artist's tab. */
  first: boolean;
  /** Catch-all artist (Various, Unknown, Folder): the tab is hatched. */
  bucket: string | null;
}

export const EMPTY_TITLE = 'No crate yet';
export const EMPTY_TEXT = 'Pick your music with Local, Cloud or Stream below.';
/** How long an arriving album takes to drop into the crate (the CSS animation), and the gap between drops. */
const DROP_MS = 520;
const DROP_GAP_MS = 110;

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
  const { side, getPeerBpm, onLoad, onClose, onEscape, actions = [], tags = [], closeOnLoad = false } = options;
  const uid = `dojo-crate-${crateCount++}`;
  const dir = dirFor(side);
  let sources: CrateSource[] = [];
  let unsubscribes: (() => void)[] = [];
  /** Every album of every source, artist by artist (A–Z), each artist's albums together. */
  let entries: Entry[] = [];
  let albumsBuilt = '';
  /** Blank sleeves at the back of the stack while albums are still coming in. */
  let ghosts = 0;
  /** When each album drawn so far dropped (or drops) into the crate; one not in here is new. */
  const seen = new Map<string, number>();
  /** When the latest drop starts, so albums arriving together fall one after another. */
  let lastDrop = -Infinity;
  /** False until the first albums are drawn, so a crate that opens full doesn't rain cards. */
  let seenAny = false;
  let thumb = 0;
  /** The DJ has flicked or pulled since these sources were set: arriving albums keep their place. */
  let moved = false;
  let pulled: number | null = null;
  let pulledId: string | null = null;
  let out = false;
  let raised = 0;
  let opened = false;
  let returnTo: HTMLElement | null = null;
  let openerEl: HTMLElement | null = null;
  let pullTimer: ReturnType<typeof setTimeout> | undefined;
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  let disarmTimer: ReturnType<typeof setTimeout> | undefined;
  let armedId: string | null = null;
  /** The action whose menu is open, and the menu as built. */
  let menuFor: { index: number; button: HTMLElement; menu: CrateMenu } | null = null;
  /** The open menu's field row, kept across re-renders so typing and focus survive them. */
  let fieldRow: HTMLElement | null = null;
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

  const tagRow = h('div', 'dojo-crate-tags');
  const tr = tagRowBox(side);
  Object.assign(tagRow.style, { left: `${tr.l}px`, top: `${tr.t}px`, width: `${tr.w}px` });
  const tagButtons = tags.map((t) => {
    const b = h('button', 'dojo-crate-tag', t.label);
    b.type = 'button';
    b.hidden = t.hidden?.() ?? false;
    if (t.key) b.append(' ', keyCap(t.key));
    b.addEventListener('click', (ev) => {
      ev.stopPropagation();
      playBlip('press');
      t.onPress();
    });
    tagRow.append(b);
    return b;
  });
  const progress = h('span', 'dojo-crate-tag dojo-crate-progress mono');
  progress.setAttribute('role', 'status');
  progress.hidden = true;
  const progressText = h('span', 'dojo-crate-progress-text');
  const progressBar = h('span', 'dojo-crate-progress-bar');
  progress.append(progressText, progressBar);
  tagRow.append(progress);
  tagRow.hidden = tags.length === 0;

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

  // The right-click menu of an action: a printed card above the action row.
  const crateList = h('div', 'dojo-crate-list');
  crateList.id = `${uid}-list`;
  crateList.hidden = true;
  crateList.setAttribute('role', 'group');
  crateList.style.left = `${crateLeft(side) - 40}px`;
  crateList.style.bottom = `${STAGE_H - ACTIONS_TOP + 8}px`;
  const listTitle = h('h2', 'dojo-crate-list-title');
  listTitle.id = `${uid}-list-title`;
  crateList.setAttribute('aria-labelledby', listTitle.id);
  const listRows = h('ul', 'dojo-crate-list-rows');
  crateList.append(listTitle, listRows);

  const actionRow = h('div', 'dojo-crate-actions');
  actionRow.style.left = `${crateLeft(side) - 40}px`;
  const actionButtons = actions.map((a, index) => {
    const b = createButton({
      label: a.label,
      tool: 'cue',
      onPress: () => {
        setList(false);
        a.onPress();
      },
    });
    b.el.classList.add('is-ghost', 'dojo-crate-action');
    if (a.menu) {
      b.el.setAttribute('aria-haspopup', 'menu');
      b.el.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        if (menuFor?.index === index) setList(false);
        else openMenu(index, b.el);
      });
      // Keyboard: Shift+F10 or the context-menu key also fire 'contextmenu'.
    }
    actionRow.append(b.el);
    return b.el;
  });
  actionRow.hidden = actions.length === 0;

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

  sleeve.addEventListener('click', (ev) => {
    // Click the pulled album again to put it back and flick through the albums.
    ev.stopPropagation();
    putBack();
  });
  el.append(stack, scrub, tagRow, note, crateList, actionRow, tapes, tapeHit, sleeve);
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

  /** The artist's die-cut tab on the first album of each artist, like a record-shop divider. */
  function artistTab(card: HTMLElement, e: Entry): void {
    card.classList.add('has-tab');
    card.style.setProperty('--tab-x', `${6 + (e.group % 3) * 30}px`);
    const tab = h('span', 'dojo-crate-tab');
    if (e.bucket) tab.dataset.bucket = e.bucket;
    tab.append(h('span', 'dojo-crate-tab-name', e.album.artist));
    card.append(tab);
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

  const entryId = (e: Entry) => `${e.source.id}\u0000${e.album.id}`;
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

  function cardLabel(e: Entry, chip: Chip): string {
    return `${e.album.artist}, ${e.album.title}, ${e.album.tracks.length} tracks, ${chip.label}`;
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
      if (lvl === albumLevel && i >= entries.length) {
        card.classList.add('is-ghost');
        card.setAttribute('aria-hidden', 'true');
        lvl.cards.push({ el: card, chip: card, index: i });
        nodes.push(card);
        continue;
      }
      card.id = `${uid}-${idPrefix}-${i}`;
      card.setAttribute('role', 'option');
      const chip = make(i, card);
      if (lvl === albumLevel) {
        // A rebuild while a card is still falling carries on its fall (a negative delay).
        const id = entryId(entries[i]);
        const now = performance.now();
        if (!seen.has(id)) {
          const at = seenAny ? Math.max(now, lastDrop + DROP_GAP_MS) : -Infinity;
          if (seenAny) lastDrop = at;
          seen.set(id, at);
        }
        const at = seen.get(id)!;
        if (now < at + DROP_MS) {
          card.classList.add('is-new');
          card.style.setProperty('--drop-delay', `${Math.round(at - now)}ms`);
        }
      }
      const index = i;
      card.addEventListener('click', (ev) => {
        ev.stopPropagation();
        onPick(index);
      });
      lvl.cards.push({ el: card, chip, index });
      nodes.push(card);
    }
    lvl.stack.replaceChildren(...nodes);
    if (lvl === albumLevel && entries.length) seenAny = true;
  }

  const buildCards = () =>
    buildLevel(
      albumLevel,
      entries.length + ghosts,
      thumb,
      'card',
      (i, card) => {
        const chip = fillFace(card, entries[i].album, false);
        if (entries[i].first) artistTab(card, entries[i]);
        return chip;
      },
      // A click on a card pulls the album under the thumb (the cards in front are folded away);
      // with one pulled, a click on the crate puts it back.
      () => (pulled === null ? pull(thumb) : putBack()),
    );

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
  function collect(): { states: CrateState[]; list: { source: CrateSource; album: Album }[] } {
    const states = sources.map((s) => s.state());
    const list: { source: CrateSource; album: Album }[] = [];
    states.forEach((st, i) => {
      for (const album of st.albums) list.push({ source: sources[i], album });
    });
    return { states, list };
  }

  function refreshContent(): void {
    const { states, list } = collect();
    const prevThumbId = entries[thumb] ? entryId(entries[thumb]) : null;
    entries = groupArtists(list).flatMap((g, group) =>
      g.items.map((e, k) => ({ ...e, group, first: k === 0, bucket: g.bucket })),
    );
    // Until the DJ flicks, the front of the stack stays in front while albums arrive.
    if (prevThumbId && moved) {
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

    // Still filling: a few blank sleeves at the back say more albums are on the way.
    const coming = states.some((s) => s.status === 'scanning' && (s.listing || (s.waiting ?? 0) > 0));
    ghosts = coming ? 3 : 0;
    const albumsKey =
      entries.map((e) => `${entryId(e)}\u0000${e.album.tracks.length}`).join('\u0001') + `\u0002${ghosts}`;
    if (albumsKey !== albumsBuilt || windowStart(entries.length + ghosts, thumb) !== albumLevel.start) {
      albumsBuilt = albumsKey;
      buildCards();
      buildTapes();
    } else if (pulled !== null && tapeEls.length === 0) {
      buildTapes();
    }

    const peer = getPeerBpm();
    for (const c of albumLevel.cards) {
      const e = entries[c.index];
      if (!e) continue;
      const chip = albumChip(e.album.tracks.map((t) => t.bpm), peer);
      setChip(c.chip, chip);
      c.el.setAttribute('aria-label', cardLabel(e, chip));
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

    actions.forEach((a, i) => {
      if (a.active) actionButtons[i].setAttribute('aria-pressed', String(a.active()));
      const t = a.title?.();
      if (t) actionButtons[i].setAttribute('aria-description', t);
      else actionButtons[i].removeAttribute('aria-description');
    });
    tags.forEach((t, i) => {
      tagButtons[i].hidden = t.hidden?.() ?? false;
      const title = t.title?.();
      if (title) tagButtons[i].setAttribute('aria-description', title);
      else tagButtons[i].removeAttribute('aria-description');
    });
    if (menuFor) renderList();

    renderProgress(states);

    // Status note when there is nothing to flick through.
    const scanning = states.some((s) => s.status === 'scanning') && !coming;
    const errors = states.filter((s) => s.status === 'error').map((s) => s.error ?? '');
    const empty = entries.length === 0;
    note.hidden = !empty || coming;
    el.dataset.state = coming ? 'filling' : empty ? (scanning ? 'reading' : errors.length ? 'error' : 'empty') : 'ready';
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
    stack.setAttribute(
      'aria-label',
      `Crate for deck ${side}: ${plural(entries.length, 'album')}, artist by artist. Arrow keys flip through, Enter pulls one out, Escape closes.`,
    );
  }

  /** The paper tag over the crate that says what is still coming in: files, tags, then BPMs. */
  function renderProgress(states: CrateState[]): void {
    let found = 0;
    let waiting = 0;
    let reading = 0;
    let listing = false;
    for (const s of states) {
      if (s.status === 'error') continue;
      found += s.found ?? 0;
      waiting += s.waiting ?? 0;
      reading += s.reading;
      listing ||= s.status === 'scanning' && !!s.listing;
    }
    let text = '';
    let done = 1;
    if (listing) {
      text = found ? `Finding tracks · ${found}` : 'Finding tracks…';
      done = 0;
    } else if (waiting > 0) {
      text = `Filling crate · ${found - waiting}/${found}`;
      done = (found - waiting) / found;
    } else if (reading > 0) {
      text = `Reading BPM · ${reading} to go`;
      done = found ? (found - reading) / found : 0;
    }
    progress.hidden = !text;
    progress.dataset.phase = listing ? 'listing' : waiting > 0 ? 'filling' : 'bpm';
    progressText.textContent = text;
    progressBar.style.setProperty('--done', String(done));
    tagRow.hidden = tags.length === 0 && !text;
  }

  // ---- Crates card ----
  function disarm(): void {
    clearTimeout(disarmTimer);
    if (armedId === null) return;
    armedId = null;
    if (menuFor) renderList();
  }

  function renderList(): void {
    if (!menuFor) return;
    const menu = menuFor.menu;
    const focusedKey = listRows.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).dataset.key
      : undefined;
    listTitle.textContent = menu.title;
    const rows = menu.items.map((item, i) => {
      const row = h('li', 'dojo-crate-list-row');
      if (item.kind === 'heading') {
        row.className = 'dojo-crate-list-heading';
        row.textContent = item.label;
        return row;
      }
      if (item.kind === 'current') {
        row.classList.add('is-current');
        row.append(h('span', 'dojo-crate-list-name', item.label));
        return row;
      }
      if (item.kind === 'field') {
        fieldRow ??= fieldRowFor(item);
        return fieldRow;
      }
      if (item.kind === 'choice') {
        row.classList.add('is-choice');
        const b = h('button', 'dojo-crate-list-choice');
        b.type = 'button';
        b.dataset.key = `c${i}`;
        b.disabled = !!item.disabled;
        b.setAttribute('aria-pressed', String(!!item.checked));
        b.append(h('span', 'dojo-crate-list-check', item.checked ? '✓' : ''), h('span', 'dojo-crate-list-name', item.label));
        if (item.note) b.append(h('span', 'dojo-crate-list-note', item.note));
        b.addEventListener('click', () => {
          playBlip('press');
          setList(false);
          item.onPress();
        });
        row.append(b);
        return row;
      }
      const key = `r${i}\u0000${item.label}`;
      const armed = key === armedId;
      row.classList.toggle('is-armed', armed);
      const b = createButton({
        label: armed ? 'Remove?' : 'Remove',
        tool: 'crossfader',
        onPress: () => {
          if (key !== armedId) {
            armedId = key;
            clearTimeout(disarmTimer);
            disarmTimer = setTimeout(disarm, DISARM_MS);
            renderList();
            return;
          }
          clearTimeout(disarmTimer);
          armedId = null;
          item.onPress();
          showToast(`Removed ${item.label}.`, 'note');
          if (menuFor) {
            menuFor.menu = actions[menuFor.index].menu!();
            renderList();
          }
        },
      });
      b.el.classList.add('dojo-crate-list-remove');
      b.el.setAttribute('aria-label', `Remove crate ${item.label}`);
      b.el.dataset.key = key;
      row.append(h('span', 'dojo-crate-list-name', item.label), b.el);
      return row;
    });
    listRows.replaceChildren(...rows);
    // Rebuilding the rows must not drop a keyboard user's place between the two presses.
    if (focusedKey) listRows.querySelector<HTMLElement>(`[data-key="${CSS.escape(focusedKey)}"]`)?.focus({ preventScroll: true });
  }

  function fieldRowFor(item: Extract<CrateMenuItem, { kind: 'field' }>): HTMLElement {
    const row = h('li', 'dojo-crate-list-row is-field');
    const form = h('form', 'dojo-crate-list-form');
    const input = h('input', 'dojo-crate-list-input');
    input.type = 'text';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.dataset.key = 'field';
    input.setAttribute('aria-label', item.label);
    if (item.placeholder) input.placeholder = item.placeholder;
    const go = h('button', 'dojo-crate-list-go', item.submit);
    go.type = 'submit';
    const message = h('p', 'dojo-crate-list-message');
    message.setAttribute('role', 'status');
    message.hidden = true;
    form.append(input, go);
    row.append(h('span', 'dojo-crate-list-label', item.label), form, message);
    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      if (go.disabled || !input.value.trim()) return;
      playBlip('press');
      go.disabled = true;
      message.hidden = !item.busy;
      message.classList.remove('is-error');
      message.textContent = item.busy ?? '';
      void Promise.resolve()
        .then(() => item.onSubmit(input.value.trim()))
        .catch(() => 'Something went wrong. Try again.')
        .then((error) => {
          go.disabled = false;
          if (row !== fieldRow) return; // the menu closed meanwhile
          if (error === null) return setList(false);
          message.hidden = false;
          message.classList.add('is-error');
          message.textContent = error;
          input.focus({ preventScroll: true });
          input.select();
        });
    });
    return row;
  }

  function openMenu(index: number, button: HTMLElement): void {
    const menu = actions[index].menu?.();
    if (!menu) return;
    setList(false);
    menuFor = { index, button, menu };
    fieldRow = null;
    button.setAttribute('aria-expanded', 'true');
    button.setAttribute('aria-controls', crateList.id);
    renderList();
    crateList.hidden = false;
    crateList.classList.remove('is-shown');
    void crateList.offsetWidth; // restart the fade/lift
    crateList.classList.add('is-shown');
    playBlip('press');
    listRows.querySelector<HTMLElement>('input, button:not(:disabled)')?.focus({ preventScroll: true });
  }

  function setList(open: boolean): void {
    if (open) return; // menus open through openMenu
    disarm();
    if (crateList.hidden) return;
    crateList.hidden = true;
    menuFor?.button.setAttribute('aria-expanded', 'false');
    menuFor = null;
    fieldRow = null;
  }

  // ---- Layout ----
  function layout(): void {
    const isPulled = pulled !== null;
    if (isPulled) setList(false);
    el.classList.toggle('is-pulled', isPulled);
    el.classList.toggle('is-out', out);
    for (const c of albumLevel.cards) {
      const j = c.index - albumLevel.start;
      c.el.style.transform = cardTransform(c.index, j, thumb, pulled, side);
      c.el.classList.toggle('is-pulled', c.index === pulled);
      c.el.setAttribute('aria-selected', String(c.index === thumb));
    }
    if (entries[thumb]) stack.setAttribute('aria-activedescendant', `${uid}-card-${thumb}`);
    else stack.removeAttribute('aria-activedescendant');
    tagRow.classList.toggle('is-away', isPulled);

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
  const count = () => entries.length;

  function setThumb(n: number): void {
    if (pulled !== null || !count()) return;
    const next = clamp(n, 0, count() - 1);
    if (next === thumb) return;
    thumb = next;
    moved = true;
    if (windowStart(entries.length + ghosts, thumb) !== albumLevel.start) buildCards();
    refreshContent();
    layout();
  }

  /** Enter / click on the stack: pull the album under the thumb. */
  function activate(): void {
    if (pulled !== null) return;
    pull(thumb);
  }

  function pull(n: number): void {
    const e = entries[n];
    if (!e) return;
    clearTimeout(pullTimer);
    pulled = n;
    pulledId = entryId(e);
    thumb = n;
    moved = true;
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

  const scrubFraction = (ev: MouseEvent) => {
    const r = scrub.getBoundingClientRect();
    return (ev.clientY - r.top) / (r.height || 1);
  };
  // The pointer's height over the crate picks the album; only while it is over the crate.
  const scrubMove = (ev: PointerEvent) => {
    if (pulled !== null || !count()) return;
    setThumb(thumbForFraction(scrubFraction(ev), count()));
  };
  scrub.addEventListener('pointerenter', scrubMove);
  scrub.addEventListener('pointermove', scrubMove);
  // Leaving through the top or bottom lands on the end card a fast flick was heading for;
  // leaving through a side keeps what is showing.
  scrub.addEventListener('pointerleave', (ev) => {
    if (pulled !== null || !count()) return;
    const r = scrub.getBoundingClientRect();
    if (ev.clientY >= r.bottom || ev.clientY <= r.top) scrubMove(ev);
  });
  scrub.addEventListener(
    'wheel',
    (ev) => {
      ev.preventDefault();
      setThumb(thumb + (ev.deltaY > 0 ? -1 : 1));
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
    target instanceof Node && [stack, tagRow, scrub, note, crateList, actionRow, tapes, tapeHit, sleeve].some((n) => n.contains(target));

  function onDocPointerDown(ev: PointerEvent): void {
    if (!opened) return;
    if (menuFor && !(ev.target instanceof Node && (crateList.contains(ev.target) || menuFor.button.contains(ev.target)))) setList(false);
    if (inside(ev.target)) return;
    if (openerEl && ev.target instanceof Node && openerEl.contains(ev.target)) return;
    if (pulled !== null) putBack(false);
    else close();
  }

  // ---- Keyboard ----
  el.addEventListener('keydown', (ev) => {
    if (ev.defaultPrevented) return;
    // Typing in a menu's field (a pasted link) is not flipping through the crate.
    if (ev.target instanceof HTMLInputElement && ev.key !== 'Escape') return;
    const onTape = ev.target instanceof HTMLElement && ev.target.classList.contains('dojo-crate-tape');
    if (ev.key === 'Escape' && !crateList.hidden) {
      ev.preventDefault();
      const button = menuFor?.button;
      setList(false);
      button?.focus({ preventScroll: true });
      return;
    }
    if (ev.key === 'Escape' && onEscape) {
      ev.preventDefault();
      onEscape();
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
    const at = thumb;
    if (ev.key === 'ArrowUp' || ev.key === 'ArrowRight') {
      ev.preventDefault();
      setThumb(at + 1);
    } else if (ev.key === 'ArrowDown' || ev.key === 'ArrowLeft') {
      ev.preventDefault();
      setThumb(at - 1);
    } else if ((ev.key === 'Enter' || ev.key === ' ') && ev.target === stack) {
      ev.preventDefault();
      activate();
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      close();
    }
  });

  // ---- Fit ----
  function fit(): void {
    el.style.setProperty('--crate-scale', String(stageScale(window.innerWidth, window.innerHeight)));
  }

  // ---- Public ----
  function setSources(list: CrateSource[]): void {
    for (const u of unsubscribes) u();
    // A different set of crates starts at the front of the stack.
    if (list.map((s) => s.id).join('\u0000') !== sources.map((s) => s.id).join('\u0000')) {
      thumb = 0;
      pulled = null;
      pulledId = null;
      out = false;
    }
    sources = [...list];
    moved = false;
    seen.clear();
    seenAny = false;
    lastDrop = -Infinity;
    unsubscribes = sources.map((s) => s.subscribe(render));
    albumsBuilt = '\u0000stale'; // differs from any real key, so the cards rebuild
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
    albumsBuilt = '\u0000stale';
    render();
    stack.focus({ preventScroll: true });
    // A mouse press focuses its button after pointerdown (where controls fire), so take focus again after it.
    setTimeout(() => {
      if (opened && !el.contains(document.activeElement)) stack.focus({ preventScroll: true });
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
    show(sourceId, opener) {
      if (!opened) open(opener);
      if (pulled !== null) {
        clearTimeout(pullTimer);
        pulled = null;
        pulledId = null;
        out = false;
        buildTapes();
      }
      const i = entries.findIndex((e) => e.source.id === sourceId);
      if (i >= 0) setThumb(i);
      layout();
    },
    refresh: render,
    say: (text) => showToast(text, 'note'),
    openMenu(label) {
      const i = actions.findIndex((a) => a.label === label);
      if (i < 0 || !actions[i].menu) return;
      if (!opened) open();
      openMenu(i, actionButtons[i]);
    },
    destroy() {
      close();
      for (const u of unsubscribes) u();
      unsubscribes = [];
      clearTimeout(toastTimer);
      clearTimeout(disarmTimer);
      for (const url of coverUrls.values()) URL.revokeObjectURL(url);
      coverUrls.clear();
      root.remove();
    },
  };
}
