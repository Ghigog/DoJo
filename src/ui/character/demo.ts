import '../../styles/fonts';
import '../../styles/tokens.css';
import '../../styles/global.css';
import { createButton } from '../controls';
import { createCharacter } from './character';
import { DETAILS, MOODS, type Detail, type Mood } from './coach-svg';

let playing = true;
// Fake level: slow swell between 0 and 1.
const getLevel = () => 0.5 + 0.5 * Math.sin(performance.now() / 700);
const isPlaying = () => playing;

const root = document.getElementById('demo')!;
root.style.cssText =
  'display:grid;justify-items:center;align-content:start;gap:var(--space-5);padding:var(--space-5) var(--space-4)';

function row(title: string): HTMLElement {
  const section = document.createElement('section');
  section.style.cssText = 'display:grid;justify-items:center;gap:var(--space-3)';
  const h = document.createElement('h2');
  h.textContent = title;
  h.style.cssText = 'margin:0;font-size:var(--text-2);text-transform:uppercase';
  const items = document.createElement('div');
  items.className = 'demo-items';
  items.style.cssText = 'display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:center;gap:var(--space-5)';
  section.append(h, items);
  root.append(section);
  return items;
}

function figure(label: string, heightPx: number, child: HTMLElement): HTMLElement {
  const fig = document.createElement('figure');
  fig.style.cssText = 'margin:0;display:grid;justify-items:center;gap:var(--space-2)';
  const box = document.createElement('div');
  box.style.cssText = `height:${heightPx}px;display:flex;align-items:flex-end`;
  box.append(child);
  const cap = document.createElement('figcaption');
  cap.textContent = label;
  cap.style.cssText = 'font-family:var(--font-mono);font-size:var(--text-1)';
  fig.append(box, cap);
  return fig;
}

// Detail levels, each at a size inside its tier, and the auto tier at the header's sizes.
const tiers = row('Detail levels');
const TIER_PX: Record<Detail, number> = { full: 160, mid: 72, mini: 40 };
for (const detail of DETAILS) {
  const c = createCharacter({ getLevel, isPlaying, detail });
  tiers.append(figure(`${detail} · ${TIER_PX[detail]}px`, TIER_PX[detail], c.el));
}
for (const px of [96, 44]) {
  const c = createCharacter({ getLevel, isPlaying });
  tiers.append(figure(`auto · ${px}px`, px, c.el));
}

// Moods: only the face swaps. Press a mood to set it on every coach; celebrate bursts confetti.
const moods = row('Moods');
const moodCoaches = MOODS.map((mood) => {
  const c = createCharacter({ getLevel, isPlaying, detail: 'full', mood });
  moods.append(figure(mood, 140, c.el));
  return c;
});

const controls = document.createElement('div');
controls.style.cssText = 'display:flex;flex-wrap:wrap;justify-content:center;gap:var(--space-3)';
const toggle = createButton({
  label: 'Pause',
  tool: 'cue',
  onPress: () => {
    playing = !playing;
    toggle.el.querySelector('.dojo-button-label')!.textContent = playing ? 'Pause' : 'Play';
  },
});
controls.append(toggle.el);
const celebrate = createButton({
  label: 'Celebrate',
  tool: 'volume',
  onPress: () => moodCoaches[MOODS.indexOf('celebrate' as Mood)].setMood('celebrate'),
});
controls.append(celebrate.el);
root.append(controls);
