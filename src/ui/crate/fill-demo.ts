import '../../styles/fonts';
import '../../styles/tokens.css';
import '../../styles/global.css';
import { createButton } from '../controls';
import { createCrate, type CrateSource } from './crate';
import { createTrickleCrate, fakePlaylistTracks, fakeTracks, TRICKLE_PROFILES, type TrickleProfile } from './fake-crate';

// Prototype: the crate fills in as each album's tags are read, instead of after the whole crate.
const root = document.getElementById('demo')!;
root.style.cssText =
  'display:grid;grid-template-columns:1fr minmax(280px,380px);gap:var(--space-5);padding:var(--space-5);height:100dvh;box-sizing:border-box;overflow:hidden';

const side = document.createElement('section');
side.className = 'panel';
side.style.cssText = 'display:grid;align-content:start;gap:var(--space-3);padding:var(--space-4);overflow:auto';
const title = document.createElement('h1');
title.textContent = 'Crate fills in one by one';
title.style.cssText = 'margin:0;font-size:var(--text-5,28px);font-weight:900;font-stretch:var(--stretch-title);text-transform:uppercase;line-height:1';
const blurb = document.createElement('p');
blurb.style.margin = '0';
blurb.textContent =
  'Pick a source and watch the crate. Albums drop in as soon as their tags are read; blank sleeves at the back mean more are coming. You can flick through and pull an album out while it fills. The tag over the crate says what is left: finding files, filling, then BPMs.';

let speed = 1;
const at = (p: TrickleProfile): TrickleProfile => ({
  ...p,
  firstListMs: p.firstListMs / speed,
  folderMs: p.folderMs / speed,
  tagMs: p.tagMs / speed,
  bpmMs: p.bpmMs / speed,
});
const sources = {
  local: () => createTrickleCrate(fakeTracks().slice(0, 70), at(TRICKLE_PROFILES.local), { id: 'local', name: 'Music' }),
  cloud: () => createTrickleCrate(fakeTracks().slice(0, 70), at(TRICKLE_PROFILES.cloud), { id: 'cloud', name: 'Koofr · DJ' }),
  youtube: () => createTrickleCrate(fakePlaylistTracks(), at(TRICKLE_PROFILES.youtube), { id: 'yt', name: 'Friday warm-up' }),
};
const notes: Record<keyof typeof sources, string> = {
  local:
    'Local folder: the file list is instant and tags read in a blink, so albums pour in within a second or two. BPMs then fill in one track at a time (about 1–2 s each).',
  cloud:
    'Koofr: each sub-folder is one request (about ½ s), and tags need a few small range reads per file. Albums arrive folder by folder. BPM needs the whole file downloaded, so it is the slow part (several seconds a track).',
  youtube:
    'YouTube playlist: one yt-dlp call lists the whole playlist (a few seconds, nothing to show before it). Titles and artists come with the list, so the playlist lands at once; each BPM waits for that video to download.',
};

let mode: 'new' | 'today' = 'new';
let which: keyof typeof sources = 'cloud';
let current: ReturnType<typeof sources.local> | null = null;

/** Today: nothing shows until every file's tags are read. */
function today(src: ReturnType<typeof sources.local>): CrateSource {
  return {
    ...src,
    state() {
      const s = src.state();
      return s.listing || (s.waiting ?? 0) > 0 ? { status: 'scanning', albums: [], reading: s.reading } : { ...s, found: undefined };
    },
  };
}

const crate = createCrate({
  side: 'A',
  sources: [],
  getPeerBpm: () => 124,
  onLoad: ({ track }) => (log.textContent = `Deck A ← ${track.title}`),
  actions: [
    { label: 'Add', onPress: () => undefined },
    { label: 'Cloud', onPress: () => undefined },
    { label: 'Stream', onPress: () => undefined },
  ],
  tags: [{ label: 'Genres', onPress: () => undefined }],
});

const note = document.createElement('p');
note.className = 'mono';
note.style.cssText = 'margin:0;font-size:var(--text-1);color:var(--color-ink-soft)';
const log = document.createElement('p');
log.className = 'mono';
log.style.cssText = 'margin:0;font-size:var(--text-1)';

function play(): void {
  current?.stop();
  current = sources[which]();
  crate.setSources([mode === 'today' ? today(current) : current]);
  current.restart();
  note.textContent = notes[which];
  for (const [k, b] of Object.entries(sourceButtons)) b.setAttribute('aria-pressed', String(k === which));
  for (const [k, b] of Object.entries(modeButtons)) b.setAttribute('aria-pressed', String(k === mode));
  crate.open();
}

const row = (label: string) => {
  const r = document.createElement('div');
  r.style.cssText = 'display:flex;flex-wrap:wrap;gap:var(--space-2);align-items:center';
  const l = document.createElement('span');
  l.className = 'mono';
  l.style.cssText = 'width:100%;font-size:var(--text-1);text-transform:uppercase;color:var(--color-ink-soft)';
  l.textContent = label;
  r.append(l);
  return r;
};
const sourceRow = row('Source');
const sourceButtons = Object.fromEntries(
  (['local', 'cloud', 'youtube'] as const).map((k) => {
    const b = createButton({
      label: { local: 'Local folder', cloud: 'Koofr folder', youtube: 'YouTube playlist' }[k],
      tool: 'volume',
      onPress: () => {
        which = k;
        play();
      },
    }).el;
    sourceRow.append(b);
    return [k, b];
  }),
);
const modeRow = row('Compare');
const modeButtons = Object.fromEntries(
  (['new', 'today'] as const).map((k) => {
    const b = createButton({
      label: k === 'new' ? 'One by one (new)' : 'All at once (today)',
      tool: 'cue',
      onPress: () => {
        mode = k;
        play();
      },
    }).el;
    modeRow.append(b);
    return [k, b];
  }),
);
const replay = createButton({ label: 'Replay', tool: 'tempo', onPress: play }).el;
const speedRow = row('Clock');
const speedButtons = [1, 4].map((n) => {
  const b = createButton({
    label: n === 1 ? 'Real time' : '4× faster',
    tool: 'fx',
    onPress: () => {
      speed = n;
      speedButtons.forEach((x, i) => x.setAttribute('aria-pressed', String([1, 4][i] === n)));
      play();
    },
  }).el;
  b.setAttribute('aria-pressed', String(n === 1));
  speedRow.append(b);
  return b;
});

side.append(title, blurb, sourceRow, modeRow, speedRow, replay, note, log);
const stage = document.createElement('div');
stage.style.cssText = 'position:relative;min-height:0';
stage.append(crate.el);
root.append(stage, side);
play();
