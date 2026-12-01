import { getAudioContext, unlockAudio } from '../audio/context';
import { createDeckPlayer } from '../audio/deck/deck';
import { createMixer } from '../audio/mixer/mixer';
import { createButton } from '../ui/controls';
import { createCharacter } from '../ui/character/character';
import { createDeck } from '../ui/deck/deck';
import { createMixerPanel } from '../ui/mixer/mixer-panel';
import { initUiSounds, isUiSoundsMuted, setUiSoundsMuted } from '../ui/ui-sounds';
import { unlockOnFirstGesture } from './unlock';

const SOUND_ON_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>';
const SOUND_OFF_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M16 9l6 6M22 9l-6 6" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>';

/** Builds the trainer page into `root`: deck A | mixer | deck B, with the coach and a tip underneath. */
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
    label: 'UI sounds',
    icon: '♪',
    tool: 'volume',
    onPress: () => {
      setUiSoundsMuted(!muted());
      render();
    },
  });
  sounds.el.classList.add('app-sounds');
  const soundsIcon = sounds.el.querySelector('.dojo-button-icon')!;
  function render() {
    soundsIcon.innerHTML = muted() ? SOUND_OFF_ICON : SOUND_ON_ICON;
    sounds.el.setAttribute('aria-pressed', String(!muted()));
  }
  render();

  const header = document.createElement('header');
  header.className = 'app-header';
  const brand = document.createElement('div');
  brand.className = 'app-brand';
  const mark = document.createElement('div');
  mark.className = 'app-mark';
  const title = document.createElement('h1');
  title.textContent = 'DoJo';
  mark.append(title);
  const subtitle = document.createElement('p');
  subtitle.className = 'app-subtitle';
  subtitle.innerHTML = 'DJ trainer<br>Free play';
  brand.append(mark, subtitle);
  header.append(brand, sounds.el);

  const stage = document.createElement('div');
  stage.className = 'app-stage';
  stage.append(deckA.el, mixerPanel.el, deckB.el);

  const tip = document.createElement('p');
  tip.className = 'app-tip';
  tip.textContent = 'Drop a track on each deck. Then bring B in with the crossfader.';
  const coach = document.createElement('aside');
  coach.className = 'app-coach';
  coach.setAttribute('aria-label', 'Coach');
  coach.append(character.el, tip);

  root.replaceChildren(header, stage, coach);
}
