import '../../styles/fonts';
import '../../styles/tokens.css';
import '../../styles/global.css';
import { createDisc } from './disc';

const root = document.getElementById('demo')!;
root.style.padding = 'var(--space-4)';
root.style.overflow = 'hidden';

const panel = document.createElement('section');
panel.className = 'panel';
panel.style.display = 'grid';
panel.style.gap = 'var(--space-4)';
panel.style.padding = 'var(--space-5)';

const readout = document.createElement('p');
readout.style.fontFamily = 'var(--font-mono)';
readout.style.fontSize = 'var(--text-2)';

let position = 0;
let playing = true;
let scratching = false;
const show = () => {
  disc.setPosition(position);
  readout.textContent = `position ${position.toFixed(2)}s${scratching ? ' · scratching' : ''}`;
};
const disc = createDisc({
  label: 'Demo record',
  onScratch: (d) => {
    scratching = true;
    position = Math.max(0, position + d);
    show();
  },
  onScratchEnd: () => {
    scratching = false;
    show();
  },
});
disc.setDisabled(false);
disc.setPlaying(true);

const toggle = (text: string, run: () => void) => {
  const b = document.createElement('button');
  b.textContent = text;
  b.addEventListener('click', run);
  return b;
};
const row = document.createElement('div');
row.style.display = 'flex';
row.style.gap = 'var(--space-2)';
let disabled = false;
row.append(
  toggle('Play / pause', () => {
    playing = !playing;
    disc.setPlaying(playing);
  }),
  toggle('Enable / disable', () => {
    disabled = !disabled;
    disc.setDisabled(disabled);
  }),
);

panel.append(disc.el, readout, row);
root.append(panel);
show();

let last = performance.now();
const frame = (now: number) => {
  if (playing && !scratching) position += (now - last) / 1000;
  last = now;
  if (playing && !scratching) show();
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);
