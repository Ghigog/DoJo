import type { Album, AlbumTrack } from '../../library/albums';
import { albumChip, trackChip, type Chip } from '../../library/bpm-chip';
import type { CrateState, LibraryCrate } from '../../library/library';
import { createButton } from '../controls';
import { playBlip } from '../ui-sounds';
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
  let entries: Entry[] = [];
  let entryKey = '';
  let thumb = 0;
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
  const coverUrls = new Map<string, string>();

  // ---- Stage ----
  const root = h('div', 'dojo-crate-root');
  const el = h('div', 'dojo-crate');
  el.dataset.side = side;
  el.hidden = true;
  el.style.setProperty('--crate-stage-w', `${STAGE_W}px`);
  el.style.setProperty('--crate-stage-h', `${STAGE_H}px`);

  const stack = h('div', 'dojo-crate-stack');
  stack.id = `${uid}-stack`;
  stack.tabIndex = 0;
  stack.setAttribute('role', 'listbox');
  stack.style.left = `${crateLeft(side)}px`;
  stack.style.top = `${CRATE_TOP}px`;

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

  el.append(stack, scrub, note, crateList, actionRow, tapes, tapeHit, sleeve);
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
  let cardEls: { el: HTMLElement; chip: HTMLElement; index: number }[] = [];
  let drawnStart = -1;

  function cardLabel(e: Entry, chip: Chip): string {
    return `${e.album.artist}, ${e.album.title}, ${e.album.tracks.length} tracks, ${chip.label}`;
  }

  function buildCards(): void {
    const start = windowStart(entries.length, thumb);
    drawnStart = start;
    const end = Math.min(entries.length, start + CARD_WINDOW);
    cardEls = [];
    const nodes: HTMLElement[] = [];
    // Back to front, so the front card is last in paint order too.
    for (let i = end - 1; i >= start; i--) {
      const card = h('div', 'dojo-crate-card dojo-crate-face');
      card.id = `${uid}-card-${i}`;
      card.setAttribute('role', 'option');
      const chip = fillFace(card, entries[i].album, false);
      const index = i;
      card.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (pulled === null) pull(index);
      });
      cardEls.push({ el: card, chip, index });
      nodes.push(card);
    }
    stack.replaceChildren(...nodes);
  }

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

  function refreshContent(): void {
    const { states, list } = collect();
    const key = list.map((e) => `${e.source.id}\u0000${e.album.id}\u0000${e.album.tracks.length}`).join('\u0001');
    const prevThumbId = entries[thumb]?.album.id;
    entries = list;
    if (prevThumbId) {
      const found = entries.findIndex((e) => e.album.id === prevThumbId);
      if (found >= 0) thumb = found;
    }
    thumb = clamp(thumb, 0, Math.max(0, entries.length - 1));
    if (pulledId !== null) {
      const found = entries.findIndex((e) => e.album.id === pulledId);
      if (found < 0) {
        pulled = null;
        pulledId = null;
        out = false;
      } else pulled = found;
    }
    if (key !== entryKey || windowStart(entries.length, thumb) !== drawnStart) {
      entryKey = key;
      buildCards();
      buildTapes();
    } else if (pulled !== null && tapeEls.length === 0) {
      buildTapes();
    }

    const peer = getPeerBpm();
    for (const c of cardEls) {
      const e = entries[c.index];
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

    if (cratesButton) cratesButton.hidden = sources.length === 0;
    if (!sources.length) setList(false);
    else if (!crateList.hidden) renderList();

    // Status note when there is nothing to flick through.
    const scanning = states.some((s) => s.status === 'scanning');
    const errors = states.filter((s) => s.status === 'error').map((s) => s.error ?? '');
    const empty = entries.length === 0;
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
    stack.setAttribute(
      'aria-label',
      `Crate for deck ${side}: ${entries.length} albums. Arrow keys flip through, Enter pulls one out, Escape closes.`,
    );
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
    for (const c of cardEls) {
      const j = c.index - drawnStart;
      c.el.style.transform = cardTransform(c.index, j, thumb, pulled, side);
      c.el.classList.toggle('is-pulled', c.index === pulled);
      c.el.setAttribute('aria-selected', String(c.index === thumb));
    }
    if (entries[thumb]) stack.setAttribute('aria-activedescendant', `${uid}-card-${thumb}`);
    else stack.removeAttribute('aria-activedescendant');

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
  function setThumb(n: number): void {
    if (pulled !== null || !entries.length) return;
    const next = clamp(n, 0, entries.length - 1);
    if (next === thumb) return;
    thumb = next;
    if (windowStart(entries.length, thumb) !== drawnStart) buildCards();
    refreshContent();
    layout();
  }

  function pull(n: number): void {
    const e = entries[n];
    if (!e) return;
    clearTimeout(pullTimer);
    pulled = n;
    pulledId = e.album.id;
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
    setThumb(thumbForFraction((ev.clientY - r.top) / (r.height || 1), entries.length));
  });
  // A fast flick can leave the box before the last move lands on the end card.
  scrub.addEventListener('pointerleave', (ev) => {
    if (pulled !== null || !entries.length) return;
    const r = scrub.getBoundingClientRect();
    if (ev.clientY >= r.bottom) setThumb(0);
    else if (ev.clientY <= r.top) setThumb(entries.length - 1);
  });
  scrub.addEventListener(
    'wheel',
    (ev) => {
      ev.preventDefault();
      setThumb(thumb + (ev.deltaY > 0 ? -1 : 1));
    },
    { passive: false },
  );
  scrub.addEventListener('click', () => {
    if (pulled === null) pull(thumb);
  });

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
    target instanceof Node && [stack, scrub, note, crateList, actionRow, tapes, tapeHit, sleeve].some((n) => n.contains(target));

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
    if (ev.key === 'ArrowUp' || ev.key === 'ArrowRight') {
      ev.preventDefault();
      setThumb(thumb + 1);
    } else if (ev.key === 'ArrowDown' || ev.key === 'ArrowLeft') {
      ev.preventDefault();
      setThumb(thumb - 1);
    } else if ((ev.key === 'Enter' || ev.key === ' ') && ev.target === stack) {
      ev.preventDefault();
      pull(thumb);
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
    sources = [...list];
    unsubscribes = sources.map((s) => s.subscribe(render));
    entryKey = '\u0000stale'; // differs from the key of an empty list, so the cards rebuild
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
    entryKey = '';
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
    buildTapes();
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
      for (const url of coverUrls.values()) URL.revokeObjectURL(url);
      coverUrls.clear();
      root.remove();
    },
  };
}
