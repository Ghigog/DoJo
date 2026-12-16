import type { DeckPlayer, DeckState } from '../../audio/deck/deck';
import { analyseBeat, nearestBeat, rawSyncPercent, syncTempoPercent, type BeatGrid } from '../../audio/beat/beat';
import { analyseKey as defaultAnalyseKey } from '../../audio/key/key';
import { MAX_TEMPO_PERCENT } from '../../audio/deck/tempo';
import { SourceError } from '../../cloud/source';
import { createButton, createSlider } from '../controls';
import { keyCap } from '../key-hints/key-hints';
import { playBlip } from '../ui-sounds';
import { createDisc } from '../disc/disc';
import { lookForName, type DiscLook } from '../disc/look';
import { computePeaksSliced } from '../waveform/peaks';
import { createWaveform } from '../waveform/waveform';
import type { DeckFx } from '../../audio/fx/fx';
import { createFxPad, type FxPad } from '../fx/fx-pad';
import { createFxButton } from '../fx/fx-button';
import './deck.css';

export interface DeckOptions {
  id: 'A' | 'B';
  player: DeckPlayer;
  /** Called on pointerdown anywhere in the deck, so the app can make it the active deck. */
  onActivate?: () => void;
  /** When set, the zone shows a 'From cloud' button that calls this (the app opens the source sheet). */
  onFromCloud?: () => void;
  /**
   * When set, the deck bar (track name and a small browse arrow, beside the BPM) is the
   * Browse button and calls this (the app opens the crate), replacing 'Choose a track' and
   * 'From cloud'. Dropping a file still loads it directly.
   */
  onBrowse?: () => void;
  /** Finds a track's BPM (or BPM and first beat); defaults to web-audio-beat-detector. */
  analyse?: (buffer: AudioBuffer) => Promise<number | BeatGrid | null>;
  /** Called whenever Sync (the button or its key) sets this deck's tempo. */
  onSync?: () => void;
  /** Whether Sync may be used now (a battle hands out one each); always when absent. `refreshSync` redraws it. */
  canSync?: () => boolean;
  /** Called when the DJ moves this deck's tempo slider by hand (not Sync, not the nudge). */
  onTempo?: () => void;
  /** Finds a track's key as a Camelot code ("8A"); defaults to the chroma key finder. */
  analyseKey?: (buffer: AudioBuffer) => Promise<string | null>;
  /** When set, the FX pad (XY pad, effect buttons, Wet, Bypass) sits under the tempo slider. */
  fx?: DeckFx;
  /**
   * Seconds from the audio clock to the speakers. While playing, the waveform and the record show the track
   * this much behind, where it's heard, so the playhead crosses a beat line as the beat sounds (the trick
   * engine judges cuts at the heard position too).
   */
  latency?: () => number;
  /**
   * The beatmatch view (`src/ui/match-view/`): it takes over the deck bar while the record is pushed or scratched,
   * or the deck is nudged. The deck puts its diagrams in the bar and its readout over the letter badge, and says when
   * hands are on.
   */
  match?: { el: HTMLElement; badge: HTMLElement; setHands(on: boolean): void };
}

/** What a deck needs to know about the other deck to sync to it. */
/** The record's colours for a load: the sleeve's, or art still being read (null: use the track's name). */
export type LookSource = DiscLook | Promise<DiscLook | null> | null;

export interface SyncPeer {
  getBpm(): number | null;
  getTempoPercent(): number;
  onChange(listener: () => void): () => void;
}

export const ERROR_TEXT = "Couldn't read that file. Try an MP3, WAV or OGG.";
export const NO_PEER_BPM_TEXT = "Load a track with a BPM on the other deck to sync.";
export const TOO_FAR_TEXT = 'Tracks are too far apart in tempo to sync.';
export const OFFLINE_TEXT = 'Offline';
export const fetchingText = (source: string, percent: number | null) =>
  `Fetching from ${source}...${percent === null ? '' : ` ${percent}%`}`;
export const unreachableText = (source: string) =>
  `Can't reach ${source}. Your local files still work.`;
const PEAK_BUCKETS = 1200;
/** Peaks per second of track for the zoomed waveform shown while scratching. */
const DETAIL_PER_SECOND = 400;
/** How long the waveform stays zoomed in after letting go of the record, to see where it landed. */
const ZOOM_LINGER_MS = 1200;

export function formatTime(seconds: number): string {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function formatTempo(percent: number): string {
  const v = Math.round(percent * 10) / 10;
  return `${v > 0 ? '+' : ''}${v.toFixed(1)}%`;
}

/** What Cue does, in plain words: the Cue button's screen-reader description. */
export const CUE_HELP =
  'Set cue (S): marks the nearest beat as the cue point. It never plays or pauses.';
/** The To cue button's screen-reader description: clicking it jumps back to the cue point. */
export const JUMP_HELP = 'Jump to cue (X): back to the cue point, still playing or paused.';

/** A curved arrow back to a flag: jump to the cue point. */
const JUMP_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 19v-6a5 5 0 0 0-5-5H5" fill="none" stroke="currentColor" stroke-width="3"/><path d="M9 3.5L4.5 8 9 12.5" fill="none" stroke="currentColor" stroke-width="3"/></svg>';
const PLAY_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16l13-8z" fill="currentColor"/></svg>';
const PAUSE_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="4" width="5" height="16" fill="currentColor"/><rect x="14" y="4" width="5" height="16" fill="currentColor"/></svg>';
/** The deck bar's small browse arrow. */
const BROWSE_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9l7 7 7-7" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="square"/></svg>';
const DROP_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v14M5 11l7 7 7-7M4 21h16" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="square"/></svg>';

function text(tag: string, className: string, content: string): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = content;
  return node;
}

export const NUDGE_PERCENT = 3;

/** The tempo heard while a nudge is held: the slider's tempo bent by NUDGE_PERCENT more. */
export function nudgedTempo(tempoPercent: number, direction: -1 | 0 | 1): number {
  return ((1 + tempoPercent / 100) * (1 + (direction * NUDGE_PERCENT) / 100) - 1) * 100;
}

export const BROWSE_TEXT = 'Browse';

/** Time left under which the deck's time remaining turns red, as on a club deck. */
export const ENDING_SECONDS = 30;

export function createDeck({
  id,
  player,
  onActivate,
  onFromCloud,
  onBrowse,
  onSync,
  canSync: syncAllowed,
  onTempo,
  analyse = analyseBeat,
  analyseKey = defaultAnalyseKey,
  fx,
  latency,
  match,
}: DeckOptions) {
  const el = document.createElement('section');
  el.className = 'panel dojo-deck';
  el.setAttribute('aria-label', `Deck ${id}`);
  el.dataset.deck = id;
  el.addEventListener('pointerdown', () => onActivate?.());

  let fileName = '';
  let peaksFor: AudioBuffer | null = null;
  let frame = 0;
  let bpm: number | null = null;
  /** The first beat of the loaded track, in seconds of track (0 when the analyser gave none). */
  let beatOffset = 0;
  let bpmFor: AudioBuffer | null = null;
  // True once the loaded track's BPM read has finished (found or not): no 'No BPM' note before that.
  let bpmRead = false;
  /** Camelot key of the loaded track, once found. */
  let musicKey: string | null = null;
  let tempoPercent = 0;
  let peer: SyncPeer | null = null;
  let unsubscribePeer = () => {};
  let tooFar = false;
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());

  // Bar: deck letter, track name, BPM
  const title = text('h2', 'dojo-deck-title', id);
  const track = text('span', 'dojo-deck-track', '');
  const meta = document.createElement('div');
  meta.className = 'dojo-deck-meta';
  meta.append(track);
  const bpmValue = text('span', 'dojo-deck-bpm-value', '–');
  const bpmUnit = text('span', 'dojo-deck-bpm-unit', ' BPM');
  const bpmReadout = document.createElement('output');
  bpmReadout.className = 'dojo-deck-bpm';
  bpmReadout.append(bpmValue, bpmUnit);
  const header = document.createElement('div');
  header.className = 'panel-bar dojo-deck-header';
  // With a crate, the bar's name area is the Browse button, its arrow beside the BPM.
  const browse = onBrowse ? document.createElement('button') : null;
  if (browse && onBrowse) {
    browse.type = 'button';
    browse.className = 'dojo-deck-meta dojo-deck-browse dojo-deck-pick';
    browse.setAttribute('aria-label', `Browse tracks for deck ${id}`);
    const browseArrow = document.createElement('span');
    browseArrow.className = 'dojo-deck-browse-arrow';
    browseArrow.setAttribute('aria-hidden', 'true');
    browseArrow.innerHTML = BROWSE_ICON;
    browse.append(track, browseArrow);
    browse.addEventListener('click', () => {
      playBlip('press');
      onBrowse();
    });
    el.classList.add('has-browse');
  }
  header.append(title, browse ?? meta, bpmReadout);
  if (match) {
    header.append(match.el);
    title.append(match.badge);
  }
  // ← selects deck A, → deck B: shown on both badges, selected or not.
  title.append(keyCap(id === 'A' ? '←' : '→', { always: true }));
  title.dataset.coach = `${id}:badge`;

  // Picker
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'audio/*';
  input.hidden = true;
  input.setAttribute('aria-label', `Choose a track for deck ${id}`);
  const pick = document.createElement('button');
  pick.type = 'button';
  pick.className = `dojo-control dojo-button is-ghost${onBrowse ? '' : ' dojo-deck-pick'}`;
  pick.dataset.tool = 'cue';
  pick.append(text('span', 'dojo-button-label', 'Choose a track'));
  pick.addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    input.value = ''; // allow choosing the same file again
    if (file) void loadFile(file);
  });

  // From cloud: ghost button next to 'Choose a track'; 'Offline' and disabled without a connection.
  const cloud = document.createElement('button');
  cloud.type = 'button';
  cloud.className = 'dojo-control dojo-button is-ghost dojo-deck-cloud';
  cloud.dataset.tool = 'tempo';
  const cloudLabel = text('span', 'dojo-button-label', 'From cloud');
  cloud.append(cloudLabel);
  cloud.hidden = !onFromCloud || !!onBrowse;
  cloud.addEventListener('click', () => onFromCloud?.());
  const renderOnline = () => {
    const online = navigator.onLine !== false;
    cloud.disabled = !online;
    cloudLabel.textContent = online ? 'From cloud' : OFFLINE_TEXT;
  };
  renderOnline();
  window.addEventListener('online', renderOnline);
  window.addEventListener('offline', renderOnline);
  el.classList.toggle('has-cloud', !!onFromCloud && !onBrowse);

  // Drop zone (empty / error message)
  const message = document.createElement('p');
  message.className = 'dojo-deck-message';
  message.setAttribute('role', 'status');
  const arrow = document.createElement('span');
  arrow.className = 'dojo-deck-arrow';
  arrow.setAttribute('aria-hidden', 'true');
  arrow.innerHTML = DROP_ICON;
  const zone = document.createElement('div');
  zone.className = 'dojo-deck-zone';
  // Browse / pick buttons travel together: centred in the zone, or up in the deck bar (loaded, and always on phones).
  const actions = document.createElement('div');
  actions.className = 'dojo-deck-actions';
  actions.append(pick, cloud);
  actions.hidden = !!onBrowse;
  zone.append(arrow, message, actions, input);
  // Empty (or failed): a click anywhere in the drop zone browses, like the deck bar's Browse button.
  zone.addEventListener('click', (e) => {
    if (player.state !== 'empty' && player.state !== 'error') return;
    if (e.target instanceof Element && e.target.closest('button, input')) return;
    if (onBrowse) {
      playBlip('press');
      onBrowse();
    } else input.click();
  });

  // Remote download status: the current track keeps playing while this shows.
  const remoteText = text('p', 'dojo-deck-remote-text', '');
  const retry = createButton({ label: 'Retry', tool: 'tempo', onPress: () => void startRemote() });
  retry.el.classList.add('is-ghost');
  retry.el.hidden = true;
  const remote = document.createElement('div');
  remote.className = 'dojo-deck-remote';
  remote.setAttribute('role', 'status');
  remote.hidden = true;
  remote.append(remoteText, retry.el);

  // Waveform
  const waveform = createWaveform({
    label: `Deck ${id} waveform`,
    onSeek(seconds) {
      player.seek(seconds);
      sync();
    },
  });
  const loadingText = text('p', 'dojo-deck-loading', 'Reading your track…');
  loadingText.setAttribute('role', 'status');
  const stage = document.createElement('div');
  stage.className = 'dojo-deck-stage';
  stage.append(waveform.el, loadingText);
  let unzoom: ReturnType<typeof setTimeout> | undefined;
  // Disc: scrolling over it or dragging it round scratches the track; the waveform and disc follow the scratch.
  const disc = createDisc({
    label: `Deck ${id} disc`,
    onScratch(delta) {
      clearTimeout(unzoom);
      waveform.setZoomed(true);
      player.scratch(delta);
      match?.setHands(true);
      sync();
      if (!frame) frame = requestAnimationFrame(tick);
    },
    onScratchEnd(ago) {
      clearTimeout(unzoom);
      unzoom = setTimeout(() => waveform.setZoomed(false), ZOOM_LINGER_MS);
      player.endScratch(ago);
      match?.setHands(false);
      sync();
    },
    // Two-finger scroll on a playing record pushes it on or holds it back, the motor still turning (no zoom: the
    // track plays on at tempo).
    onPush(delta) {
      player.push(delta);
      match?.setHands(true);
      sync();
      if (!frame) frame = requestAnimationFrame(tick);
    },
    onPushEnd() {
      player.endPush();
      match?.setHands(false);
      sync();
    },
  });
  disc.el.dataset.coach = `${id}:disc`;
  const platter = document.createElement('div');
  platter.className = 'dojo-deck-platter';
  platter.append(stage, disc.el);
  const elapsed = text('span', 'dojo-deck-elapsed', '');
  // Time left is what a DJ watches (run out and the room goes quiet), so it is the big one; red in the last 30 s.
  const remaining = text('span', 'dojo-deck-remaining', '');
  const time = document.createElement('div');
  time.className = 'dojo-deck-time';
  time.append(elapsed, remaining);

  // Transport
  const play = createButton({
    label: 'Play',
    icon: '▶',
    tool: 'cue',
    onPress: () => (player.state === 'playing' ? player.pause() : player.play()),
  });
  play.el.classList.add('dojo-deck-play', 'is-round');
  play.el.dataset.coach = `${id}:play`;
  play.el.append(keyCap('Space', { corner: true }));
  const cue = createButton({
    label: 'Cue',
    tool: 'cue',
    onPress: () => {
      // Quantize: snap to the nearest beat once the grid is known, so cueing works by eye.
      player.setCue(bpm ? nearestBeat(player.getPosition(), { bpm, offset: beatOffset }, player.getDuration()) : undefined);
      sync(); // paused, nothing else redraws the cue line and readout
    },
  });
  cue.el.classList.add('dojo-deck-cue');
  cue.el.dataset.coach = `${id}:cue`;

  // Jump to cue: a paper block beside Cue that shows where it goes back to.
  const jump = document.createElement('button');
  jump.type = 'button';
  jump.className = 'dojo-control dojo-button dojo-deck-jump';
  jump.dataset.tool = 'cue';
  jump.setAttribute('aria-description', JUMP_HELP);
  jump.setAttribute('aria-label', 'Jump to cue');
  jump.dataset.coach = `${id}:to-cue`;
  const jumpIcon = document.createElement('span');
  jumpIcon.className = 'dojo-deck-jump-icon';
  jumpIcon.setAttribute('aria-hidden', 'true');
  jumpIcon.innerHTML = JUMP_ICON;
  const jumpText = document.createElement('span');
  jumpText.className = 'dojo-deck-jump-text';
  const jumpLabel = text('span', 'dojo-deck-jump-label', 'To cue');
  const cueTime = text('span', 'dojo-deck-cue-time', '0:00');
  jumpText.append(jumpLabel, cueTime);
  jump.append(jumpIcon, jumpText, keyCap('X', { corner: true }));
  jump.addEventListener('mousedown', (e) => e.preventDefault()); // keep Space for Play / pause
  jump.addEventListener('click', () => jumpToCue());
  cue.el.setAttribute('aria-description', CUE_HELP);
  cue.el.append(keyCap('S', { corner: true }));

  // Tempo
  const tempoReadout = text('output', 'dojo-deck-tempo-value', formatTempo(0));
  tempoReadout.setAttribute('aria-hidden', 'true');
  const applyTempo = (percent: number) => {
    player.setTempo(percent);
    tempoReadout.textContent = formatTempo(percent);
    tempoPercent = percent;
    tooFar = false;
    renderSync();
    notify();
  };
  const tempo = createSlider({
    label: `Deck ${id} tempo`,
    orientation: 'horizontal',
    tool: 'tempo',
    min: -MAX_TEMPO_PERCENT,
    max: MAX_TEMPO_PERCENT,
    step: 0.1,
    ticks: 9,
    value: 0,
    defaultValue: 0,
    format: formatTempo,
    onInput: (percent) => {
      applyTempo(percent);
      onTempo?.();
    },
  });
  const tempoHead = document.createElement('div');
  tempoHead.className = 'dojo-deck-tempo-head';
  // Hold , or . to nudge slower / faster, or press and hold their caps (always shown, on both decks).
  const nudgeKeys = document.createElement('span');
  nudgeKeys.className = 'dojo-deck-nudge-keys';
  nudgeKeys.dataset.coach = `${id}:nudge`;
  const nudgeSlower = nudgeButton(',', -1, 'slower');
  const nudgeFaster = nudgeButton('.', 1, 'faster');
  nudgeKeys.append(nudgeSlower, nudgeFaster);
  tempoHead.append(nudgeKeys, tempoReadout);
  const scale = document.createElement('div');
  scale.className = 'dojo-deck-tempo-scale';
  scale.setAttribute('aria-hidden', 'true');
  for (const mark of [`−${MAX_TEMPO_PERCENT}`, '0', `+${MAX_TEMPO_PERCENT}`]) scale.append(text('span', '', mark));
  const tempoRow = document.createElement('div');
  tempoRow.className = 'dojo-deck-tempo';
  tempoRow.dataset.coach = `${id}:tempo`;
  tempoRow.append(tempoHead, tempo.el, scale);

  // Beat sync
  const syncButton = createButton({
    label: 'Sync',
    tool: 'tempo',
    onPress: () => syncToPeer(),
  });

  /** Matches this deck's tempo to the other deck's; false when either has no BPM. */
  function syncToPeer(): boolean {
    const own = bpm;
    const other = peer?.getBpm() ?? null;
    if (!own || !other || !peer || (syncAllowed && !syncAllowed())) return false;
    const args = [own, other, peer.getTempoPercent()] as const;
    const target = Math.round(syncTempoPercent(...args) * 10) / 10;
    tempo.setValue(target);
    applyTempo(target);
    tooFar = Math.abs(rawSyncPercent(...args)) > MAX_TEMPO_PERCENT;
    renderSync();
    onSync?.();
    return true;
  }
  syncButton.el.setAttribute('aria-label', `Sync deck ${id} to the other deck`);
  syncButton.el.classList.add('is-ghost');
  syncButton.el.dataset.coach = `${id}:sync`;
  const target = text('span', 'dojo-deck-sync-target', `→ ${id === 'A' ? 'B' : 'A'}`);
  target.setAttribute('aria-hidden', 'true');
  syncButton.el.append(target, keyCap('-', { corner: true }));
  const syncNote = text('p', 'dojo-deck-sync-note', '');
  syncNote.setAttribute('role', 'status');
  const syncRow = document.createElement('div');
  syncRow.className = 'dojo-deck-sync';
  syncRow.append(syncButton.el);

  const transport = document.createElement('div');
  transport.className = 'dojo-deck-transport';
  transport.append(play.el, cue.el, jump);
  tempoHead.append(syncRow);

  const body = document.createElement('div');
  body.className = 'dojo-deck-body';
  body.append(platter, zone, time, transport, syncNote, tempoRow);

  // FX pad under the tempo slider. Echo follows the tempo the deck plays at.
  const playingBpm = () => (bpm ? bpm * (1 + tempoPercent / 100) : null);
  const fxPad: FxPad | null = fx ? createFxPad({ deck: id, fx, getBpm: playingBpm }) : null;
  // The lesson strip: where the FX pad is while a lesson runs (the app fills it with the coach or the lesson's
  // progress, and hides the pad with data-lesson-strip on the root).
  const lessonSlot = document.createElement('div');
  lessonSlot.className = 'dojo-deck-lesson';
  if (fxPad) {
    body.append(fxPad.el, lessonSlot);
    // Phones: no room for the pad, so an FX button opens it over the deck (tap) or throws the
    // effect from a floating grid (press and hold). Hidden where the pad shows.
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'dojo-deck-fx-close';
    close.textContent = '×';
    close.setAttribute('aria-label', `Close deck ${id} effects`);
    fxPad.el.prepend(close);
    const setFxOpen = (open: boolean) => {
      el.toggleAttribute('data-fx-open', open);
      fxButton.setOpen(open);
    };
    const fxButton = createFxButton({
      deck: id,
      pad: fxPad,
      onTap: () => {
        playBlip('press');
        setFxOpen(!el.hasAttribute('data-fx-open'));
      },
    });
    close.addEventListener('click', () => setFxOpen(false));
    // Esc, or a tap anywhere outside the deck, closes it.
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !e.defaultPrevented && el.hasAttribute('data-fx-open')) setFxOpen(false);
    });
    document.addEventListener('pointerdown', (e) => {
      if (el.hasAttribute('data-fx-open') && e.target instanceof Node && !el.contains(e.target)) setFxOpen(false);
    });
    body.insertBefore(fxButton.el, tempoRow);
  }

  // The fetch status floats just under the deck bar, over the deck, so it never moves a control.
  header.append(remote);
  el.append(header, body);

  function renderSync() {
    if (fx) {
      fx.setBpm(playingBpm());
      fxPad?.refresh();
    }
    bpmValue.textContent = bpm ? String(Math.round(bpm * (1 + tempoPercent / 100))) : '–';
    bpmUnit.textContent = musicKey ? ` BPM · ${musicKey}` : ' BPM';
    const canSync = !!bpm && !!peer?.getBpm() && (!syncAllowed || syncAllowed());
    syncButton.setDisabled(!canSync);
    const noBpm = !bpm && bpmRead ? 'No BPM found for this track.' : '';
    // Only screen readers hear why Sync waits for the other deck; on screen the disabled button says it.
    const reason = noBpm || (bpm && !peer?.getBpm() ? NO_PEER_BPM_TEXT : '');
    // Out of reach: the tempo number turns red instead of a note that pushes the slider down.
    syncNote.textContent = noBpm;
    tempoReadout.classList.toggle('is-warn', tooFar);
    if (tooFar) tempoReadout.setAttribute('aria-description', TOO_FAR_TEXT);
    else tempoReadout.removeAttribute('aria-description');
    if (reason && !canSync) syncButton.el.setAttribute('aria-description', reason);
    else syncButton.el.removeAttribute('aria-description');
  }

  function detectBpm(buffer: AudioBuffer | null) {
    if (buffer === bpmFor) return;
    bpmFor = buffer;
    bpm = null;
    bpmRead = false;
    beatOffset = 0;
    waveform.setBeats(null);
    musicKey = null;
    tooFar = false;
    renderSync();
    notify();
    if (!buffer) return;
    void analyse(buffer)
      .then((found) => {
        if (bpmFor !== buffer) return; // a newer track replaced it
        bpm = typeof found === 'number' ? found : (found?.bpm ?? null);
        bpmRead = true;
        beatOffset = typeof found === 'number' || !found ? 0 : found.offset;
        waveform.setBeats(bpm ? { bpm, offset: beatOffset } : null);
        // No auto-sync: a new track plays at its own speed until the DJ matches it, by Sync or by ear (Marsta!).
        renderSync();
        notify();
        // The key after the BPM: Sync needs the BPM first.
        return analyseKey(buffer);
      })
      .then((key) => {
        if (bpmFor !== buffer || key === undefined) return;
        musicKey = key;
        renderSync();
        notify();
      });
  }

  let pending: AbortController | null = null;
  let remoteJob: {
    name: string;
    download: (onProgress: (loaded: number, total: number | null) => void, signal: AbortSignal) => Promise<Blob>;
    source: string;
    look?: LookSource;
  } | null = null;

  function cancelRemote() {
    pending?.abort();
    pending = null;
    remoteJob = null;
    remote.hidden = true;
  }

  async function startRemote() {
    const job = remoteJob;
    if (!job) return;
    pending?.abort();
    const ctl = new AbortController();
    pending = ctl;
    const show = (percent: number | null) => {
      remoteText.textContent = fetchingText(job.source, percent);
    };
    remote.classList.remove('is-error');
    retry.el.hidden = true;
    remote.hidden = false;
    show(null);
    let blob: Blob;
    try {
      blob = await job.download((loaded, total) => {
        if (pending !== ctl || !total) return;
        show(Math.min(100, Math.floor((loaded / total) * 100)));
      }, ctl.signal);
    } catch (err) {
      if (pending !== ctl) return; // superseded: the newer pick owns the status
      // A source's own reason (YouTube's sign-in check, a deleted video) says what to do; else the generic text.
      remoteText.textContent = err instanceof SourceError && err.message ? err.message : unreachableText(job.source);
      remote.classList.add('is-error');
      retry.el.hidden = false;
      return;
    }
    if (pending !== ctl) return;
    pending = null;
    remoteJob = null;
    remote.hidden = true;
    await loadFile(new File([blob], job.name), job.look, true);
  }

  /** Each load's turn: a newer load supersedes an older one's record swap. */
  let loadTurn = 0;

  async function loadFile(file: File, look?: LookSource, fromRemote = false) {
    if (!fromRemote) cancelRemote();
    fileName = file.name;
    const turn = ++loadTurn;
    await player.load(file);
    if (turn !== loadTurn || (player.state !== 'ready' && player.state !== 'playing')) return;
    // The new track's record, in its sleeve's colours, takes the old one's place.
    const sleeve = await Promise.resolve(look).catch(() => null);
    if (turn !== loadTurn) return;
    disc.swap(sleeve ?? lookForName(file.name.replace(/\.[a-z0-9]{2,4}$/i, '')));
  }

  /** Back to the cue point, playing or paused as before; the readout flashes. */
  function jumpToCue() {
    if (cue.el.disabled) return;
    jump.classList.add('is-pressed');
    setTimeout(() => jump.classList.remove('is-pressed'), 120);
    playBlip('press');
    player.jumpToCue();
    sync();
  }

  function setPlayIcon(playing: boolean) {
    play.el.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    play.el.querySelector('.dojo-button-icon')!.innerHTML = playing ? PAUSE_ICON : PLAY_ICON;
  }

  function sync() {
    const made = player.getPosition();
    const behind = player.state === 'playing' && !disc.el.classList.contains('is-dragging') ? (latency?.() ?? 0) * (1 + tempoPercent / 100) : 0;
    const position = Math.max(0, made - behind);
    waveform.setProgress(position);
    waveform.setCue(player.getCuePoint());
    elapsed.textContent = formatTime(position);
    cueTime.textContent = formatTime(player.getCuePoint());
    const left = player.getDuration() - position;
    remaining.textContent = `−${formatTime(left)}`;
    remaining.toggleAttribute('data-ending', player.getDuration() > 0 && left <= ENDING_SECONDS);
    disc.setPosition(position);
    disc.setPlaying(player.state === 'playing');
    waveform.setPlaying(player.state === 'playing');
  }

  const discHeld = () => disc.el.classList.contains('is-dragging');

  function tick() {
    sync();
    // Keep following while playing, and while the disc is held (a paused deck being scratched).
    const following = player.state === 'playing' || discHeld();
    frame = following ? requestAnimationFrame(tick) : 0;
  }

  function render() {
    const state: DeckState = player.state;
    el.dataset.state = state;
    const loaded = state === 'ready' || state === 'playing';

    waveform.setState(state === 'loading' ? 'loading' : loaded ? 'ready' : 'empty');
    if (loaded) {
      const buffer = player.getBuffer();
      if (buffer && buffer !== peaksFor) {
        peaksFor = buffer;
        const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
          buffer.getChannelData(i),
        );
        // A slice at a time: done in one go it holds the main thread ~200 ms on a long track,
        // and the other deck's audio, filled on the main thread, would skip.
        waveform.setPeaks(new Float32Array(0), buffer.duration);
        void computePeaksSliced(channels, PEAK_BUCKETS)
          .then((peaks) => {
            if (peaksFor !== buffer) return null;
            waveform.setPeaks(peaks, buffer.duration);
            // Then the finer peaks the zoomed view draws while scratching, also a slice at a time.
            return computePeaksSliced(channels, Math.ceil(buffer.duration * DETAIL_PER_SECOND));
          })
          .then((detail) => {
            if (detail && peaksFor === buffer) waveform.setDetail(detail);
          });
      }
    } else {
      peaksFor = null;
      waveform.setPeaks(new Float32Array(0), 0);
    }

    detectBpm(loaded ? player.getBuffer() : null);
    track.textContent = loaded ? fileName : onBrowse ? BROWSE_TEXT : 'No track';
    track.classList.toggle('is-empty', !loaded);
    // Kept in the layout when empty (just not shown), so an empty deck lines up with a loaded one.
    time.classList.toggle('is-empty', !loaded);
    loadingText.hidden = state !== 'loading';
    waveform.el.hidden = state === 'empty' || state === 'error';
    zone.hidden = state === 'loading';
    zone.classList.toggle('is-error', state === 'error');
    arrow.hidden = loaded || state === 'error';
    message.textContent =
      state === 'error' ? ERROR_TEXT : loaded ? '' : onBrowse ? 'Drop or pick a track' : 'Drop a track here';
    pick.querySelector('.dojo-button-label')!.textContent = loaded ? 'Change track' : 'Choose a track';

    // Empty or failed: the (disabled) disc sits behind the drop message as the zone's background.
    const discBehind = state === 'empty' || state === 'error';
    platter.hidden = discBehind;
    if (discBehind) {
      if (disc.el.parentElement !== zone) zone.prepend(disc.el);
      disc.el.setAttribute('aria-hidden', 'true');
    } else {
      if (disc.el.parentElement !== platter) platter.append(disc.el);
      disc.el.removeAttribute('aria-hidden');
    }
    disc.setDisabled(!loaded);
    play.setDisabled(!loaded);
    cue.setDisabled(!loaded);
    jump.disabled = !loaded;
    setPlayIcon(state === 'playing');
    sync();
    if (state === 'playing' && !frame) frame = requestAnimationFrame(tick);
  }

  // Drag and drop
  el.addEventListener('dragenter', (e) => {
    e.preventDefault();
    el.classList.add('is-dragover');
  });
  el.addEventListener('dragover', (e) => {
    e.preventDefault();
    el.classList.add('is-dragover');
  });
  el.addEventListener('dragleave', (e) => {
    if (e.relatedTarget instanceof Node && el.contains(e.relatedTarget)) return;
    el.classList.remove('is-dragover');
  });
  el.addEventListener('drop', (e) => {
    e.preventDefault();
    el.classList.remove('is-dragover');
    const file = e.dataTransfer?.files?.[0];
    if (file) void loadFile(file);
  });

  /** A key cap that nudges while pressed: the pointer is captured, so the nudge lasts until it lifts. */
  function nudgeButton(label: string, direction: -1 | 1, way: string): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'dojo-key is-always dojo-deck-nudge';
    button.textContent = label;
    button.tabIndex = -1; // the , and . keys do this from the keyboard; Space stays Play / pause
    button.setAttribute('aria-label', `Nudge deck ${id} ${way}`);
    button.addEventListener('mousedown', (e) => e.preventDefault());
    button.addEventListener('contextmenu', (e) => e.preventDefault());
    let held = false;
    button.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      button.setPointerCapture?.(e.pointerId);
      held = true;
      nudge(direction);
    });
    const release = () => {
      if (!held) return;
      held = false;
      nudge(0);
    };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) button.addEventListener(type, release);
    return button;
  }

  function nudge(direction: -1 | 0 | 1) {
    player.setNudge(direction * NUDGE_PERCENT);
    match?.setHands(direction !== 0);
    tempo.setHeld(direction !== 0);
    // The slider shows the bend too: it moves to the tempo heard and comes back on let-go.
    // Only the thumb moves; the slider's own tempo (tempoPercent) is what the DJ set.
    tempo.setValue(nudgedTempo(tempoPercent, direction));
    tempoRow.classList.toggle('is-nudging', direction !== 0);
    // Show the bend while it is held: the readout gives the tempo heard, the key looks pressed.
    tempoReadout.textContent = formatTempo(nudgedTempo(tempoPercent, direction));
    tempoReadout.classList.toggle('is-nudged', direction !== 0);
    nudgeSlower.classList.toggle('is-pressed', direction < 0);
    nudgeFaster.classList.toggle('is-pressed', direction > 0);
  }

  const unsubscribe = player.onChange(render);
  render();

  renderSync();

  return {
    el,
    /** Where the lesson strip goes while a lesson runs (empty otherwise). */
    lessonSlot,
    getBpm: () => bpm,
    /** Where the loaded track's first beat falls, in seconds of track; with the BPM it is the beat grid. */
    getBeatOffset: () => beatOffset,
    /** The loaded track's key as a Camelot code, once found. */
    getKey: () => musicKey,
    /** Loads a local file, like a drop (cancels a pending remote download); `look`: its sleeve's colours. */
    load: (file: File, look?: LookSource) => loadFile(file, look),
    getTempoPercent: () => tempoPercent,
    onChange(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    /** Sets the deck Sync matches against. */
    setPeer(other: SyncPeer) {
      unsubscribePeer();
      peer = other;
      unsubscribePeer = other.onChange(renderSync);
      renderSync();
    },
    /**
     * Downloads a remote track while the current one keeps playing, then loads it like a local
     * file. A newer loadRemote, a local pick or a drop aborts and supersedes it. `look`: the
     * sleeve's colours for the record.
     */
    loadRemote(
      name: string,
      download: (onProgress: (loaded: number, total: number | null) => void, signal: AbortSignal) => Promise<Blob>,
      source = 'cloud',
      look?: LookSource,
    ) {
      remoteJob = { name, download, source, look };
      return startRemote();
    },
    /** Marks this deck as the one the keyboard shortcuts act on. */
    setActive(active: boolean) {
      el.toggleAttribute('data-active', active);
      if (active) el.setAttribute('aria-current', 'true');
      else el.removeAttribute('aria-current');
    },
    cueDown: () => cue.press(),
    cueUp: () => cue.release(),
    jumpToCue,
    togglePlay() {
      play.press();
      play.release();
    },
    sync() {
      syncButton.press();
      syncButton.release();
    },
    /** Redraws Sync after `canSync` changed its mind. */
    refreshSync: () => renderSync(),
    /** Holds the tempo nudge while direction is -1 or 1; 0 lets go. */
    nudge,
    /** Moves the tempo slider for the DJ (the coach's detune), heard and noted like a hand move. */
    setTempo(percent: number) {
      const clamped = Math.max(-MAX_TEMPO_PERCENT, Math.min(MAX_TEMPO_PERCENT, Math.round(percent * 10) / 10));
      tempo.setValue(clamped);
      applyTempo(clamped);
      onTempo?.();
    },
    /** Back to how a fresh load starts: paused at the top, cue at 0:00, tempo 0, no nudge, effects off. */
    reset() {
      nudge(0);
      player.pause();
      player.seek(0);
      player.setCue();
      tempo.setValue(0);
      applyTempo(0);
      fxPad?.reset();
    },
    /** The FX pad back to its start (no effect), leaving the track playing: the tutorial's next lesson. */
    resetFx() {
      fxPad?.reset();
    },
    /** The deck's FX pad (null without an effects unit), for the hold-a-key FX throws. */
    fxPad,
    destroy() {
      clearTimeout(unzoom);
      unsubscribePeer();
      unsubscribe();
      cancelRemote();
      window.removeEventListener('online', renderOnline);
      window.removeEventListener('offline', renderOnline);
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    },
  };
}
