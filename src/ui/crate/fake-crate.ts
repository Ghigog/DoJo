import type { Album } from '../../library/albums';
import { groupAlbums, type ScannedTrack } from '../../library/albums';
import type { CrateState } from '../../library/library';
import type { CrateSource } from './crate';

const ARTISTS = ['Cardboard Kings', 'Dot Matrix Duo', 'Glue Gun Girls', 'Kiko Brandt', 'Lola Ferro', 'Mira Okafor', 'Neon Paperboy', 'Paper Lanterns', 'Ruby Scissors', 'Sol & the Staples', 'Tin Can Radio'];
const ALBUMS = [
  ['Tape Deck Summer', 'Boombox Diaries'], ['Print Run', 'Halftone Nights'], ['Hot Melt', 'Sticky Fingers'],
  ['Halftone Heart', 'Ink Drop'], ['Night Bus Tapes', 'Early Buses'], ['Low Tide Club', 'Saltwater'],
  ['Cutouts', 'Glow Paper'], ['Fold Here', 'Crease'], ['Snip Snip', 'Pinking Shears'],
  ['Glue Stick EP', 'Staple Gun'], ['Two Cans One String', 'Static'],
];
const WORDS = ['Last Stop', 'Paper Moon', 'Fare Dodger', 'Night Shift', 'Ink Spill', 'Top Deck', 'Corner Shop', 'Neon Rain', 'Cut & Paste', 'Rooftop', 'Static Bloom', 'Tape Hiss', 'Slow Bus', 'Glue Factory', 'Halfway', 'Afterhours'];

/** A compilation: one album whose tracks come from different artists, so it lands under 'Various artists'. */
export function fakeCompilation(): ScannedTrack[] {
  return ['Cardboard Kings', 'Neon Paperboy', 'Tin Can Radio', 'Lola Ferro'].map((artist, t) => ({
    key: `Compilations/Paper Hits/${t + 1} ${WORDS[t]}.mp3`,
    name: `${t + 1} ${WORDS[t]}.mp3`,
    folder: 'Compilations/Paper Hits',
    tags: { artist, album: 'Paper Hits Vol. 1', title: WORDS[t], track: t + 1 },
    bpm: 120 + t * 3,
    duration: 200 + t * 20,
  }));
}

/** Four albums that all share one artist. */
export const singleArtistTracks = (): ScannedTrack[] =>
  fakeTracks()
    .filter((t) => t.tags?.artist === ARTISTS[0] || t.tags?.artist === ARTISTS[1])
    .filter((t) => !t.folder.startsWith('Compilations'))
    .map((t) => ({ ...t, tags: { ...t.tags, artist: ARTISTS[0] } }));

/** Three artists (Cardboard Kings, Dot Matrix Duo, Glue Gun Girls) and the compilation. */
export const threeArtistTracks = (): ScannedTrack[] => [
  ...fakeTracks().filter((t) => !t.folder.startsWith('Compilations') && ARTISTS.slice(0, 3).includes(t.tags?.artist ?? '')),
  ...fakeCompilation(),
];

/** Made-up tracks for demos and tests: 22 tagged albums, a compilation and two plain folders. */
export function fakeTracks(): ScannedTrack[] {
  const tracks: ScannedTrack[] = [...fakeCompilation()];
  ARTISTS.forEach((artist, a) =>
    ALBUMS[a].forEach((album, b) => {
      const k = a * 2 + b;
      const lo = 96 + ((k * 7) % 34);
      const hi = lo + 4 + ((k * 3) % 10);
      const n = 5 + (k % 3);
      for (let t = 0; t < n; t++) {
        let bpm: number | undefined = lo + Math.round((((t * 5 + k) % 7) / 6) * (hi - lo));
        if (t === 3 && k % 2 === 0) bpm = lo - 22;
        if (t === n - 1 && k % 3 === 0) bpm = undefined; // still reading
        const title = WORDS[(k * 3 + t * 5) % WORDS.length];
        tracks.push({
          key: `${artist}/${album}/${t + 1} ${title}.mp3`,
          name: `${t + 1} ${title}.mp3`,
          folder: `${artist}/${album}`,
          tags: { artist, album, title, track: t + 1 },
          bpm,
          duration: 180 + ((t * 37 + k * 11) % 150),
        });
      }
    }),
  );
  for (const [folder, n] of [['Downloads', 4], ['Set Friday warm-up', 6]] as const) {
    for (let t = 0; t < n; t++) {
      tracks.push({ key: `${folder}/track ${t + 1}.mp3`, name: `track ${t + 1}.mp3`, folder, tags: null, bpm: 118 + t * 2 });
    }
  }
  return tracks;
}

/** A static crate source over `tracks`. `status` lets demos show the reading and error states. */
export function createFakeCrate(
  tracks: ScannedTrack[] = fakeTracks(),
  options: { id?: string; name?: string; status?: CrateState['status']; error?: string } = {},
): CrateSource & { focused: string[][]; setTracks(next: ScannedTrack[]): void } {
  const { id = 'fake', name = 'Demo crate', status = 'ready', error } = options;
  const listeners = new Set<() => void>();
  let albums: Album[] = status === 'ready' ? groupAlbums(tracks, name) : [];
  const focused: string[][] = [];
  return {
    id,
    name,
    focused,
    state: () => ({ status, ...(error ? { error } : {}), albums, reading: 0 }),
    subscribe(l) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    focus(keys) {
      focused.push(keys);
    },
    setTracks(next) {
      albums = groupAlbums(next, name);
      for (const l of listeners) l();
    },
  };
}

/** How a source fills a crate over time, roughly as each one really does. */
export interface TrickleProfile {
  /** Before anything is found (a playlist listing call), ms. */
  firstListMs: number;
  /** Then one folder found every this many ms; 0 finds every folder at once. */
  folderMs: number;
  /** Tags read per file, ms, `parallel` at a time; 0 when the source already knows them (hints). */
  tagMs: number;
  parallel: number;
  /** BPM per track (download + decode + analyse), one at a time. */
  bpmMs: number;
}

export const TRICKLE_PROFILES = {
  local: { firstListMs: 0, folderMs: 0, tagMs: 90, parallel: 4, bpmMs: 1400 },
  cloud: { firstListMs: 0, folderMs: 450, tagMs: 600, parallel: 4, bpmMs: 4500 },
  youtube: { firstListMs: 3200, folderMs: 0, tagMs: 0, parallel: 4, bpmMs: 6000 },
} satisfies Record<string, TrickleProfile>;

/** A demo crate that fills in like a real one: files found folder by folder, then tags, then BPMs. */
export function createTrickleCrate(
  tracks: ScannedTrack[],
  profile: TrickleProfile,
  options: { id?: string; name?: string } = {},
): CrateSource & { restart(): void; stop(): void } {
  const { id = 'trickle', name = 'Demo crate' } = options;
  const listeners = new Set<() => void>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let found: ScannedTrack[] = [];
  let shown = new Map<string, ScannedTrack>();
  let listing = true;
  let albums: Album[] = [];
  let dirty = false;
  const later = (ms: number, fn: () => void) => {
    const t = setTimeout(() => {
      timers.delete(t);
      fn();
    }, ms);
    timers.add(t);
  };
  const notify = () => {
    dirty = true;
    for (const l of [...listeners]) l();
  };
  function stop(): void {
    for (const t of timers) clearTimeout(t);
    timers.clear();
  }
  function restart(): void {
    stop();
    found = [];
    shown = new Map();
    listing = true;
    notify();
    const folders = [...new Set(tracks.map((t) => t.folder))];
    const blank = (t: ScannedTrack): ScannedTrack => ({ ...t, bpm: undefined });
    // Uneven but repeatable timings, so demos and tests play the same way every time.
    let seed = 7;
    const jitter = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const tagQueue: ScannedTrack[] = [];
    let busy = 0;
    const pump = () => {
      while (busy < profile.parallel && tagQueue.length) {
        const t = tagQueue.shift()!;
        busy++;
        later(profile.tagMs * (0.6 + jitter() * 0.8), () => {
          busy--;
          shown.set(t.key, blank(t));
          notify();
          pump();
          if (!listing && !tagQueue.length && busy === 0) bpm();
        });
      }
    };
    const arrive = (list: ScannedTrack[]) => {
      found.push(...list);
      if (profile.tagMs === 0) for (const t of list) shown.set(t.key, blank(t));
      else tagQueue.push(...list);
      notify();
      pump();
    };
    let bpmStarted = false;
    const bpm = () => {
      if (bpmStarted) return;
      bpmStarted = true;
      const order = [...shown.keys()];
      const next = (i: number) => {
        if (i >= order.length) return;
        later(profile.bpmMs * (0.7 + jitter() * 0.6), () => {
          const t = shown.get(order[i])!;
          const real = tracks.find((x) => x.key === t.key)!;
          shown.set(t.key, { ...t, bpm: real.bpm ?? 124 });
          notify();
          next(i + 1);
        });
      };
      next(0);
    };
    const doneListing = () => {
      listing = false;
      notify();
      if (!tagQueue.length && busy === 0) bpm();
    };
    later(profile.firstListMs, () => {
      if (profile.folderMs === 0) {
        arrive(tracks);
        doneListing();
        return;
      }
      folders.forEach((f, i) =>
        later(i * profile.folderMs, () => {
          arrive(tracks.filter((t) => t.folder === f));
          if (i === folders.length - 1) doneListing();
        }),
      );
    });
  }
  return {
    id,
    name,
    state() {
      if (dirty) {
        // Keep the order files were found in, like the library does.
        albums = groupAlbums(found.filter((t) => shown.has(t.key)).map((t) => shown.get(t.key)!), name);
        dirty = false;
      }
      const reading = [...shown.values()].filter((t) => t.bpm === undefined).length + (found.length - shown.size);
      const waiting = found.length - shown.size;
      const busy = listing || waiting > 0;
      return { status: busy ? 'scanning' : 'ready', albums, reading, listing, found: found.length, waiting };
    },
    subscribe(l) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    focus() {},
    restart,
    stop,
  };
}

/** A YouTube playlist as the crate sees it: videos with artist and title hints, no album, one folder. */
export function fakePlaylistTracks(): ScannedTrack[] {
  return Array.from({ length: 18 }, (_, i) => {
    const artist = ARTISTS[(i * 5) % ARTISTS.length];
    const title = WORDS[(i * 7) % WORDS.length];
    return {
      key: `/playlist/PLdemo/v${i}`,
      name: `${title}.m4a`,
      folder: '',
      hint: { artist, title },
      bpm: 118 + ((i * 3) % 14),
      duration: 190 + ((i * 41) % 140),
    };
  });
}
