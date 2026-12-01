import '@fontsource/nunito/500.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import '../../styles/tokens.css';
import '../../styles/global.css';
import { getAudioContext } from '../../audio/context';
import { createDeckPlayer } from '../../audio/deck/deck';
import { createMixer } from '../../audio/mixer/mixer';
import { createDeck } from './deck';

const ctx = getAudioContext();
const mixer = createMixer(ctx);
const root = document.getElementById('demo')!;
root.style.cssText =
  'display:grid;gap:var(--space-4);padding:var(--space-4);grid-template-columns:repeat(auto-fit,minmax(300px,1fr))';
const decks: ReturnType<typeof createDeck>[] = [];
for (const id of ['A', 'B'] as const) {
  const player = createDeckPlayer(ctx, mixer.channel(id).input);
  decks.push(createDeck({ id, player }));
}
decks[0].setPeer(decks[1]);
decks[1].setPeer(decks[0]);
root.append(decks[0].el, decks[1].el);
