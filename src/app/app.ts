import { getAudioContext, unlockAudio } from '../audio/context';
import { createDeckPlayer } from '../audio/deck/deck';
import { createMixer } from '../audio/mixer/mixer';
import * as store from '../cloud/credentials';
import { createKoofrSource, KOOFR_DESCRIPTOR } from '../cloud/koofr/koofr';
import { createSourceSheet, type SourceEntry } from '../ui/source/source-sheet';
import { createButton } from '../ui/controls';
import { createCharacter } from '../ui/character/character';
import { createDeck } from '../ui/deck/deck';
import { createMixerPanel } from '../ui/mixer/mixer-panel';
import { initUiSounds, isUiSoundsMuted, setUiSoundsMuted } from '../ui/ui-sounds';
import { createShortcutSheet } from '../ui/shortcut-sheet/shortcut-sheet';
import { createShortcuts, SHORTCUTS } from './shortcuts';
import { unlockOnFirstGesture } from './unlock';

const SOUND_ON_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>';
const SOUND_OFF_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M16 9l6 6M22 9l-6 6" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>';

/**
 * Builds the one-screen trainer page into `root`: a header band (brand, coach, UI sounds)
 * above the stage (deck A | mixer | deck B). Nothing sits below the stage; the page never scrolls.
 */
export function createApp(root: HTMLElement): void {
  const ctx = getAudioContext();
  initUiSounds(() => ctx);
  unlockOnFirstGesture(document, () => void unlockAudio());

  const mixer = createMixer(ctx);
  const players = {
    A: createDeckPlayer(ctx, mixer.channel('A').input),
    B: createDeckPlayer(ctx, mixer.channel('B').input),
  };
  // Decks report clicks before `shortcuts` exists; the closure resolves it later.
  // eslint-disable-next-line prefer-const
  let shortcuts: ReturnType<typeof createShortcuts>;
  // Cloud sources are called straight from the browser; the CSP in index.html allows each origin.
  const comingSoon = (displayName: string): SourceEntry => ({
    descriptor: { ...KOOFR_DESCRIPTOR, id: displayName.toLowerCase().replace(' ', '-'), displayName, icon: displayName },
    comingSoon: true,
  });
  const sources: SourceEntry[] = [
    {
      descriptor: KOOFR_DESCRIPTOR,
      create: (credentials) =>
        createKoofrSource({ fetch: (...args) => fetch(...args), baseUrl: 'https://app.koofr.net', credentials }),
    },
    comingSoon('Google Drive'),
    comingSoon('Dropbox'),
    comingSoon('OneDrive'),
  ];
  // eslint-disable-next-line prefer-const
  let decks: Record<'A' | 'B', ReturnType<typeof createDeck>>;
  const cloudSheet = createSourceSheet({
    sources,
    store,
    onPick(pick) {
      const entry = sources.find((s) => s.descriptor.id === pick.sourceId);
      const credentials = store.loadCredentials(pick.sourceId);
      if (!entry?.create || !credentials) return;
      const source = entry.create(credentials);
      void decks[pick.deckId].loadRemote(
        pick.name,
        (onProgress, signal) => source.download(pick.path, { onProgress, signal }),
        entry.descriptor.displayName,
      );
    },
  });
  const deckA = createDeck({
    id: 'A',
    player: players.A,
    onActivate: () => shortcuts.activate('A'),
    onFromCloud: () => cloudSheet.open('A'),
  });
  const deckB = createDeck({
    id: 'B',
    player: players.B,
    onActivate: () => shortcuts.activate('B'),
    onFromCloud: () => cloudSheet.open('B'),
  });
  decks = { A: deckA, B: deckB };
  deckA.setPeer(deckB);
  deckB.setPeer(deckA);
  const mixerPanel = createMixerPanel({ mixer });

  const sheet = createShortcutSheet({ rows: SHORTCUTS });
  shortcuts = createShortcuts({
    decks: { A: deckA, B: deckB },
    crossfader: mixerPanel.crossfader,
    sheet,
  });
  shortcuts.install();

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
  const coach = createCharacter({
    getLevel: () => mixer.getLevel(),
    isPlaying: () => players.A.state === 'playing' || players.B.state === 'playing',
  });
  const coachSlot = document.createElement('div');
  coachSlot.className = 'app-coach';
  coachSlot.append(coach.el);
  header.append(brand, coachSlot, sounds.el);

  const stage = document.createElement('div');
  stage.className = 'app-stage';
  stage.append(deckA.el, mixerPanel.el, deckB.el);

  root.replaceChildren(header, stage, sheet.el, cloudSheet.el);
}
