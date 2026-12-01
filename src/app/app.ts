import { getAudioContext, unlockAudio } from '../audio/context';
import { createDeckPlayer } from '../audio/deck/deck';
import { createMixer } from '../audio/mixer/mixer';
import { createButton } from '../ui/controls';
import { createCharacter } from '../ui/character/character';
import { createDeck } from '../ui/deck/deck';
import { createMixerPanel } from '../ui/mixer/mixer-panel';
import { initUiSounds, isUiSoundsMuted, setUiSoundsMuted } from '../ui/ui-sounds';
import { unlockOnFirstGesture } from './unlock';

/** Builds the trainer page into `root`: deck A | mixer | deck B, with the character beside the mixer. */
export function createApp(root: HTMLElement): void {
  const ctx = getAudioContext();
  initUiSounds(() => ctx);
  unlockOnFirstGesture(document, () => void unlockAudio());

  const mixer = createMixer(ctx);
  const players = {
    A: createDeckPlayer(ctx, mixer.channel('A').input),
    B: createDeckPlayer(ctx, mixer.channel('B').input),
  };
  const deckA = createDeck({ id: 'A', player: players.A });
  const deckB = createDeck({ id: 'B', player: players.B });
  deckA.setPeer(deckB);
  deckB.setPeer(deckA);
  const mixerPanel = createMixerPanel({ mixer });
  const character = createCharacter({
    getLevel: () => mixer.getLevel(),
    isPlaying: () => players.A.state === 'playing' || players.B.state === 'playing',
  });

  const muted = () => isUiSoundsMuted();
  const sounds = createButton({
    label: 'UI sounds: on',
    tool: 'volume',
    onPress: () => {
      setUiSoundsMuted(!muted());
      render();
    },
  });
  sounds.el.setAttribute('aria-pressed', String(!muted()));
  const label = sounds.el.querySelector('.dojo-button-label')!;
  function render() {
    label.textContent = muted() ? 'UI sounds: off' : 'UI sounds: on';
    sounds.el.setAttribute('aria-pressed', String(!muted()));
  }
  render();

  const header = document.createElement('header');
  header.className = 'app-header';
  const title = document.createElement('h1');
  title.textContent = 'DoJo';
  header.append(title, sounds.el);

  const middle = document.createElement('div');
  middle.className = 'app-middle';
  middle.append(mixerPanel.el, character.el);

  const stage = document.createElement('div');
  stage.className = 'app-stage';
  stage.append(deckA.el, middle, deckB.el);

  root.replaceChildren(header, stage);
}
