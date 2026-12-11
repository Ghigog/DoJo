import '../../styles/fonts';
import '../../styles/tokens.css';
import '../../styles/global.css';
import { createButton } from '../controls';
import { BAILS, TRICKS, type BailId, type Stars, type TrickId } from '../../game/tricks/catalog';
import { addTrick, tierFor, type LineEntry } from '../../game/tricks/scoring';
import { createTricks } from './tricks';
import { ICON_IDS, trickIcon } from './icons';

const root = document.getElementById('demo')!;
root.style.cssText = 'display:grid;justify-items:center;gap:var(--space-5);padding:var(--space-5) var(--space-4)';

// A header-like strip: the board on the left; popups lie over the board itself.
const header = document.createElement('header');
header.style.cssText =
  'position:relative;display:flex;align-items:flex-end;gap:var(--space-4);width:min(900px,100%);padding-bottom:var(--space-3);border-bottom:var(--line-rule) solid var(--color-ink);min-height:96px';
const mood = document.createElement('span');
mood.style.cssText = 'margin-left:auto;font-family:var(--font-mono);font-size:var(--text-2)';
mood.textContent = 'coach: neutral';
const tricks = createTricks({ onMood: (m) => (mood.textContent = `coach: ${m}`) });
header.append(tricks.board, mood);

let line: LineEntry[] = [];
let stars: Stars = 1;
let heat = 0;
let score = 0;
const land = () => {
  const total = line.reduce((s, e) => s + e.points, 0) * new Set(line.map((e) => e.key)).size * tierFor(heat).mult;
  const heatGain = 10 * new Set(line.map((e) => e.key)).size;
  heat = Math.min(100, heat + heatGain);
  score += total;
  tricks.handle({ type: 'land', line, total, heatGain, heat, tier: tierFor(heat), score });
  line = [];
};
const trick = (id: TrickId, band?: 'low' | 'mid' | 'high', called = false) => {
  if (!line.length) tricks.handle({ type: 'open' });
  const entries = addTrick(line, id, band, id === 'swop' ? ['peng'] : [], new Set(), called, stars);
  line = [...line, ...entries];
  tricks.handle({ type: 'trick', entries, line, pending: 0 });
};
const bail = (id: BailId) => {
  heat = Math.max(0, heat - 35);
  tricks.handle({ type: 'bail', id, lost: 500, heat, tier: tierFor(heat) });
  line = [];
};

const buttons = document.createElement('div');
buttons.style.cssText = 'display:flex;flex-wrap:wrap;gap:var(--space-2);justify-content:center;max-width:900px';
const add = (label: string, onPress: () => void) => buttons.append(createButton({ label, onPress, tool: 'cue' }).el);
for (const id of Object.keys(TRICKS) as TrickId[]) add(TRICKS[id].name, () => trick(id, TRICKS[id].banded ? 'high' : undefined));
add('Swop! Lows', () => trick('swop', 'low'));
add('Swop! Mids', () => trick('swop', 'mid'));
add('Called Kat!', () => trick('kat', undefined, true));
add('Land line', land);
for (const n of [1, 2, 3] as const) add('★'.repeat(n), () => (stars = n));
add('Fade + blend progress', () => {
  if (!line.length) tricks.handle({ type: 'open' });
  tricks.handle({
    type: 'progress',
    items: [
      { key: 'raida', id: 'raida', value: 5, max: 8, unit: 'beats', marks: [{ at: 4, stars: 2 }, { at: 8, stars: 3 }] },
      { key: 'blenda', id: 'blenda', value: 9, max: 16, unit: 'beats', marks: [{ at: 4, stars: 1 }, { at: 8, stars: 2 }, { at: 16, stars: 3 }] },
    ],
  });
});
for (const id of Object.keys(BAILS) as BailId[]) add(BAILS[id].name, () => bail(id));

const sheet = document.createElement('div');
sheet.style.cssText = 'display:flex;flex-wrap:wrap;gap:var(--space-4);justify-content:center;max-width:900px';
function iconCell(markup: string, caption: string) {
  const cell = document.createElement('figure');
  cell.style.cssText = 'margin:0;display:grid;justify-items:center;gap:var(--space-1);font-size:var(--text-1)';
  cell.innerHTML = `<div style="display:flex">${markup}</div>`;
  const cap = document.createElement('figcaption');
  cap.textContent = caption;
  cell.append(cap);
  return cell;
}
for (const id of ICON_IDS) {
  if (id === 'swop') {
    for (const band of ['low', 'mid', 'high'] as const) sheet.append(iconCell(trickIcon(id, band).join(''), `swop ${band}`));
  } else sheet.append(iconCell(trickIcon(id).join(''), id));
}

root.append(header, buttons, sheet);
