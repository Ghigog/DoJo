import { syncTempoPercent } from '../audio/beat/beat';
import { MAX_TEMPO_PERCENT } from '../audio/deck/tempo';
import { getAudioContext, unlockAudio } from '../audio/context';
import { createDeckPlayer } from '../audio/deck/deck';
import { createAudioElementSink, createMixer } from '../audio/mixer/mixer';
import { createDeckFx } from '../audio/fx/fx';
import * as store from '../cloud/credentials';
import { createKoofrSource, KOOFR_DESCRIPTOR } from '../cloud/koofr/koofr';
import type { Listing, MusicSource } from '../cloud/source';
import { createYouTubeSource, YOUTUBE_DESCRIPTOR, youtubeLinkPath } from '../cloud/youtube/youtube';
import { createSourceSheet, type SourceEntry } from '../ui/source/source-sheet';
import { createButton } from '../ui/controls';
import { createCharacter } from '../ui/character/character';
import { createDeck } from '../ui/deck/deck';
import { createMixerPanel } from '../ui/mixer/mixer-panel';
import { initUiSounds, isUiSoundsMuted, setUiSoundsMuted } from '../ui/ui-sounds';
import { createShortcutSheet } from '../ui/shortcut-sheet/shortcut-sheet';
import { createKeyHints, keyCap } from '../ui/key-hints/key-hints';
import { IS_MAC } from '../ui/key-hints/modifier';
import { createShortcuts, SHORTCUTS } from './shortcuts';
import { createFxKeys } from '../ui/fx/fx-keys';
import { createCrateRegistry } from './crates';
import { browserLibraryDeps } from '../library/browser';
import type { PickedFile } from '../library/providers';
import { createCrate, type Crate, type CrateAction, type CrateMenuItem, type CratePick } from '../ui/crate/crate';
import { tapeLook } from '../ui/disc/look';
import type { Album } from '../library/albums';
import { loadButtonChoice, saveButtonChoice } from './source-buttons';
import { extraCrates, loadShelves, saveShelves, shelfCrate, type Shelf } from './shelves';
import { createGenreBrowser } from '../ui/genre-browser/genre-browser';
import { createArtistGenres } from '../library/genre-lookup/artist-genres';
import { createMusicBrainzLookup } from '../library/genre-lookup/musicbrainz';
import { unlockOnFirstGesture } from './unlock';
import { createTrickEngine, type TrickEvent } from '../game/tricks/engine';
import { beatAt, type DeckId, type Snapshot } from '../game/tricks/signals';
import type { TrickId } from '../game/tricks/catalog';
import type { CallView } from '../game/tricks/caller';
import type { TutorView } from '../game/tutorial/tutor';
import { startSampler, tapMixer, tapPlayer } from '../game/tricks/sampler';
import { createTricks } from '../ui/tricks/tricks';
import { createTrickCaller } from '../game/tricks/caller';
import { createCoachCall } from '../ui/coach-call/coach-call';
import { createCoachSay } from '../ui/coach-say/coach-say';
import { createGetApp, desktopOs, type Platform } from '../ui/get-app/get-app';
import { createSyncStatus } from '../ui/sync-status/sync-status';
import { createMatchView } from '../ui/match-view/match-view';
import { createTrickList } from '../ui/trick-list/trick-list';
import { createTutor } from '../game/tutorial/tutor';
import { beltFor } from '../game/tutorial/belt';
import { createTutorial } from '../ui/tutorial/tutorial';
import { createCoachMarks } from '../ui/tutorial/coach-marks';
import { PICK_STEPS, pendingTargets, targetsFor } from '../game/tutorial/targets';
import { trackFocusSource } from '../ui/focus-source';
import { createAutoMix, type AutoMixView } from '../game/automix/automix';
import type { Part, TrackChoice } from '../game/automix/plan';
import { createAutoMixButton, createAutoMixStatus } from '../ui/auto-mix/auto-mix';
import { createSurvival, type SurvivalView } from '../game/survival/survival';
import { createSurvivalButton, createSurvivalMeter, createSurvivalOut } from '../ui/survival/survival';
import { createBattle, type BattleFormat, type BattleTrack, type BattleView } from '../game/battle/battle';
import { createBattleButton, createBattleCards, createBattleScore, createBattleTurn, createCrowd } from '../ui/battle/battle';
import { resolveShortcut } from './shortcuts';

/** Room beside the coach (px) from which its bubble is laid out in columns, one short strip. */
const COACH_ROOM_WIDE = 520;
/** Gap between the coach and its bubble, and the widest the bubble gets when it hangs over deck B. */
const COACH_GAP = 16;
/** Where the decks show the FX pad, and so where a lesson takes its place as a strip (deck.css, fx-pad.css). */
const LESSON_STRIP_QUERY = '(min-width: 760px) and (min-height: 501px)';
const COACH_NARROW_MAX = 380;
/** The sync status's narrowest and widest (px) in the header's gap beside the coach. */
/** Dialogs that handle their own Esc, so the crates' Esc leaves them alone. */
const CRATE_ESC_SKIP = '.dojo-shortcuts, .dojo-genres, .dojo-lesson-picker, .dojo-trick-list, .dojo-source';
const SYNC_MIN = 110;
const SYNC_MAX = 300;
const SOUND_ON_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>';
const SOUND_OFF_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M16 9l6 6M22 9l-6 6" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>';

/**
 * Builds the one-screen trainer page into `root`: a header band (brand, coach, UI sounds)
 * above the stage (deck A | mixer | deck B). Nothing sits below the stage; the page never scrolls.
 */
/** What the end-to-end tests read (see `e2e/`). */
interface E2eProbe {
  events: (TrickEvent & { at: number; beatA: number | null; beatB: number | null })[];
  snap: Snapshot | null;
  tutor: TutorView | null;
  call: CallView | null;
  battle?: BattleView;
}

export function createApp(root: HTMLElement): void {
  const ctx = getAudioContext();
  initUiSounds(() => ctx);
  unlockOnFirstGesture(document, () => void unlockAudio());
  trackFocusSource(document);
  // End-to-end tests (e2e/) read what the engine scored, the last snapshot and the coach's views here; only
  // with ?e2e in the address, so the app never keeps the event log otherwise.
  const probe: E2eProbe | null = new URLSearchParams(location.search).has('e2e')
    ? { events: [], snap: null, tutor: null, call: null }
    : null;
  if (probe) (window as unknown as { __dojo: E2eProbe }).__dojo = probe;

  const mixer = createMixer(ctx, { createSinkPlayer: createAudioElementSink });
  // Each deck plays through its FX pad into its mixer channel.
  const fx = {
    A: createDeckFx(ctx, mixer.channel('A').input),
    B: createDeckFx(ctx, mixer.channel('B').input),
  };
  const players = {
    A: createDeckPlayer(ctx, fx.A.input),
    B: createDeckPlayer(ctx, fx.B.input),
  };
  // Trick scoring: the engine watches control values (never key presses) and the HUD shows what it scores.
  // The coach is made further down; the closure reaches it once it exists.
  // eslint-disable-next-line prefer-const
  let coach: ReturnType<typeof createCharacter>;
  /** The lesson strip's hooks, set once the decks and the strip coach exist: place it, his mood, his jacket. */
  const lesson: {
    place?: (on: boolean) => void;
    mood?: (mood: 'cheer' | 'celebrate' | 'hmm') => void;
    belt?: (belt: ReturnType<typeof beltFor>) => void;
  } = {};
  const trickList = createTrickList({ onCall: (ask) => caller.request(ask) });
  // "Syncing…" / "Synced!" in the header's gap beside the coach, while the decks come together (free play only).
  const sync = createSyncStatus();
  const tricks = createTricks({
    onMood: (mood) => coach?.setMood(mood),
    onOpenList: (part) => trickList.open(part),
    // A landed trick's next-star tip comes from the coach himself (Nico), unless he's already saying something (a
    // call, a lesson) or there's no gap beside him: then the trick card carries it.
    onTip: (tip) => {
      const room = coachSlot.dataset.syncRoom;
      if (!room || room === 'none' || !coachCall.el.hidden || tutor.isOn() || autoMix.isOn()) return false;
      coachSay.say(tip);
      return true;
    },
  });
  const coachSay = createCoachSay();
  // Lessons: the coach reads the same snapshots and engine events, one instruction at a time; it never
  // touches the music.
  const tutorial = createTutorial({
    onPick: (group, at) => tutor.startGroup(group, at),
    getProgress: () => tutor.progress(),
    onStop: () => tutor.stop(),
    onSkip: () => tutor.skip(),
    onRestart: () => tutor.restart(),
    onDismiss: () => tutor.dismiss(),
    onReset: () => {
      // The coach first, so the quiet decks read as a fresh start, not a bail.
      tutor.reset();
      resetDecks();
    },
    onGoTo: (lesson) => {
      tutor.goTo(lesson);
      resetDecks();
    },
  });
  const marks = createCoachMarks(root);
  /** The lesson step the coach last selected a deck for. */
  let lastStep: string | null = null;
  /** The open step whose controls are marked (null while a card waits), and the latest snapshot to check them on. */
  let markView: { trick: TrickId | null; stepId: string | null; out: DeckId | null } | null = null;
  let lastSnap: Snapshot | null = null;
  /** A lesson is running, so the engine only practises. */
  let practising = false;
  const tutor = createTutor({
    onChange: (view) => {
      if (probe) probe.tutor = view;
      lesson.place?.(view.on);
      tutorial.render(view);
      // The coach's jacket wears the colour of the last lesson group the DJ has finished.
      coach?.setBelt(beltFor(tutor.progress()));
      lesson.belt?.(beltFor(tutor.progress()));
      // Point at the controls the open step needs; nothing while a card waits for OK.
      const targets = view.card ? [] : targetsFor(view.trick, view.stepId, view.out);
      markView = view.card ? null : view;
      // Only what's still left: a control whose part of the step is already done loses its ring.
      marks.set(markView ? pendingTargets(view.trick, view.stepId, view.out, lastSnap) : []);
      // A new step whose controls are all on one deck selects that deck, so its keys (S, Space, N...) act there.
      const stepKey = view.card ? null : `${view.trick}:${view.stepId}:${view.out}`;
      if (stepKey && stepKey !== lastStep && !PICK_STEPS.has(view.stepId ?? '')) {
        const sides = new Set(targets.filter((x) => x.control !== 'crossfader-end').map((x) => x.deck).filter((d) => d !== null));
        if (sides.size === 1) shortcuts?.activate([...sides][0]);
      }
      lastStep = stepKey ?? lastStep;
    },
    onMood: (mood) => {
      coach?.setMood(mood);
      lesson.mood?.(mood);
    },
    // A failed try starts both tracks again from the top, so every retry begins from the same setup.
    onRetry: (out) => restartForRetry(out),
    onAct: (act, side) => {
      if (act === 'detune-in') detune(side);
    },
    // A new lesson after a landed or skipped one: the music keeps going, but EQs go flat and FX off.
    onNextLesson: () => resetKnobs(),
    storage: (() => {
      try {
        return localStorage;
      } catch {
        return undefined;
      }
    })(),
  });
  // Free play: now and then the coach calls a trick; landing it in time boosts it. Quiet while a lesson runs.
  const coachCall = createCoachCall({ onDismiss: () => caller.dismiss() });
  const caller = createTrickCaller({
    onChange: (view) => {
      if (probe) probe.call = view;
      engine.setCall(view.status === 'open' ? view.call : null);
      coachCall.render(view);
      // A call takes the coach's voice: his tip makes way.
      if (!coachCall.el.hidden) coachSay.clear();
      if (view.status === 'landed') coach?.setMood('cheer');
    },
  });
  const engine = createTrickEngine((e) => {
    if (probe) {
      const s = probe.snap;
      probe.events.push({ ...e, at: clock(), beatA: s ? beatAt(s.decks.A) : null, beatB: s ? beatAt(s.decks.B) : null });
    }
    // In a lesson nothing scores and no trick bars show: the popup stays quiet and the coach's steps say what to do.
    // Nor while the coach mixes by himself (Nico: no scoring in auto mix).
    if (!tutor.isOn() && !autoMix.isOn()) {
      tricks.handle(e);
      // "Synced!" comes from the guide once the kicks lock, not from Marsta! landing (★ lands with them 1/8 beat apart).
      if (e.type === 'progress') sync.progress(e.items);
    }
    tutor.trick(e);
    caller.trick(e);
    battle.trick(e);
  });
  const note: typeof engine.note = (e) => {
    engine.note(e);
    tutor.note(e);
    caller.note(e);
    autoMix.note(e);
  };
  const clock = () => performance.now() / 1000;
  const sampled = {
    A: tapPlayer(players.A, 'A', note, clock),
    B: tapPlayer(players.B, 'B', note, clock),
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
  // The desktop app's main process runs the same helper (electron/main.ts), so its build turns it on too.
  const youtube =
    (import.meta.env.DEV || import.meta.env.VITE_DESKTOP === '1') && import.meta.env.VITE_FEATURE_YOUTUBE === '1';
  const genresOn = import.meta.env.VITE_FEATURE_GENRES === '1';
  if (youtube) {
    streams.push({
      descriptor: YOUTUBE_DESCRIPTOR,
      link: {
        open: () => createYouTubeSource({ fetch: (...args) => fetch(...args) }),
        parse: youtubeLinkPath,
        label: 'Video or playlist link',
        hint: 'Paste a youtube.com or youtu.be link.',
        invalid: "That isn't a YouTube video or playlist link",
        useLabel: 'Use this playlist',
        autoUse: true,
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
  /** Which button an entry belongs to: Local (the Samples too), Cloud or Stream. */
  const kindOf = (e: Entry): Shelf =>
    e.kind === 'samples' || e.kind === 'local' ? 'local' : isStream(e.folder?.sourceId ?? '') ? 'stream' : 'cloud';
  /** Local shows DoJo's own Samples until a folder is picked; its right-click menu switches back and forth. */
  let localSamples = true;
  // Each deck's crate shows its Local, Cloud or Stream crate, as last used.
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
    const added = registry.addLocal(files);
    if (!added) {
      crates[folderFor].open();
      crates[folderFor].say('That folder has no MP3, WAV, OGG, FLAC or M4A files. Try another one.');
      return;
    }
    keepOnly(added);
    localSamples = false;
    showShelf(folderFor, 'local');
  });

  /** Restores remembered cloud crates once, keeping one per button. */
  const start = () => {
    registry.start();
    for (const kind of ['cloud', 'stream'] as const) {
      for (const e of extraCrates(registry.list(), kind, kindOf)) registry.remove(e.crate.id);
    }
  };
  /** One crate per button: a new folder or playlist replaces the one before. */
  const keepOnly = (entry: Entry) => {
    for (const e of registry.list()) {
      if (e !== entry && e.kind !== 'samples' && kindOf(e) === kindOf(entry)) registry.remove(e.crate.id);
    }
  };
  const folderCrate = () => registry.list().filter((e) => e.kind === 'local').at(-1);
  const samplesCrate = () => registry.list().find((e) => e.kind === 'samples');
  const crateFor = (shelf: Shelf) =>
    shelf === 'local' ? ((!localSamples && folderCrate()) || samplesCrate()) : shelfCrate(registry.list(), shelf, kindOf);
  /** Local shows the Samples now (none picked, or chosen in its menu). */
  const showingSamples = () => crateFor('local')?.kind === 'samples';
  /** The shelf a deck's crate shows: its own, or Local (the Samples) while that one has nothing. */
  const shownShelf = (side: 'A' | 'B'): Shelf => (crateFor(shelves[side]) ? shelves[side] : 'local');
  /** Turns this deck's crate to a button's crate and opens it there. */
  const showShelf = (side: 'A' | 'B', shelf: Shelf) => {
    start();
    shelves[side] = shelf;
    saveShelves(storage, shelves);
    syncCrates();
    crates[side === 'A' ? 'B' : 'A'].close();
    const opener = decks[side].el.querySelector<HTMLElement>('.dojo-deck-pick') ?? undefined;
    const entry = crateFor(shelf);
    if (entry) crates[side].show(entry.crate.id, opener);
    else crates[side].open(opener);
    crates[side].refresh();
  };
  const sheetOptions = {
    store,
    onPickFolder(folder: { sourceId: string; path: string; name: string; deckId: 'A' | 'B' }) {
      start();
      const added = registry.addCloud({ sourceId: folder.sourceId, path: folder.path, name: folder.name });
      // Crates are shared: the new one is on both decks; this deck opens on it.
      if (added) {
        keepOnly(added);
        showShelf(folder.deckId, kindOf(added));
      } else {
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
  const browse = (side: 'A' | 'B') => {
    start();
    crates[side === 'A' ? 'B' : 'A'].close();
    crates[side].toggle(decks[side].el.querySelector<HTMLElement>('.dojo-deck-pick') ?? undefined);
  };
  /** Audio clock to speakers: decks draw, and the trick engine judges, where the music is heard. */
  const heardLatency = () => (ctx.baseLatency || 0) + (ctx.outputLatency || 0);
  // The beatmatch view in each deck bar while its record is pushed or scratched, or it is nudged.
  const matchViews = { A: createMatchView({ id: 'A', clock }), B: createMatchView({ id: 'B', clock }) };
  const deckA = createDeck({
    id: 'A',
    player: players.A,
    onActivate: () => shortcuts.activate('A'),
    onBrowse: () => browse('A'),
    fx: fx.A,
    onSync: () => {
      battle.trySync();
      note({ t: clock(), deck: 'A', type: 'sync' });
    },
    canSync: () => battle.canSync(),
    onTempo: () => note({ t: clock(), deck: 'A', type: 'tempo' }),
    latency: heardLatency,
    match: matchViews.A,
  });
  const deckB = createDeck({
    id: 'B',
    player: players.B,
    onActivate: () => shortcuts.activate('B'),
    onBrowse: () => browse('B'),
    fx: fx.B,
    onSync: () => {
      battle.trySync();
      note({ t: clock(), deck: 'B', type: 'sync' });
    },
    canSync: () => battle.canSync(),
    onTempo: () => note({ t: clock(), deck: 'B', type: 'tempo' }),
    latency: heardLatency,
    match: matchViews.B,
  });
  decks = { A: deckA, B: deckB };
  deckA.setPeer(deckB);
  deckB.setPeer(deckA);
  const sampler = startSampler(
    {
      sample: (snap) => {
        if (probe) probe.snap = snap;
        // A lesson starting takes the decks back from auto mix, and either ends a survival set.
        if (tutor.isOn() && autoMix.isOn()) autoMix.stop();
        if ((tutor.isOn() || autoMix.isOn()) && survival.isOn()) survival.stop();
        if ((tutor.isOn() || autoMix.isOn() || survival.isOn()) && battle.isOn()) stopBattle();
        // A lesson is practice: tricks still earn its stars, but the set score and heat stay put. Auto mix scores
        // nothing either.
        if ((tutor.isOn() || autoMix.isOn()) !== practising) {
          practising = tutor.isOn() || autoMix.isOn();
          engine.setPractice(practising);
          if (practising) {
            tricks.clear();
            sync.clear();
            coachSay.clear();
          }
        }
        engine.setMudOk(tutor.mudOk());
        engine.setSoloMarsta(tutor.soloMarsta());
        engine.sample(snap);
        survival.sample(snap.t, engine.getState().score, snap.decks.A.playing || snap.decks.B.playing);
        battle.sample(snap);
        tutor.sample(snap);
        matchViews.A.sample(snap);
        matchViews.B.sample(snap);
        lastSnap = snap;
        if (markView) marks.set(pendingTargets(markView.trick, markView.stepId, markView.out, snap));
        caller.setPaused(tutor.isOn() || autoMix.isOn() || battle.isOn());
        caller.sample(snap);
        autoMix.sample(snap);
      },
    },
    { players: sampled, decks, mixer, latency: heardLatency, selected: () => shortcuts?.getActive() ?? 'A' },
    clock,
  );
  // Snaps and slams are sampled the moment they happen, so a cut on the beat is timed exactly (Kat!, Chop!).
  tapMixer(mixer, sampler.around);

  /** The other deck's BPM as it plays now (tempo included), for the crate's chips. */
  const playingBpm = (deck: typeof deckA): number | null => {
    const bpm = deck.getBpm();
    return bpm ? bpm * (1 + deck.getTempoPercent() / 100) : null;
  };
  const loadPick = (
    side: 'A' | 'B',
    { source, track, album }: Pick<CratePick, 'track'> & { source: { id: string }; album?: Album },
  ) => {
    const entry = registry.get(source.id);
    if (!entry) return;
    const look = album ? tapeLook(album, track.key) : null;
    if (entry.kind === 'local') {
      void entry.crate.open(track.key).then((blob) => decks[side].load(new File([blob], track.title), look));
    } else {
      void decks[side].loadRemote(
        track.title,
        (onProgress, signal) => entry.crate.open(track.key, { onProgress, signal }),
        entry.sourceName,
        look,
      );
    }
  };
  // One index over every crate, browsed by genre whatever the folder layout. Behind a flag for now:
  // `VITE_FEATURE_GENRES=1 npm run dev` brings back the Genres tag and the G key.
  const genres = !genresOn ? null : createGenreBrowser({
    getSources: () => registry.list().map((e) => e.crate),
    getPeerBpm: (side) => playingBpm(side === 'A' ? deckB : deckA),
    getPeerKey: (side) => (side === 'A' ? deckB : deckA).getKey(),
    onLoad: (side, pick) => loadPick(side, { source: { id: pick.sourceId }, track: pick.track, album: pick.album }),
    // Only on the DJ's tap: artist names go to MusicBrainz (allowed in the CSP in index.html).
    artistGenres: createArtistGenres({
      lookup: createMusicBrainzLookup({ fetch: (...args) => fetch(...args) }),
      storage,
    }),
  });
  /** Choice rows for the sources a button can open, only when there is more than one to choose from. */
  const choiceRows = (list: SourceEntry[], current: string, choose: (id: string) => void): CrateMenuItem[] => {
    const liveIds = live(list);
    if (liveIds.length < 2) return [];
    return list
      .filter((s) => liveIds.includes(s.descriptor.id))
      .map((s) => ({
        kind: 'choice',
        label: s.descriptor.displayName,
        checked: s.descriptor.id === current,
        onPress: () => choose(s.descriptor.id),
      }));
  };
  /** The button's current crate, as plain text: a new folder or link replaces it, so it needs no Remove. */
  const currentName = (shelf: Shelf): CrateMenuItem[] => {
    const entry = crateFor(shelf);
    return entry ? [{ kind: 'current', label: entry.crate.name }] : [];
  };
  const refreshCrates = () => {
    crates.A.refresh();
    crates.B.refresh();
  };
  const nameOf = (list: SourceEntry[], id: string) => list.find((s) => s.descriptor.id === id)?.descriptor.displayName ?? '';
  const pickLocal = (side: 'A' | 'B') => {
    folderFor = side;
    folderInput.click();
  };
  const pickCloud = (side: 'A' | 'B') => {
    crates[side].close();
    cloudSheet.open(side, choice.cloud);
  };
  /**
   * A pasted Stream link: a playlist becomes the Stream crate (replacing the last one) and this
   * deck shows it; a single video loads straight into the deck. Resolves to an error, or null.
   */
  const setStreamLink = async (side: 'A' | 'B', text: string): Promise<string | null> => {
    const entry = streams.find((s) => s.descriptor.id === choice.stream);
    const target = entry?.link?.parse(text);
    if (!entry?.link || !target) return entry?.link?.invalid ?? "That link doesn't work here";
    const source = entry.link.open();
    let listing;
    try {
      listing = target.direct || !source.listEach ? await source.list(target.path) : await firstPage(source, target.path);
    } catch (err) {
      return err instanceof Error && err.message ? err.message : "Couldn't read that link. Try again.";
    }
    if (target.direct) {
      const file = listing.files[0];
      if (!file) return 'That video is not available.';
      void decks[side].loadRemote(
        file.name.replace(/\.[a-z0-9]{2,4}$/i, ''),
        (onProgress, signal) => source.download(file.path, { onProgress, signal }),
        source.descriptor.displayName,
      );
      crates[side].close();
      return null;
    }
    start();
    const added = registry.addCloud({ sourceId: entry.descriptor.id, path: target.path, name: listing.title ?? 'Playlist' });
    if (!added) return "Couldn't open that playlist. Try again.";
    keepOnly(added);
    showShelf(side, 'stream');
    return null;
  };
  /**
   * A playlist's title, from its first tracks: the crate opens on them while the rest are
   * still being listed (the helper keeps listing, and the crate's own listing picks it up).
   */
  const firstPage = (source: MusicSource, path: string): Promise<Listing> => {
    const stop = new AbortController();
    return new Promise<Listing>((resolve, reject) => {
      source.listEach!(
        path,
        (files, title) => resolve({ title, folders: [], files }),
        stop.signal,
      ).then(resolve, reject);
    }).finally(() => stop.abort());
  };
  const actionsFor = (side: 'A' | 'B'): CrateAction[] => {
    const local: CrateAction = {
      label: 'Local',
      title: () => {
        if (!showingSamples()) return `Local: ${crateFor('local')?.crate.name ?? ''}. Right-click to change`;
        return folderCrate() ? "Local: DoJo's samples. Right-click to change" : "DoJo's samples. Press again to pick a folder on this device";
      },
      active: () => shownShelf(side) === 'local',
      // Showing the samples with no folder picked: a press on Local picks one, as it did before there were samples.
      onPress: () => (shownShelf(side) === 'local' && showingSamples() && !folderCrate() ? pickLocal(side) : showShelf(side, 'local')),
      menu: () => {
        const folder = folderCrate();
        const items: CrateMenuItem[] = [
          {
            kind: 'choice',
            label: 'Samples',
            checked: showingSamples(),
            onPress: () => {
              localSamples = true;
              showShelf(side, 'local');
            },
          },
        ];
        if (folder) {
          items.push({
            kind: 'choice',
            label: folder.crate.name,
            checked: !showingSamples(),
            onPress: () => {
              localSamples = false;
              showShelf(side, 'local');
            },
          });
        }
        items.push({ kind: 'choice', label: 'Choose a folder…', onPress: () => pickLocal(side) });
        return { title: 'Local opens', items };
      },
    };
    const cloud: CrateAction = {
      label: 'Cloud',
      title: () => {
        const entry = crateFor('cloud');
        return entry ? `Cloud: ${entry.crate.name}. Right-click to change` : `Pick a ${nameOf(sources, choice.cloud)} folder`;
      },
      active: () => shownShelf(side) === 'cloud',
      onPress: () => {
        start();
        if (crateFor('cloud')) showShelf(side, 'cloud');
        else pickCloud(side);
      },
      menu: () => ({
        title: 'Cloud opens',
        items: [
          ...choiceRows(sources, choice.cloud, (id) => {
            choice.cloud = id;
            saveButtonChoice(storage, choice);
            refreshCrates();
          }),
          ...currentName('cloud'),
          { kind: 'choice', label: 'Choose a folder…', onPress: () => pickCloud(side) },
        ],
      }),
    };
    const stream: CrateAction = {
      label: 'Stream',
      title: () => {
        const entry = crateFor('stream');
        return entry ? `Stream: ${entry.crate.name}. Right-click to change` : `Paste a ${nameOf(streams, choice.stream)} link`;
      },
      active: () => shownShelf(side) === 'stream',
      onPress: () => {
        start();
        if (crateFor('stream')) showShelf(side, 'stream');
        else crates[side].openMenu('Stream');
      },
      menu: () => ({
        title: 'Stream opens',
        items: [
          ...choiceRows(streams, choice.stream, (id) => {
            choice.stream = id;
            saveButtonChoice(storage, choice);
            refreshCrates();
          }),
          ...currentName('stream'),
          {
            kind: 'field',
            label: `${nameOf(streams, choice.stream)} link`,
            placeholder: 'Paste a playlist link',
            submit: 'Set',
            busy: 'Reading the link…',
            onSubmit: (text) => setStreamLink(side, text),
          },
        ],
      }),
    };
    // No stream source in this build (YouTube is local-dev only): no Stream button.
    return streams.length ? [local, cloud, stream] : [local, cloud];
  };
  const openGenres = (side: 'A' | 'B') => {
    if (!genres) return;
    start();
    crates.A.close();
    crates.B.close();
    genres.open(side);
  };
  /** Esc in or over a crate: close both decks' crates. */
  function closeCrates() {
    crates.A.close();
    crates.B.close();
  }
  const makeCrate = (side: 'A' | 'B') =>
    createCrate({
      side,
      sources: [],
      getPeerBpm: () => playingBpm(side === 'A' ? deckB : deckA),
      onLoad: (pick) => loadPick(side, pick),
      closeOnLoad: true,
      onEscape: closeCrates,
      actions: actionsFor(side),
      tags: genres ? [{ label: 'Genres', key: 'G', onPress: () => openGenres(side) }] : [],
    });
  crates = { A: makeCrate('A'), B: makeCrate('B') };
  // Esc closes every open crate, wherever focus is, and does nothing else with that press (a phone's
  // FX card, the key list). A dialog (Genres, Trick list, Teach me, the source sheet, the key list) keeps
  // its own Esc; inside a crate, the crate's handler calls `closeCrates` after closing any open menu.
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented || !(crates.A.isOpen() || crates.B.isOpen())) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest(`.dojo-crate, ${CRATE_ESC_SKIP}`)) return;
      e.preventDefault();
      e.stopPropagation();
      closeCrates();
    },
    true,
  );
  function syncCrates() {
    for (const side of ['A', 'B'] as const) {
      const entry = crateFor(shownShelf(side));
      crates[side].setSources(entry ? [entry.crate] : []);
    }
  }
  registry.subscribe(syncCrates);
  registry.subscribe(() => genres?.refresh());
  // The chips compare with the other deck, so refresh when it changes BPM or tempo.
  deckB.onChange(() => crates.A.refresh());
  deckA.onChange(() => crates.B.refresh());
  // The Genres card's chips and 'Key fits' compare with the other deck too.
  deckA.onChange(() => genres?.refresh());
  deckB.onChange(() => genres?.refresh());
  /** The tutorial's fresh start: `out` plays from the top with its fader up, the other waits at its start, silent. */
  function restartForRetry(out: 'A' | 'B') {
    const incoming = out === 'A' ? 'B' : 'A';
    players[incoming].pause();
    players[incoming].seek(0);
    players[out].seek(0);
    if (players[out].state !== 'playing') players[out].play();
    mixerPanel.channels[out].reset(0.8);
    mixerPanel.channels[incoming].reset(0);
    mixerPanel.crossfader.setValue(0);
  }
  /** The by-ear lesson's setup: the coach knocks `side`'s tempo 4 to 8% off the match, inside the slider's reach. */
  function detune(side: 'A' | 'B') {
    const deck = decks[side];
    const peer = decks[side === 'A' ? 'B' : 'A'];
    const own = deck.getBpm();
    const theirs = peer.getBpm();
    const match = own && theirs ? syncTempoPercent(own, theirs, peer.getTempoPercent()) : deck.getTempoPercent();
    const amount = 4 + Math.random() * 4;
    let sign = Math.random() < 0.5 ? -1 : 1;
    if (Math.abs(match + sign * amount) > MAX_TEMPO_PERCENT) sign = -sign;
    deck.setTempo(match + sign * amount);
  }
  /** Between lessons: every EQ flat and every FX pad off; tracks, faders, tempo and crossfader stay. */
  function resetKnobs() {
    for (const side of ['A', 'B'] as const) {
      (side === 'A' ? deckA : deckB).resetFx();
      mixerPanel.channels[side].resetEqs();
    }
  }
  /** The tutorial's Reset: both tracks paused at the top, every deck, FX and mixer control back to its start. */
  function resetDecks() {
    for (const side of ['A', 'B'] as const) {
      (side === 'A' ? deckA : deckB).reset();
      mixerPanel.channels[side].reset(0.8);
    }
    mixerPanel.crossfader.setValue(0);
  }
  const mixerPanel = createMixerPanel({ mixer, onActivate: (id) => shortcuts.activate(id) });

  // Auto mix (P, or the header's switch): the coach puts his shades on and mixes from the crates by himself,
  // moving the real controls. Any touch on a deck, the mixer or a crate hands the mix back (Nico).
  /** Each track auto mix may pick, by its choice id: its crate, the track and its album (for the record's colours). */
  let choices = new Map<string, { crateId: string; track: Album['tracks'][number]; album: Album }>();
  /** Every track in every crate, for auto mix's next track and a battle's pick card. */
  function crateTracks(): TrackChoice[] {
    choices = new Map();
    const list: TrackChoice[] = [];
    for (const e of registry.list()) {
      for (const album of e.crate.state().albums) {
        for (const track of album.tracks) {
          const id = `${e.crate.id}\n${track.key}`;
          choices.set(id, { crateId: e.crate.id, track, album });
          list.push({ id, title: track.title, bpm: track.bpm, key: track.musicKey });
        }
      }
    }
    return list;
  }
  function loadChoice(deck: 'A' | 'B', id: string) {
    const choice = choices.get(id);
    if (choice) loadPick(deck, { source: { id: choice.crateId }, track: choice.track, album: choice.album });
  }
  const autoMixButton = createAutoMixButton({ onToggle: () => toggleAutoMix() });
  const autoMixStatus = createAutoMixStatus();
  const autoMix = createAutoMix({
    hands: {
      tracks: () => crateTracks(),
      load: (deck, id) => loadChoice(deck, id),
      control: (part: Part, deck) =>
        part === 'crossfader'
          ? mixerPanel.crossfader
          : part === 'fader'
            ? mixerPanel.channels[deck].volume
            : mixerPanel.channels[deck].eq[part],
      togglePlay: (deck) => decks[deck].togglePlay(),
      cueAt(deck, seconds) {
        players[deck].seek(seconds);
        players[deck].setCue();
      },
      setTempo: (deck, percent) => decks[deck].setTempo(percent),
      nudge: (deck, direction) => decks[deck].nudge(direction),
      later: (ms, fn) => void window.setTimeout(fn, ms),
    },
    onChange: (view: AutoMixView) => {
      const was = autoMixButton.el.getAttribute('aria-pressed') === 'true';
      autoMixButton.setOn(view.on);
      autoMixStatus.render(view);
      coach?.setShades(view.on);
      if (view.on && !was) {
        // He takes over: lessons, calls and tips make way, and nothing scores while he plays.
        if (tutor.isOn()) tutor.stop();
        caller.dismiss();
        tricks.clear();
        sync.clear();
        coachSay.clear();
        closeCrates();
      }
    },
  });
  function toggleAutoMix() {
    if (!autoMix.isOn()) start();
    if (!autoMix.isOn() && battle.isOn()) stopBattle();
    autoMix.toggle();
  }

  // Survival (V, or the header's switch; Nico): a points goal that keeps rising. Banked lines keep the DJ up with it;
  // under half the goal for five minutes in a row and the music stops and the set is over.
  const survivalButton = createSurvivalButton({ onToggle: () => toggleSurvival() });
  const survivalMeter = createSurvivalMeter();
  const survivalOut = createSurvivalOut({
    onAgain: () => {
      survivalOut.hide();
      startSurvival();
    },
    onClose: () => {
      survivalOut.hide();
      survival.stop();
    },
  });
  // ?e2e&survival-fast: a 2 s warm-up and 4 s in the danger zone, so the end-to-end test sees a set end.
  const fastSurvival = probe !== null && new URLSearchParams(location.search).has('survival-fast');
  const survival = createSurvival({
    ...(fastSurvival ? { warmupSeconds: 2, dangerSeconds: 4 } : {}),
    storage: (() => {
      try {
        return localStorage;
      } catch {
        return undefined;
      }
    })(),
    onChange: (view: SurvivalView) => {
      survivalMeter.render(view);
      survivalButton.setOn(view.phase === 'waiting' || view.phase === 'running');
      root.dataset.survival = view.phase === 'off' ? 'off' : 'on';
      const subtitle = root.querySelector('.app-subtitle');
      if (subtitle) subtitle.innerHTML = `DJ trainer<br>${view.phase === 'off' ? 'Free play' : 'Survival'}`;
    },
    onOut: (view) => {
      // Everything stops: both decks pause, the call goes, and the card says how long the DJ lasted.
      for (const side of ['A', 'B'] as const) if (players[side].state === 'playing') players[side].pause();
      caller.dismiss();
      coach?.setMood('hmm');
      survivalOut.show(view);
    },
  });
  function startSurvival() {
    if (battle.isOn()) stopBattle();
    if (autoMix.isOn()) autoMix.stop();
    if (tutor.isOn()) tutor.stop();
    start();
    survival.start(engine.getState().score);
  }
  function toggleSurvival() {
    if (survivalOut.isOpen()) return;
    if (survival.isOn()) survival.stop();
    else startSurvival();
  }
  // The out card holds the keys: Enter goes again, Esc goes back to free play, the rest wait.
  document.addEventListener(
    'keydown',
    (e) => {
      if (!survivalOut.isOpen() || e.key === 'Tab') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      if (e.key === 'Enter') {
        survivalOut.hide();
        startSurvival();
      } else if (e.key === 'Escape') {
        survivalOut.hide();
        survival.stop();
      }
    },
    true,
  );
  // Two DJs, one desk, in two formats (src/game/battle/). Co-op (O, Nico's): whoever's track is on picks the other's
  // next one; a Nasty on your turn costs one of three lives. Battle (B, his dad Paul's club format): each picks their
  // own track and mixes it into the other's; the crowd judges with yays and boos.
  /** The coach's bubble placement, once the header exists. */
  // eslint-disable-next-line prefer-const
  let placeBubble: (() => void) | undefined;
  const battleButtons = {
    coop: createBattleButton({ format: 'coop', onToggle: () => toggleBattle('coop') }),
    battle: createBattleButton({ format: 'battle', onToggle: () => toggleBattle('battle') }),
  };
  const battleScore = createBattleScore();
  const trackTitle = (side: 'A' | 'B') => {
    const name = decks[side].el.querySelector('.dojo-deck-track')?.textContent?.trim() ?? '';
    return name.replace(/\.(mp3|wav|flac|ogg|opus|m4a|aac|aiff?)$/i, '').replace(/[-_]+/g, ' ') || `deck ${side}`;
  };
  const battleTurn = createBattleTurn({
    title: (side) => (battle.view().mixer === side && battle.view().pick?.title) || trackTitle(side),
  });
  const crowd = createCrowd(() => ctx);
  const BATTLE_NAMES = 'dojo.battle.names.v1';
  const savedNames = (): Record<'A' | 'B', string> | undefined => {
    try {
      const raw = localStorage.getItem(BATTLE_NAMES);
      const v = raw ? JSON.parse(raw) : null;
      return v && typeof v.A === 'string' && typeof v.B === 'string' ? v : undefined;
    } catch {
      return undefined;
    }
  };
  let lastBattle: { names: Record<'A' | 'B', string>; rule: BattleView['syncRule'] } | null = null;
  const startBattle = (names: Record<'A' | 'B', string>, rule: BattleView['syncRule']) => {
    lastBattle = { names, rule };
    try {
      localStorage.setItem(BATTLE_NAMES, JSON.stringify(names));
    } catch {
      // Private mode: the names just aren't kept.
    }
    battle.start(names, rule);
  };
  const battleCards = createBattleCards({
    names: savedNames(),
    onStart: startBattle,
    onChoose: (id) => battle.choose(id),
    onGo: () => battle.go(),
    onRematch: () => lastBattle && startBattle(lastBattle.names, lastBattle.rule),
    onSwap: () => lastBattle && startBattle({ A: lastBattle.names.B, B: lastBattle.names.A }, lastBattle.rule),
    onDone: () => stopBattle(),
    trackTitle: (side) => trackTitle(side),
  });
  // ?e2e&battle-coin=A: deck A always opens, so the end-to-end test knows whose turn it is.
  const battleCoin = probe ? new URLSearchParams(location.search).get('battle-coin') : null;
  const battle = createBattle({
    ...(battleCoin === 'A' || battleCoin === 'B' ? { coin: () => battleCoin } : {}),
    hands: {
      tracks: (): BattleTrack[] => crateTracks(),
      loaded: () => [trackTitle('A'), trackTitle('B')],
      load: (deck, id) => loadChoice(deck, id),
      park(deck) {
        // Paused at the top with its fader down; the tempo the DJ set stays, so the next try starts matched.
        players[deck].pause();
        players[deck].seek(0);
        players[deck].setCue();
        mixerPanel.channels[deck].reset(0);
      },
      takeOver(deck) {
        players[deck].seek(0);
        mixerPanel.channels[deck].reset(0.8);
        mixerPanel.crossfader.setValue(0);
        if (players[deck].state !== 'playing') decks[deck].togglePlay();
      },
      stopAll() {
        for (const side of ['A', 'B'] as const) if (players[side].state === 'playing') players[side].pause();
      },
      sound: (kind) => crowd.play(kind),
    },
    onChange: (view: BattleView) => {
      if (probe) probe.battle = view;
      const on = view.phase !== 'off';
      battleButtons.coop.setOn(on && view.format === 'coop');
      battleButtons.battle.setOn(on && view.format === 'battle');
      const shown = on && view.phase !== 'setup' ? 'on' : 'off';
      if (root.dataset.battle !== shown) {
        root.dataset.battle = shown;
        // The header changed shape: the turn bubble's gap beside the coach is measured again.
        requestAnimationFrame(() => placeBubble?.());
      }
      battleScore.render(view);
      battleTurn.render(view);
      battleCards.render(view, () => battle.options());
      decks.A.refreshSync();
      decks.B.refreshSync();
      if (view.phase === 'over') coach?.setMood(view.winner ? 'celebrate' : 'hmm');
      else if (view.nasty && view.phase === 'mix') coach?.setMood('hmm');
    },
  });
  // The pick card follows the crates as they fill (tracks found, BPMs read).
  registry.subscribe(() => {
    if (battle.view().phase === 'pick') battleCards.refreshPick(battle.options());
  });
  function stopBattle() {
    battle.stop();
  }
  function openBattle(format: BattleFormat) {
    if (autoMix.isOn()) autoMix.stop();
    if (tutor.isOn()) tutor.stop();
    if (survival.isOn()) survival.stop();
    survivalOut.hide();
    caller.dismiss();
    coachSay.clear();
    closeCrates();
    start();
    battle.setup(format);
  }
  /** The switch for `format`: ends that one, or opens its setup (ending the other format if it was on). */
  function toggleBattle(format: BattleFormat) {
    const was = battle.isOn() ? battle.view().format : null;
    if (was) stopBattle();
    if (was !== format) openBattle(format);
  }
  // A card holds the keys while it's up: Enter, Esc and the pick's ↑/↓; typing in the names goes through.
  document.addEventListener(
    'keydown',
    (e) => {
      if (!battleCards.isOpen() || e.repeat) return;
      if (!battleCards.key(e)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true,
  );
  // Hands back: a press or scroll on a deck, the mixer or a crate, or any deck or mixer key.
  const handBack = (e: Event) => {
    if (!e.isTrusted || !autoMix.isOn()) return;
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest('.app-stage, .dojo-crate')) autoMix.stop();
  };
  document.addEventListener('pointerdown', handBack, true);
  document.addEventListener('wheel', handBack, { capture: true, passive: true });
  document.addEventListener(
    'keydown',
    (e) => {
      if (!e.isTrusted || !autoMix.isOn()) return;
      const action = resolveShortcut(e, false);
      const fxKey = !e.ctrlKey && !e.metaKey && !e.altKey && ['t', 'y'].includes(e.key.toLowerCase());
      if (fxKey || (action && !['autoMix', 'sheet', 'closeSheet', 'hints', 'genres'].includes(action.type))) autoMix.stop();
    },
    true,
  );

  const sheet = createShortcutSheet({ rows: genres ? SHORTCUTS : SHORTCUTS.filter((r) => !r.keys.includes('G')) });
  shortcuts = createShortcuts({
    decks: { A: deckA, B: deckB },
    crossfader: mixerPanel.crossfader,
    mixer: mixerPanel,
    sheet,
    ...(genres ? { onGenres: (side: 'A' | 'B') => (genres.isOpen() ? genres.close() : openGenres(side)) } : {}),
    onHints: () => hints.toggle(),
    onAutoMix: () => toggleAutoMix(),
    onSurvival: () => toggleSurvival(),
    onBattle: () => toggleBattle('battle'),
    onCoop: () => toggleBattle('coop'),
  });
  shortcuts.install();
  // Hold T / Y: deck A / B's effect under the mouse; tap: Bypass.
  if (deckA.fxPad && deckB.fxPad) {
    createFxKeys({ pads: { A: deckA.fxPad, B: deckB.fxPad }, keys: { A: 't', B: 'y' } }).install();
  }

  // Key hints: caps on the controls naming their keys. H or the header's Keys switch hides them.
  const hints = createKeyHints(root);
  const allKeys = document.createElement('button');
  allKeys.type = 'button';
  allKeys.className = 'app-all-keys';
  allKeys.setAttribute('aria-label', 'Key hints on the controls');
  allKeys.append(keyCap('H', { always: true }), ' Keys');
  allKeys.addEventListener('mousedown', (e) => e.preventDefault()); // keep Space for Play / pause
  allKeys.addEventListener('click', () => hints.toggle());
  // The full list of keys: the ? key, or this small link beside the switch.
  const keyList = document.createElement('button');
  keyList.type = 'button';
  keyList.className = 'app-key-list';
  keyList.setAttribute('aria-label', 'List every keyboard shortcut');
  keyList.append(keyCap('?', { always: true }), ' List');
  keyList.addEventListener('mousedown', (e) => e.preventDefault());
  keyList.addEventListener('click', () => sheet.toggle());
  // The two modifiers every glide key shares, said once here instead of on each control.
  const keyLegend = document.createElement('div');
  keyLegend.className = 'app-key-legend';
  const legendRow = (key: string, words: string) => {
    const row = document.createElement('span');
    row.className = 'app-key-legend-row';
    row.append(keyCap(key, { always: true }), ` ${words}`);
    return row;
  };
  keyLegend.append(legendRow('⇧', '×2 speed'), legendRow(IS_MAC ? '⌥' : 'Alt', 'Snap'));
  const renderHints = () => {
    allKeys.setAttribute('aria-pressed', String(hints.isOn()));
    keyLegend.hidden = !hints.isOn();
  };
  hints.onChange(renderHints);
  renderHints();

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
  // Trick cards (and the sync status when there's no gap beside the coach) hang over the DoJo logo at the top left
  // (Nico), so the score and heat stay in view.
  const popsHost = document.createElement('div');
  popsHost.className = 'app-pops';
  popsHost.append(tricks.pops);
  // The desktop app's download drops from the logo on hover (Nico), on a Mac or Windows PC's browser only:
  // not in the app itself, and not on touch screens (get-app.css).
  const os = import.meta.env.VITE_DESKTOP === '1' ? null : desktopOs(navigator as Platform);
  const logo = os ? createGetApp({ mark, os }).el : mark;
  tricks.board.prepend(survivalMeter.el, battleScore.el);
  brand.append(logo, subtitle, tricks.board, popsHost);
  coach = createCharacter({
    getLevel: () => mixer.getLevel(),
    isPlaying: () => players.A.state === 'playing' || players.B.state === 'playing',
    belt: beltFor(tutor.progress()),
    // A tap on the coach: a random call for the mix between the decks (not while he mixes himself).
    onTap: () => {
      if (!autoMix.isOn()) caller.request();
    },
  });
  const coachSlot = document.createElement('div');
  coachSlot.className = 'app-coach';
  const syncSlot = document.createElement('div');
  syncSlot.className = 'app-sync';
  syncSlot.append(coachSay.el, sync.el, autoMixStatus.el, battleTurn.el);
  coachSlot.append(coach.el, syncSlot, tutorial.bubble, coachCall.el);
  const boardSync = document.createElement('div');
  boardSync.className = 'app-sync-board';
  popsHost.append(boardSync);
  const tools = document.createElement('div');
  tools.className = 'app-tools';
  // The header's switches in two rows (Keys over List, Auto mix over Survival), like the key legend, so the tools fit
  // a 1100px window.
  const switches = document.createElement('div');
  switches.className = 'app-switches';
  switches.append(allKeys, keyList, autoMixButton.el, survivalButton.el, battleButtons.coop.el, battleButtons.battle.el);
  tools.append(tutorial.button, keyLegend, switches, sounds.el);
  header.append(brand, coachSlot, tools);
  // The coach's bubble grows sideways rather than down over the mixer. Where the header has room beside the coach
  // it is one short strip from the coach to the header's right edge; where it hasn't, it hangs under the header
  // over deck B only, never wider than that deck. The coach isn't always on the centre line, so it's measured.
  const placeCoachBubble = () => {
    const slot = coachSlot.getBoundingClientRect();
    const head = header.getBoundingClientRect();
    const right = deckB.el.getBoundingClientRect();
    const room = Math.round(head.right - slot.right - COACH_GAP);
    const wide = room >= COACH_ROOM_WIDE;
    const left = wide ? slot.width + COACH_GAP : right.left - slot.left;
    const width = wide ? room : Math.min(COACH_NARROW_MAX, head.right - right.left);
    coachSlot.dataset.room = wide ? 'wide' : 'narrow';
    coachSlot.style.setProperty('--bubble-left', `${Math.round(left)}px`);
    coachSlot.style.setProperty('--bubble-width', `${Math.max(0, Math.round(width))}px`);
    coachSlot.style.setProperty('--bubble-top', wide ? '0px' : `${Math.round(head.bottom - slot.top + COACH_GAP / 2)}px`);
    // The sync status sits in the empty gap beside the coach, never over the brand or the tools: right of the coach
    // where there's room, else left of it, else not at all.
    const toolsLeft = Math.min(...[...tools.children].map((c) => c.getBoundingClientRect()).filter((r) => r.width).map((r) => r.left), head.right);
    const brandRight = Math.max(...[...brand.children].map((c) => c.getBoundingClientRect()).filter((r) => r.width).map((r) => r.right), head.left);
    const rightRoom = Math.floor(toolsLeft - slot.right - 2 * COACH_GAP);
    const leftRoom = Math.floor(slot.left - brandRight - 2 * COACH_GAP);
    const side = rightRoom >= SYNC_MIN ? 'right' : leftRoom >= SYNC_MIN ? 'left' : 'none';
    coachSlot.dataset.syncRoom = side;
    // No gap beside the coach (phones, narrow windows): it lies over the score board instead, like the trick popup.
    const host = side === 'none' ? boardSync : syncSlot;
    if (sync.el.parentElement !== host) host.append(sync.el);
    if (autoMixStatus.el.parentElement !== host) host.append(autoMixStatus.el);
    coachSlot.style.setProperty('--sync-width', `${Math.max(0, Math.min(SYNC_MAX, side === 'left' ? leftRoom : rightRoom))}px`);
  };
  // Measured again whenever a bubble shows (it goes from no size to some), and when the window or header resizes.
  placeBubble = placeCoachBubble;
  const roomObserver = new ResizeObserver(placeCoachBubble);
  for (const box of [header, deckB.el, tutorial.bubble, coachCall.el, tools]) roomObserver.observe(box);

  // While a lesson runs, wherever the decks show the FX pad (not on phones), the lesson takes the pad's place: the
  // coach and his bubble on deck A, the lesson's progress and plan on deck B, on a black strip.
  const lessonCoach = createCharacter({
    getLevel: () => mixer.getLevel(),
    isPlaying: () => players.A.state === 'playing' || players.B.state === 'playing',
    belt: beltFor(tutor.progress()),
  });
  lesson.belt = (belt) => lessonCoach.setBelt(belt);
  let moodTimer: ReturnType<typeof setTimeout> | undefined;
  lesson.mood = (mood) => {
    lessonCoach.setMood(mood);
    clearTimeout(moodTimer);
    moodTimer = setTimeout(() => lessonCoach.setMood('neutral'), mood === 'celebrate' ? 3000 : 2200);
  };
  const stripQuery = window.matchMedia?.(LESSON_STRIP_QUERY);
  let lessonOn = false;
  lesson.place = (on: boolean) => {
    lessonOn = on;
    const strip = on && stripQuery?.matches === true;
    root.toggleAttribute('data-lesson-strip', strip);
    if (strip && tutorial.place() !== 'deck') {
      deckA.lessonSlot.replaceChildren(lessonCoach.el, tutorial.bubble);
      deckB.lessonSlot.replaceChildren(tutorial.side);
      tutorial.setPlace('deck');
    } else if (!strip && tutorial.place() === 'deck') {
      coachSlot.insertBefore(tutorial.bubble, coachCall.el);
      tutorial.setPlace('header');
    }
  };
  stripQuery?.addEventListener?.('change', () => lesson.place?.(lessonOn));
  lesson.place(tutor.isOn());

  const stage = document.createElement('div');
  stage.className = 'app-stage';
  stage.append(deckA.el, mixerPanel.el, deckB.el);

  root.replaceChildren(header, stage, crates.A.el, crates.B.el, folderInput, sheet.el, trickList.el, cloudSheet.el, ...(genres ? [genres.el] : []), tutorial.picker, survivalOut.el, battleCards.el);
}
