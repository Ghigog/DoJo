/**
 * The tricks, named combos, modifiers and bails DoJo scores, with their points. Names follow the
 * design doc ("DoJo tricks: transition scoring design"); detection lives in `engine.ts`.
 */

export type Band = 'low' | 'mid' | 'high';
export const BANDS: readonly Band[] = ['low', 'mid', 'high'];
export const BAND_LABEL: Record<Band, string> = { low: 'Lows', mid: 'Mids', high: 'Highs' };

export type TrickId =
  | 'raida' | 'blenda' | 'swop' | 'drop' | 'kat' | 'wosha'
  | 'marsta' | 'backwud' | 'chop' | 'scratcha' | 'dabbul';
export type ComboId = 'kickflip' | 'trippul' | 'pull-up' | 'tea' | 'old-skool' | 'weeva' | 'trabbul' | 'kat-froat';
export type BailId = 'minging' | 'rank' | 'naff' | 'narsty';
export type ModId = 'peng' | 'mint';

/** Trick groups, each with its accent colour: Fade blue, EQ green, Deck purple, Specials (and combos) gold. */
export type Group = 'fade' | 'eq' | 'deck' | 'special';
export const GROUPS: readonly Group[] = ['fade', 'eq', 'deck', 'special'];
export const GROUP_LABEL: Record<Group, string> = { fade: 'Fade', eq: 'EQ', deck: 'Deck', special: 'Combos & specials' };

/** A trick's rating out of 3. Specials and combos have none: they are the gold tier. */
export type Stars = 1 | 2 | 3;

export interface TrickDef {
  name: string;
  /** What DJs call it. */
  term: string;
  points: number;
  /** How to land it, for the trick list: what the engine looks for, in plain words. */
  how: string;
  /** Works on one EQ band; each band counts as its own trick. */
  banded?: boolean;
  /** Has one key moment, so On the phrase (Peng!) can apply. */
  timed?: boolean;
  group: Group;
  /** What earns ★, ★★ and ★★★ (none for specials). */
  stars?: readonly [string, string, string];
  /** The coach's tip after a ★ or ★★ landing: how to earn the next star. */
  next?: readonly [string, string];
}

export const TRICKS: Record<TrickId, TrickDef> = {
  raida: {
    name: 'Raida!', term: 'Fader ride', points: 250, group: 'fade',
    how: 'Hand over with the channel faders or the crossfader: the new track up, the old one down, over a bar or more, never pulling back more than 10%.',
    stars: ['A fade of a bar or more, tracks not matched', 'The same with the tracks matched', 'Matched, spread over 2 bars or more'],
    next: ['Match the tracks first (Sync, then nudge) for ★★.', 'Spread the fade over 2 bars for ★★★.'],
  },
  blenda: {
    name: 'Blenda!', term: 'Long blend', points: 200, group: 'fade',
    how: 'Keep both tracks heard together, beats lined up: Sync matches the speed, then nudge until the kicks land together. Then take one bass down, or two basses turn to mud (Rank!).',
    stars: ['Both matched and heard for a bar', 'One bass down for a bar', 'One bass down for 3 bars'],
    next: ['Take one Low down for ★★.', 'Keep that bass down for 3 bars for ★★★.'],
  },
  drop: {
    name: 'Drop!', term: 'Drop-in from the cue', points: 300, group: 'fade', timed: true,
    how: 'Start the new track from its cue with its fader already open, right on a beat of the playing track.',
    stars: ['On a beat', 'On the first beat of a bar', 'On the first beat of a new 8-bar section'],
    next: ['Drop on the first beat of a bar for ★★.', 'Drop as a new 8-bar section starts for ★★★.'],
  },
  kat: {
    name: 'Kat!', term: 'Quick cut', points: 250, group: 'fade', timed: true,
    how: 'Slam the crossfader (or a fader) from the old track to the new one in under 150 ms, on the beat.',
    stars: ['Under 150 ms, on the beat', 'Under 100 ms, within 1/16 beat', 'Under 60 ms, within 1/32 beat'],
    next: ['Cut faster and tighter on the beat for ★★.', 'Faster still, dead on the beat, for ★★★.'],
  },
  swop: {
    name: 'Swop!', term: 'EQ swap', points: 400, group: 'eq', banded: true, timed: true,
    how: 'Take a band down on the old track and bring the same band up on the new one within a beat, both heard as it starts. Lows, Mids and Highs each count.',
    stars: ['A swap within a beat', 'The swap lands on a beat', 'On the first beat of a bar'],
    next: ['Land the swap on a beat for ★★.', 'Land it on the first beat of a bar for ★★★.'],
  },
  wosha: {
    name: 'Wosha!', term: 'Wash out', points: 300, group: 'eq', banded: true,
    how: 'Roll one band of the old track from up to down, steadily, over 2 bars or more. Each band counts.',
    stars: ['Over 2 bars', 'Over 4 bars', 'Over 8 bars'],
    next: ['Take it over 4 bars for ★★.', 'Take it over 8 bars for ★★★.'],
  },
  chop: {
    name: 'Chop!', term: 'Chop', points: 400, group: 'eq', banded: true, timed: true,
    how: 'Kill one band of the old track and bring it back four times in two bars, each cut on a beat.',
    stars: ['4 cuts in 2 bars', 'All 4 within 1/16 beat', '8 cuts in 4 bars, all within 1/16 beat'],
    next: ['Cut more precisely on the beat for ★★.', 'Keep chopping: 8 tight cuts in 4 bars for ★★★.'],
  },
  marsta: {
    name: 'Marsta!', term: 'Beatmatch by ear', points: 600, group: 'deck',
    how: 'Match the new track by hand, no Sync: its speed with the tempo slider, then nudge until its kicks land on the other track\'s, and hold it a bar. Its fader can be down (lining it up in your headphones counts).',
    stars: ['Matched by hand, held a bar', 'Speeds within 0.25%, kicks within 1/16 beat', 'Within 0.1%, held 4 bars with no nudge'],
    next: ['Fine-tune: speeds closer, kicks tighter, for ★★.', 'Hold it 4 bars without a nudge for ★★★.'],
  },
  backwud: {
    name: 'Backwud!', term: 'Rewind', points: 350, group: 'deck', timed: true,
    how: 'Spin the old track backwards, then let it go quiet within two beats.',
    stars: ['Quiet within 2 beats of the spin', 'Goes quiet on a beat', 'Goes quiet on the first beat of a bar'],
    next: ['Let it go quiet on a beat for ★★.', 'Let it go quiet on the first beat of a bar for ★★★.'],
  },
  scratcha: {
    name: 'Scratcha!', term: 'Scratch-in', points: 500, group: 'deck', timed: true,
    how: 'With the new track playing, open its fader and rock its record, then let go on the old track\'s beat while the playhead is blue: two beats later the beats must sit together.',
    stars: ['Kicks within 1/8 beat', 'Within 1/16 beat', 'Within 1/32 beat'],
    next: ['Let go closer to the beat for ★★.', 'Let go dead on the beat for ★★★.'],
  },
  dabbul: {
    name: 'Dabbul Drop!', term: 'Double drop', points: 900, group: 'special', timed: true,
    how: 'Drop the new track as the playing one starts a new 8-bar section (within an eighth of a beat), then play a bar with both basses up.',
  },
};

/** A line entry's identity: the trick, plus its band for banded tricks ("swop:high"). */
export const trickKey = (id: TrickId, band?: Band) => (band ? `${id}:${band}` : id);
export const comboKey = (id: ComboId) => `combo:${id}`;

export interface ComboDef {
  id: ComboId;
  name: string;
  term: string;
  points: number;
  /** Line entry keys that must all be in one line; "swop:*" is a Swop! on any band. */
  needs: string[];
  /** An extra rule the engine checks, for the trick list. */
  note?: string;
}

/** Checked in order, so a combo can need an earlier one (Weeva! needs Trippul Swop!). */
export const COMBOS: readonly ComboDef[] = [
  { id: 'kickflip', name: 'Kickflip!', term: 'Fade with a swap', points: 400, needs: ['raida', 'swop:*'] },
  { id: 'trippul', name: 'Trippul Swop!', term: 'Three-band swap', points: 750, needs: ['swop:low', 'swop:high', 'swop:mid'], note: 'Each swap at least 4 beats apart. Mids last: with its Low and Mid both down, the old track is gone.' },
  { id: 'pull-up', name: 'Pull Up!', term: 'Rewind and drop', points: 500, needs: ['backwud', 'drop'] },
  { id: 'tea', name: 'Tea!', term: 'Bass tease', points: 400, needs: ['chop:low', 'swop:low'] },
  { id: 'old-skool', name: 'Proper Old Skool!', term: 'Blend by ear', points: 500, needs: ['marsta', 'blenda'] },
  { id: 'weeva', name: 'Weeva!', term: 'Long techno blend', points: 600, needs: ['blenda', 'combo:trippul'] },
  { id: 'trabbul', name: 'Dabbul Trabbul!', term: 'Double drop with a bass swap', points: 600, needs: ['dabbul', 'swop:low'] },
  { id: 'kat-froat', name: 'Kat Froat!', term: 'Scratch-in cut', points: 500, needs: ['scratcha', 'kat'] },
];

export const MODS: Record<ModId, { name: string; term: string; bonus: number; how: string }> = {
  peng: { name: 'Peng!', term: 'On the phrase', bonus: 0.5, how: 'The trick\'s key moment lands within a beat of a phrase start (every 32 beats).' },
  mint: { name: 'Mint!', term: 'Keys match', bonus: 0.25, how: 'The two tracks\' keys are the same or next to each other on the Camelot wheel.' },
};

export const BAILS: Record<BailId, { name: string; term: string; tip: string; cause: string }> = {
  minging: { name: 'Minging!', term: 'Trainwreck', cause: 'Both tracks heard with tempos over 1% apart, or beats over an eighth of a beat apart, for two beats.', tip: 'Beats drifted apart. Try Sync or nudge.' },
  rank: { name: 'Rank!', term: 'Mud', cause: 'Both bass lines up and heard together for more than two bars.', tip: 'Two bass lines at once. Swop them.' },
  naff: { name: 'Naff!', term: 'Dead air', cause: 'The room goes quiet for over a second mid-mix.', tip: 'The room went quiet. Keep one deck up.' },
  narsty: { name: 'Narsty!', term: 'Redline', cause: 'The master stays too loud for a whole bar.', tip: 'Too loud. Ease a fader down.' },
};

/** Whether a line key meets a combo need ("swop:*" takes any band). */
export const meets = (need: string, key: string) => (need.endsWith(':*') ? key.startsWith(need.slice(0, -1)) : key === need);

/** "swop:high" → "Swop! Highs", "swop:*" → "Swop! (any band)", "combo:trippul" → "Trippul Swop!". */
export function needLabel(key: string): string {
  if (key.startsWith('combo:')) return COMBOS.find((c) => `combo:${c.id}` === key)?.name ?? key;
  const [id, band] = key.split(':') as [TrickId, Band | '*' | undefined];
  if (band === '*') return `${TRICKS[id].name} (any band)`;
  return band ? `${TRICKS[id].name} ${BAND_LABEL[band]}` : TRICKS[id].name;
}

/** A combo's parts as line keys, with any combo it needs opened up into its own parts (Weeva! → Blenda! + 3 Swop!s). */
export function comboParts(id: ComboId): string[] {
  const c = COMBOS.find((x) => x.id === id)!;
  return c.needs.flatMap((n) => (n.startsWith('combo:') ? comboParts(n.slice(6) as ComboId) : [n]));
}

/** The group a line entry belongs to: its trick's, or gold for a combo. */
export const groupOf = (kind: 'trick' | 'combo', id: string): Group => (kind === 'combo' ? 'special' : TRICKS[id as TrickId].group);
