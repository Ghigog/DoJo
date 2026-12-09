import '../../styles/fonts';
import '../../styles/tokens.css';
import '../../styles/global.css';
import { createButton } from '../controls';
import { createCrate, type Crate } from './crate';
import { createFakeCrate, singleArtistTracks, threeArtistTracks } from './fake-crate';

// Two crates, one per deck. The peer BPM slider stands in for the other deck.
const root = document.getElementById('demo')!;
root.style.cssText =
  'display:grid;justify-items:center;align-content:start;gap:var(--space-4);padding:var(--space-6) var(--space-4)';

const log = document.createElement('p');
log.className = 'mono';
const peer = document.createElement('input');
peer.type = 'range';
peer.min = '60';
peer.max = '200';
peer.value = '126';
peer.setAttribute('aria-label', 'Other deck BPM');
const peerOut = document.createElement('output');
peerOut.textContent = `Other deck: ${peer.value} BPM`;

const full = createFakeCrate();
const oneArtist = createFakeCrate(singleArtistTracks(), { id: 'one-artist', name: 'One artist' });
const fewArtists = createFakeCrate(threeArtistTracks(), { id: 'few-artists', name: 'Three artists' });
const reading = createFakeCrate([], { id: 'reading', status: 'scanning' });
const broken = createFakeCrate([], { id: 'broken', status: 'error', error: "Couldn't read Koofr. Check it's still there and try again." });

let current = [full, createFakeCrate([], { id: 'second', name: 'Some Album' })];

const crates: Crate[] = (['A', 'B'] as const).map((side) =>
  createCrate({
    side,
    sources: current,
    getPeerBpm: () => Number(peer.value),
    onLoad: ({ album, track }) => {
      log.textContent = `Deck ${side} ← ${track.title} (${album.artist} · ${album.title})`;
    },
    actions: [
      { label: 'Add', onPress: () => (log.textContent = 'Add pressed') },
      {
        label: 'Cloud',
        onPress: () => (log.textContent = 'Cloud pressed'),
        title: () => 'Cloud: Koofr. Right-click to change',
        menu: () => ({
          title: 'Cloud opens',
          items: [
            { kind: 'choice', label: 'Koofr', checked: true, onPress: () => (log.textContent = 'Koofr chosen') },
            { kind: 'choice', label: 'Dropbox', disabled: true, note: 'Soon', onPress: () => undefined },
            { kind: 'heading', label: 'Your cloud crates' },
            ...current.map((source) => ({
              kind: 'remove' as const,
              label: source.name,
              onPress: () => {
                current = current.filter((c) => c !== source);
                crates.forEach((c) => c.setSources(current));
              },
            })),
          ],
        }),
      },
      { label: 'Stream', onPress: () => (log.textContent = 'Stream pressed') },
    ],
    tags: [{ label: 'Genres', onPress: () => (log.textContent = 'Genres pressed') }],
  }),
);
peer.addEventListener('input', () => {
  peerOut.textContent = `Other deck: ${peer.value} BPM`;
  crates.forEach((c) => c.refresh());
});

const row = document.createElement('div');
row.style.cssText = 'display:flex;flex-wrap:wrap;gap:var(--space-2);justify-content:center';
const states: [string, Parameters<Crate['setSources']>[0]][] = [
  ['All albums', [full]],
  ['Three artists + compilation', [fewArtists]],
  ['One artist', [oneArtist]],
  ['Two albums', [createFakeCrate(singleArtistTracks().slice(0, 6), { id: 'two', name: 'Two albums' })]],
  ['Two crates', current],
  ['Reading', [reading]],
  ['Error', [broken]],
  ['Empty', []],
];
for (const [label, list] of states) {
  row.append(createButton({ label, tool: 'volume', onPress: () => crates.forEach((c) => c.setSources(list)) }).el);
}
const open = (i: number) => () => {
  crates[1 - i].close();
  crates[i].open();
};
root.append(
  createButton({ label: 'Browse deck A', tool: 'cue', onPress: open(0) }).el,
  createButton({ label: 'Browse deck B', tool: 'cue', onPress: open(1) }).el,
  row,
  peer,
  peerOut,
  log,
  ...crates.map((c) => c.el),
);
