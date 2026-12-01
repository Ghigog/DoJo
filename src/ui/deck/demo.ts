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
for (const id of ['A', 'B'] as const) {
  const player = createDeckPlayer(ctx, mixer.channel(id).input);
  root.append(createDeck({ id, player }).el);
}
