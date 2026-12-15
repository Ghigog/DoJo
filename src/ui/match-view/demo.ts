import '../../styles/fonts';
import '../../styles/tokens.css';
import '../../styles/global.css';
import type { DeckSnap } from '../../game/tricks/signals';
import { createMatchView } from './match-view';

// Deck B's bar with the match view over it: deck A plays at 120 BPM, deck B starts 140 ms behind and closes in,
// like a DJ pushing its record into line, then holds there (Locked after 4 beats).
const root = document.getElementById('demo')!;
root.style.padding = 'var(--space-4)';
const bar = document.createElement('div');
bar.className = 'panel-bar dojo-deck-header';
bar.style.maxWidth = '560px';
bar.style.position = 'relative';
const badge = document.createElement('h2');
badge.className = 'dojo-deck-title';
badge.textContent = 'B';
badge.style.cssText = 'margin:0;display:grid;place-items:center;flex:0 0 64px;background:var(--color-brand);color:var(--color-ink)';

bar.append(badge);
const clock = () => performance.now() / 1000;
const view = createMatchView({ id: 'B', clock });
bar.append(view.el);
badge.append(view.badge);
root.append(bar);

const deck = (position: number): DeckSnap => ({
  playing: true, position, cue: 0, bpm: 120, beatOffset: 0, tempo: 0, key: null, volume: 1, eq: { low: 0, mid: 0, high: 0 },
});
const start = clock();
view.setHands(true);
setInterval(() => {
  const t = clock() - start;
  const behind = t < 1 ? 0.14 : Math.max(0.012, 0.14 * (1 - (t - 1) / 2));
  view.sample({ t: clock(), decks: { A: deck(10 + t), B: deck(10 + t - behind) }, crossfader: 0, level: 0 });
}, 1000 / 30);
