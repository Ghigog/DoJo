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

/** Four albums that all share one artist, so the crate skips the artist level. */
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
