import '@fontsource/nunito/500.css';
import '@fontsource/nunito/700.css';
import '../../styles/tokens.css';
import '../../styles/global.css';
import { createButton } from '../controls';
import { createCharacter } from './character';

let playing = true;
const character = createCharacter({
  // Fake level: slow swell between 0 and 1.
  getLevel: () => 0.5 + 0.5 * Math.sin(performance.now() / 700),
  isPlaying: () => playing,
});

const toggle = createButton({
  label: 'Pause',
  tool: 'cue',
  onPress: () => {
    playing = !playing;
    toggle.el.querySelector('.dojo-button-label')!.textContent = playing ? 'Pause' : 'Play';
  },
});

const root = document.getElementById('demo')!;
root.style.cssText =
  'display:grid;justify-items:center;gap:var(--space-5);padding:var(--space-6) var(--space-4)';
root.append(character.el, toggle.el);
