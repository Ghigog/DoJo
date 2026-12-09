import '../../styles/fonts';
import '../../styles/tokens.css';
import '../../styles/global.css';
import '../controls';
import { createButton } from '../controls';
import { createFakeGenreSource } from './fake-genres';
import { createGenreBrowser } from './genre-browser';
import { createArtistGenres } from '../../library/genre-lookup/artist-genres';

// A pretend MusicBrainz: no network in the demo.
const artistGenres = createArtistGenres({
  lookup: async (artist) => {
    await new Promise((r) => setTimeout(r, 300));
    return artist.length % 2 ? ['Afro House', 'Deep House'] : null;
  },
  sleep: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 200))),
});

// Two crates (a "Koofr" one and a local one) browsed as one list. The slider stands in for the other deck.
const root = document.getElementById('demo')!;
root.style.cssText = 'display:grid;justify-items:center;align-content:start;gap:var(--space-4);padding:var(--space-6) var(--space-4)';

const peer = document.createElement('input');
peer.type = 'range';
peer.min = '0';
peer.max = '180';
peer.value = '124';
peer.setAttribute('aria-label', 'Other deck BPM (0: nothing loaded)');
const peerOut = document.createElement('output');
const log = document.createElement('p');
log.className = 'mono';

const koofr = createFakeGenreSource(undefined, { id: 'koofr:/Music', name: 'Koofr Music' });
const local = createFakeGenreSource(
  [
    { key: 'Crate/edit.mp3', name: 'edit.mp3', folder: '', tags: { title: 'Friday Edit', artist: 'Lola Ferro', genre: 'Disco' }, bpm: 121 },
    { key: 'Crate/rip.mp3', name: 'rip.mp3', folder: '', tags: null, bpm: undefined },
  ],
  { id: 'local:Crate', name: 'Crate' },
);

const browser = createGenreBrowser({
  getSources: () => [koofr, local],
  getPeerBpm: () => Number(peer.value) || null,
  getPeerKey: () => '8A',
  artistGenres,
  onLoad: (side, { track }) => {
    log.textContent = `Deck ${side} ← ${track.title}`;
  },
});

const render = () => {
  peerOut.textContent = Number(peer.value) ? `Other deck: ${peer.value} BPM` : 'Other deck: empty';
};
peer.addEventListener('input', render);
render();

const openA = createButton({ label: 'Genres → deck A', tool: 'volume', onPress: () => browser.open('A') });
const openB = createButton({ label: 'Genres → deck B', tool: 'tempo', onPress: () => browser.open('B') });
root.append(openA.el, openB.el, peer, peerOut, log, browser.el);
browser.open('A');
