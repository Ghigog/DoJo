import { getAudioContext, unlockAudio } from '../audio/context';
import { createDeckPlayer } from '../audio/deck/deck';
import { createMixer } from '../audio/mixer/mixer';
import * as store from '../cloud/credentials';
import { createKoofrSource, KOOFR_DESCRIPTOR } from '../cloud/koofr/koofr';
import type { MusicSource } from '../cloud/source';
import { createYouTubeSource, YOUTUBE_DESCRIPTOR, youtubeLinkPath } from '../cloud/youtube/youtube';
import { createSourceSheet, type SourceEntry } from '../ui/source/source-sheet';
import { createButton } from '../ui/controls';
import { createCharacter } from '../ui/character/character';
import { createDeck } from '../ui/deck/deck';
import { createMixerPanel } from '../ui/mixer/mixer-panel';
import { initUiSounds, isUiSoundsMuted, setUiSoundsMuted } from '../ui/ui-sounds';
import { createShortcutSheet } from '../ui/shortcut-sheet/shortcut-sheet';
import { createShortcuts, SHORTCUTS } from './shortcuts';
import { createCrateRegistry } from './crates';
import { browserLibraryDeps } from '../library/browser';
import type { PickedFile } from '../library/providers';
import { createCrate, type Crate, type CrateAction, type CrateMenuItem, type CratePick } from '../ui/crate/crate';
import { loadButtonChoice, saveButtonChoice } from './source-buttons';
import { loadShelves, onPlaylist, saveShelves, shelfCrates } from './shelves';
import { createGenreBrowser } from '../ui/genre-browser/genre-browser';
import { createArtistGenres } from '../library/genre-lookup/artist-genres';
import { createMusicBrainzLookup } from '../library/genre-lookup/musicbrainz';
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
  // Streams (the crate's Stream button). Private YouTube loading through the dev server's yt-dlp helper
  // (scripts/youtube-helper.ts), written inline so `vite build` folds it to false and drops the YouTube code.
  const streams: SourceEntry[] = [];
  const youtube = import.meta.env.DEV && import.meta.env.VITE_FEATURE_YOUTUBE === '1';
  if (youtube) {
    streams.push({
      descriptor: YOUTUBE_DESCRIPTOR,
      link: {
        open: () => createYouTubeSource({ fetch: (...args) => fetch(...args) }),
        parse: youtubeLinkPath,
        label: 'Video or playlist link',
        hint: 'Paste a youtube.com or youtu.be link. A playlist gets its own crate, kept under Your playlists.',
        invalid: "That isn't a YouTube video or playlist link",
        useLabel: 'Use this playlist',
        autoUse: true,
        savedLabel: 'Your playlists',
        saved: () =>
          registry
            .list()
            .filter((e) => e.folder?.sourceId === YOUTUBE_DESCRIPTOR.id)
            .map((e) => ({ name: e.crate.name, open: (deckId) => showCrate(deckId, e.crate.id) })),
      },
    });
  }
  const live = (list: SourceEntry[]) => list.filter((s) => !s.comingSoon && (s.create || s.link)).map((s) => s.descriptor.id);
  const storage = (() => {
    try {
      return localStorage;
    } catch {
      return undefined;
    }
  })();
  // What Cloud and Stream open; right-click either to change it.
  const choice = loadButtonChoice(storage, { cloud: live(sources), stream: live(streams) });
  const isStream = (sourceId: string) => streams.some((s) => s.descriptor.id === sourceId);
  type Entry = ReturnType<typeof registry.list>[number];
  const isPlaylist = (e: Entry) => isStream(e.folder?.sourceId ?? '');
  // Each deck's crate shows the library (local + cloud) or one playlist on its own, as last used.
  const shelves = loadShelves(storage);
  /** A ready source for an id: a link source as is, a cloud one with its stored credentials. */
  const sourceFor = (sourceId: string): MusicSource | null => {
    const entry = [...sources, ...streams].find((s) => s.descriptor.id === sourceId);
    if (entry?.link) return entry.link.open();
    const credentials = store.loadCredentials(sourceId);
    return entry?.create && credentials ? entry.create(credentials) : null;
  };
  // eslint-disable-next-line prefer-const
  let decks: Record<'A' | 'B', ReturnType<typeof createDeck>>;
  // eslint-disable-next-line prefer-const
  let crates: Record<'A' | 'B', Crate>;

  // Crates: local folders and cloud folders, read in the background (tags, BPM) and shared by both decks.
  const registry = createCrateRegistry({
    deps: browserLibraryDeps(),
    connect: sourceFor,
  });
  const folderInput = document.createElement('input');
  folderInput.type = 'file';
  folderInput.multiple = true;
  folderInput.webkitdirectory = true;
  folderInput.hidden = true;
  folderInput.setAttribute('aria-label', 'Choose a folder of tracks');
  let folderFor: 'A' | 'B' = 'A';
  folderInput.addEventListener('change', () => {
    const files = folderInput.files ? (Array.from(folderInput.files) as PickedFile[]) : [];
    folderInput.value = '';
    if (!files.length) return;
    shelves[folderFor] = 'library';
    saveShelves(storage, shelves);
    syncCrates();
    if (!registry.addLocal(files)) {
      crates[folderFor].say('That folder has no MP3, WAV, OGG, FLAC or M4A files. Try another one.');
    }
  });

  const showCrate = (side: 'A' | 'B', crateId: string) => {
    registry.start();
    const entry = registry.get(crateId);
    shelves[side] = entry && isPlaylist(entry) ? { playlist: crateId } : 'library';
    saveShelves(storage, shelves);
    syncCrates();
    crates[side === 'A' ? 'B' : 'A'].close();
    crates[side].show(crateId, decks[side].el.querySelector<HTMLElement>('.dojo-deck-pick') ?? undefined);
  };
  const sheetOptions = {
    store,
    onPickFolder(folder: { sourceId: string; path: string; name: string; deckId: 'A' | 'B' }) {
      registry.start();
      const added = registry.addCloud({ sourceId: folder.sourceId, path: folder.path, name: folder.name });
      // Crates are shared: the new one is on both decks; this deck opens on it.
      if (added) showCrate(folder.deckId, added.crate.id);
      else {
        crates[folder.deckId].open();
        crates[folder.deckId].say('Connect to your cloud first, then pick the folder again.');
      }
    },
    onPick(pick: { sourceId: string; path: string; name: string; deckId: 'A' | 'B' }) {
      const source = sourceFor(pick.sourceId);
      if (!source) return;
      void decks[pick.deckId].loadRemote(
        pick.name,
        (onProgress, signal) => source.download(pick.path, { onProgress, signal }),
        source.descriptor.displayName,
      );
    },
  };
  const cloudSheet = createSourceSheet({ sources, ...sheetOptions });
  const streamSheet = createSourceSheet({ sources: streams, ...sheetOptions });
  const browse = (side: 'A' | 'B') => {
    registry.start();
    crates[side === 'A' ? 'B' : 'A'].close();
    crates[side].toggle(decks[side].el.querySelector<HTMLElement>('.dojo-deck-pick') ?? undefined);
  };
  const deckA = createDeck({
    id: 'A',
    player: players.A,
    onActivate: () => shortcuts.activate('A'),
    onBrowse: () => browse('A'),
  });
  const deckB = createDeck({
    id: 'B',
    player: players.B,
    onActivate: () => shortcuts.activate('B'),
    onBrowse: () => browse('B'),
  });
  decks = { A: deckA, B: deckB };
  deckA.setPeer(deckB);
  deckB.setPeer(deckA);

  /** The other deck's BPM as it plays now (tempo included), for the crate's chips. */
  const playingBpm = (deck: typeof deckA): number | null => {
    const bpm = deck.getBpm();
    return bpm ? bpm * (1 + deck.getTempoPercent() / 100) : null;
  };
  const loadPick = (side: 'A' | 'B', { source, track }: Pick<CratePick, 'track'> & { source: { id: string } }) => {
    const entry = registry.get(source.id);
    if (!entry) return;
    if (entry.kind === 'local') {
      void entry.crate.open(track.key).then((blob) => decks[side].load(new File([blob], track.title)));
    } else {
      void decks[side].loadRemote(
        track.title,
        (onProgress, signal) => entry.crate.open(track.key, { onProgress, signal }),
        entry.sourceName,
      );
    }
  };
  // One index over every crate, browsed by genre whatever the folder layout.
  const genres = createGenreBrowser({
    getSources: () => registry.list().map((e) => e.crate),
    getPeerBpm: (side) => playingBpm(side === 'A' ? deckB : deckA),
    getPeerKey: (side) => (side === 'A' ? deckB : deckA).getKey(),
    onLoad: (side, pick) => loadPick(side, { source: { id: pick.sourceId }, track: pick.track }),
    // Only on the DJ's tap: artist names go to MusicBrainz (allowed in the CSP in index.html).
    artistGenres: createArtistGenres({
      lookup: createMusicBrainzLookup({ fetch: (...args) => fetch(...args) }),
      storage,
    }),
  });
  /** Rows for a button's right-click menu: the sources it can open (one ticked), then its crates to remove. */
  const menuFor = (
    list: SourceEntry[],
    current: () => string,
    choose: (id: string) => void,
    heading: string,
    crateOf: (e: ReturnType<typeof registry.list>[number]) => boolean,
  ): CrateMenuItem[] => {
    const items: CrateMenuItem[] = list.map((s) => {
      const isLive = !s.comingSoon && !!(s.create || s.link);
      return {
        kind: 'choice',
        label: s.descriptor.displayName,
        checked: isLive && s.descriptor.id === current(),
        disabled: !isLive,
        ...(isLive ? {} : { note: 'Soon' }),
        onPress: () => choose(s.descriptor.id),
      };
    });
    const own = registry.list().filter(crateOf);
    if (own.length) items.push({ kind: 'heading', label: heading });
    for (const e of own) items.push({ kind: 'remove', label: e.crate.name, onPress: () => registry.remove(e.crate.id) });
    return items;
  };
  const nameOf = (list: SourceEntry[], id: string) => list.find((s) => s.descriptor.id === id)?.descriptor.displayName ?? '';
  const actionsFor = (side: 'A' | 'B'): CrateAction[] => {
    const add: CrateAction = {
      label: 'Add',
      title: () => 'Add a folder from this device. Right-click for your folders',
      onPress: () => {
        folderFor = side;
        folderInput.click();
      },
      menu: () => ({
        title: 'Folders on this device',
        items: [
          ...registry
            .list()
            .filter((e) => e.kind === 'local')
            .map((e): CrateMenuItem => ({ kind: 'remove', label: e.crate.name, onPress: () => registry.remove(e.crate.id) })),
          ...(registry.list().some((e) => e.kind === 'local')
            ? []
            : [{ kind: 'heading', label: 'None yet. Press Add to pick a folder.' } as CrateMenuItem]),
        ],
      }),
    };
    const cloud: CrateAction = {
      label: 'Cloud',
      title: () => `Cloud: ${nameOf(sources, choice.cloud)}. Right-click to change`,
      onPress: () => {
        crates[side].close();
        cloudSheet.open(side, choice.cloud);
      },
      menu: () => ({
        title: 'Cloud opens',
        items: menuFor(
          sources,
          () => choice.cloud,
          (id) => {
            choice.cloud = id;
            saveButtonChoice(storage, choice);
            crates.A.refresh();
            crates.B.refresh();
          },
          'Your cloud crates',
          (e) => e.kind === 'cloud' && !isStream(e.folder?.sourceId ?? ''),
        ),
      }),
    };
    const stream: CrateAction = {
      label: 'Stream',
      title: () => `Stream: ${nameOf(streams, choice.stream)}. Right-click to change`,
      onPress: () => {
        crates[side].close();
        streamSheet.open(side, choice.stream);
      },
      menu: () => ({
        title: 'Stream opens',
        items: menuFor(
          streams,
          () => choice.stream,
          (id) => {
            choice.stream = id;
            saveButtonChoice(storage, choice);
            crates.A.refresh();
            crates.B.refresh();
          },
          'Your playlists',
          (e) => isStream(e.folder?.sourceId ?? ''),
        ),
      }),
    };
    // No stream source in this build (YouTube is local-dev only): no Stream button.
    return streams.length ? [add, cloud, stream] : [add, cloud];
  };
  const openGenres = (side: 'A' | 'B') => {
    registry.start();
    crates.A.close();
    crates.B.close();
    genres.open(side);
  };
  const makeCrate = (side: 'A' | 'B') =>
    createCrate({
      side,
      sources: [],
      getPeerBpm: () => playingBpm(side === 'A' ? deckB : deckA),
      onLoad: (pick) => loadPick(side, pick),
      closeOnLoad: true,
      actions: actionsFor(side),
      tags: [
        {
          label: 'Library',
          title: () => 'Back to your folders',
          hidden: () => !onPlaylist(registry.list(), shelves[side], isPlaylist),
          onPress: () => {
            shelves[side] = 'library';
            saveShelves(storage, shelves);
            syncCrates();
          },
        },
        { label: 'Genres', onPress: () => openGenres(side) },
      ],
    });
  crates = { A: makeCrate('A'), B: makeCrate('B') };
  function syncCrates() {
    const list = registry.list();
    crates.A.setSources(shelfCrates(list, shelves.A, isPlaylist).map((e) => e.crate));
    crates.B.setSources(shelfCrates(list, shelves.B, isPlaylist).map((e) => e.crate));
  }
  registry.subscribe(syncCrates);
  registry.subscribe(() => genres.refresh());
  // The chips compare with the other deck, so refresh when it changes BPM or tempo.
  deckB.onChange(() => crates.A.refresh());
  deckA.onChange(() => crates.B.refresh());
  // The Genres card's chips and 'Key fits' compare with the other deck too.
  deckA.onChange(() => genres.refresh());
  deckB.onChange(() => genres.refresh());
  const mixerPanel = createMixerPanel({ mixer });

  const sheet = createShortcutSheet({ rows: SHORTCUTS });
  shortcuts = createShortcuts({
    decks: { A: deckA, B: deckB },
    crossfader: mixerPanel.crossfader,
    sheet,
    onGenres: (side) => (genres.isOpen() ? genres.close() : openGenres(side)),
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

  root.replaceChildren(header, stage, crates.A.el, crates.B.el, folderInput, sheet.el, cloudSheet.el, streamSheet.el, genres.el);
}
