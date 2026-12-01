import type { DeckPlayer, DeckState } from '../../audio/deck/deck';
import { createButton, createSlider } from '../controls';
import { computePeaks } from '../waveform/peaks';
import { createWaveform } from '../waveform/waveform';
import './deck.css';

export interface DeckOptions {
  id: 'A' | 'B';
  player: DeckPlayer;
}

export const ERROR_TEXT = "Couldn't read that file. Try an MP3, WAV or OGG.";
const PEAK_BUCKETS = 1200;

export function formatTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function formatTempo(percent: number): string {
  const v = Math.round(percent * 10) / 10;
  return `${v > 0 ? '+' : ''}${v.toFixed(1)}%`;
}

function text(tag: string, className: string, content: string): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = content;
  return node;
}

export function createDeck({ id, player }: DeckOptions) {
  const el = document.createElement('section');
  el.className = 'glass dojo-deck';
  el.setAttribute('aria-label', `Deck ${id}`);
  el.dataset.deck = id;

  let fileName = '';
  let peaksFor: AudioBuffer | null = null;
  let frame = 0;

  // Header: deck letter, track name, time
  const title = text('h2', 'dojo-deck-title', id);
  const track = text('span', 'dojo-deck-track', '');
  const time = text('span', 'dojo-deck-time', '');
  const header = document.createElement('div');
  header.className = 'dojo-deck-header';
  header.append(title, track, time);

  // Picker
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'audio/*';
  input.hidden = true;
  input.setAttribute('aria-label', `Choose a track for deck ${id}`);
  const pick = document.createElement('button');
  pick.type = 'button';
  pick.className = 'dojo-control dojo-button dojo-deck-pick';
  pick.dataset.tool = 'cue';
  pick.append(text('span', 'dojo-button-label', 'Choose a track'));
  pick.addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    input.value = ''; // allow choosing the same file again
    if (file) void loadFile(file);
  });

  // Drop zone (empty / error message)
  const message = document.createElement('p');
  message.className = 'dojo-deck-message';
  message.setAttribute('role', 'status');
  const arrow = text('span', 'dojo-deck-arrow', '⬇');
  arrow.setAttribute('aria-hidden', 'true');
  const zone = document.createElement('div');
  zone.className = 'dojo-deck-zone';
  zone.append(arrow, message, pick, input);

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

  // Transport
  const play = createButton({
    label: 'Play',
    icon: '▶',
    tool: 'cue',
    onPress: () => (player.state === 'playing' ? player.pause() : player.play()),
  });
  play.el.classList.add('dojo-deck-play');
  const cue = createButton({
    label: 'Cue',
    tool: 'cue',
    onPress: () => player.cueDown(),
    onRelease: () => player.cueUp(),
  });
  cue.el.classList.add('dojo-deck-cue');
  const transport = document.createElement('div');
  transport.className = 'dojo-deck-transport';
  transport.append(play.el, cue.el);

  // Tempo
  const tempoReadout = text('output', 'dojo-deck-tempo-value', formatTempo(0));
  tempoReadout.setAttribute('aria-hidden', 'true');
  const applyTempo = (percent: number) => {
    player.setTempo(percent);
    tempoReadout.textContent = formatTempo(percent);
  };
  const tempo = createSlider({
    label: `Deck ${id} tempo`,
    orientation: 'horizontal',
    tool: 'tempo',
    min: -8,
    max: 8,
    step: 0.1,
    value: 0,
    defaultValue: 0,
    format: formatTempo,
    onInput: applyTempo,
  });
  const reset = createButton({
    label: 'Reset',
    tool: 'tempo',
    onPress: () => {
      tempo.setValue(0);
      applyTempo(0);
    },
  });
  reset.el.setAttribute('aria-label', `Reset deck ${id} tempo`);
  const tempoRow = document.createElement('div');
  tempoRow.className = 'dojo-deck-tempo';
  tempoRow.append(tempo.el, tempoReadout, reset.el);

  el.append(header, stage, zone, transport, tempoRow);

  async function loadFile(file: File) {
    fileName = file.name;
    await player.load(file);
  }

  function setPlayIcon(playing: boolean) {
    play.el.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    play.el.querySelector('.dojo-button-icon')!.textContent = playing ? '⏸' : '▶';
  }

  function sync() {
    const position = player.getPosition();
    waveform.setProgress(position);
    waveform.setCue(player.getCuePoint());
    time.textContent = `${formatTime(position)} / ${formatTime(player.getDuration())}`;
  }

  function tick() {
    sync();
    frame = player.state === 'playing' ? requestAnimationFrame(tick) : 0;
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
        waveform.setPeaks(computePeaks(channels, PEAK_BUCKETS), buffer.duration);
      }
    } else {
      peaksFor = null;
      waveform.setPeaks(new Float32Array(0), 0);
    }

    track.textContent = loaded ? fileName : '';
    time.hidden = !loaded;
    loadingText.hidden = state !== 'loading';
    waveform.el.hidden = state === 'empty' || state === 'error';
    zone.hidden = state === 'loading';
    zone.classList.toggle('is-error', state === 'error');
    arrow.hidden = loaded || state === 'error';
    message.textContent =
      state === 'error' ? ERROR_TEXT : loaded ? '' : 'Drop a track here';
    pick.querySelector('.dojo-button-label')!.textContent = loaded
      ? 'Change track'
      : 'Choose a track';

    play.setDisabled(!loaded);
    cue.setDisabled(!loaded);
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

  const unsubscribe = player.onChange(render);
  render();

  return {
    el,
    destroy() {
      unsubscribe();
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    },
  };
}
