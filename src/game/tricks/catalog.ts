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

/**
 * Teach me's groups, in order, each with its karate belt colour: Basics yellow (the controls, no tricks), Fade
 * orange, EQ green, Deck purple, Specials (and combos) black. Every trick is in one of the last four.
 */
export type Group = 'basics' | 'fade' | 'eq' | 'deck' | 'special';
export const GROUPS: readonly Group[] = ['basics', 'fade', 'eq', 'deck', 'special'];
export const GROUP_LABEL: Record<Group, string> = { basics: 'Basics', fade: 'Fade', eq: 'EQ', deck: 'Deck', special: 'Combos & specials' };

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
    how: 'Fade the old track out over a bar or more, one way only (timed from when it starts coming down).',
    stars: ['A fade of a bar or more, tracks not matched', 'The same with the tracks matched', 'Matched, spread over 2 bars or more'],
    next: ['Match the tracks for ★★.', 'Spread the fade over 2 bars for ★★★.'],
  },
  blenda: {
    name: 'Blenda!', term: 'Long blend', points: 200, group: 'fade',
    how: 'Play both tracks together, synced (kicks within ±20 ms), one Low down.',
    stars: ['Together a bar, one Low down', 'Held 3 bars', 'Started on a section start, held 8 bars'],
    next: ['Hold it 3 bars for ★★.', 'Start on a section and hold 8 bars for ★★★.'],
  },
  drop: {
    name: 'Drop!', term: 'Drop-in from the cue', points: 300, group: 'fade', timed: true,
    how: 'Play the new track from its cue, fader open, on a beat.',
    stars: ['On a beat', 'On the first beat of a bar', 'On the first beat of a new 8-bar section'],
    next: ['Drop on the first beat of a bar for ★★.', 'Drop on a section start for ★★★.'],
  },
  kat: {
    name: 'Kat!', term: 'Quick cut', points: 250, group: 'fade', timed: true,
    how: 'Cut the old track out in under 150 ms, on a beat, with the new one playing: the crossfader or the old track\'s fader.',
    stars: ['Under 150 ms, on the beat', 'Under 100 ms, within 1/16 beat', 'Under 60 ms, within 1/32 beat'],
    next: ['Cut faster for ★★.', 'Faster, dead on the beat, for ★★★.'],
  },
  swop: {
    name: 'Swop!', term: 'EQ swap', points: 400, group: 'eq', banded: true, timed: true,
    how: 'Play and sync both tracks, faders up. On a beat, swap one EQ from the old to the new.',
    stars: ['One knob, then the other, within 2 beats', 'The swap lands on a beat', 'On the first beat of a bar'],
    next: ['Land the swap on a beat for ★★.', 'Swap on a bar\'s first beat for ★★★.'],
  },
  wosha: {
    name: 'Wosha!', term: 'Wash out', points: 300, group: 'eq', banded: true,
    how: 'Slowly turn one EQ of the old track down over 2 bars or more.',
    stars: ['Over 2 bars', 'Over 4 bars', 'Over 8 bars'],
    next: ['Take it over 4 bars for ★★.', 'Take it over 8 bars for ★★★.'],
  },
  chop: {
    name: 'Chop!', term: 'Chop', points: 400, group: 'eq', banded: true, timed: true,
    how: 'Snap one EQ of either track to the bottom on the beat and back, 4 times in 2 bars (Alt + its key down, then up).',
    stars: ['4 cuts in 2 bars', 'All 4 within 1/16 beat', '8 cuts in 4 bars, all within 1/16 beat'],
    next: ['Chop tighter on the beat for ★★.', '8 tight chops in 4 bars for ★★★.'],
  },
  marsta: {
    name: 'Marsta!', term: 'Beatmatch by ear', points: 600, group: 'deck',
    how: 'Match tempo and kicks by ear and hold a bar: no Sync, no nudge (a nudge counts as synced), kicks lined up on the record. Fader can be down: it scores right away.',
    stars: ['Synced by hand (±20 ms), held a bar', 'Kicks within 10 ms', 'Within 10 ms, bars lined up, held 4 bars, slider still'],
    next: ['Match tighter for ★★.', 'Line up the bars and hold 4 for ★★★.'],
  },
  backwud: {
    name: 'Backwud!', term: 'Rewind', points: 350, group: 'deck', timed: true,
    how: 'Spin the old track back, then cut it within 2 beats.',
    stars: ['Quiet within 2 beats of the spin', 'Goes quiet on a beat', 'Goes quiet on the first beat of a bar'],
    next: ['Cut on a beat for ★★.', 'Cut on a bar\'s first beat for ★★★.'],
  },
  scratcha: {
    name: 'Scratcha!', term: 'Scratch-in', points: 500, group: 'deck', timed: true,
    how: 'Fade in the other track, scratching its record. Let go on the beat, with its kicks landing on the playing track\'s.',
    stars: ['Kicks within 1/8 beat', 'Within 1/16 beat', 'Within 1/32 beat'],
    next: ['Let go closer to the beat for ★★.', 'Dead on the beat for ★★★.'],
  },
  dabbul: {
    name: 'Dabbul Drop!', term: 'Double drop', points: 900, group: 'special', timed: true,
    how: 'Play the new track as a section starts, both Lows up for a bar.',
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

/** Checked in order, so a combo can need an earlier one (listed before it). */
export const COMBOS: readonly ComboDef[] = [
  { id: 'kickflip', name: 'Kickflip!', term: 'Fade with a swap', points: 400, needs: ['raida', 'swop:*'] },
  { id: 'trippul', name: 'Trippul Swop!', term: 'Three-band swap', points: 750, needs: ['swop:low', 'swop:high', 'swop:mid'], note: 'Each swap 4+ beats apart, Mids last.' },
  { id: 'pull-up', name: 'Pull Up!', term: 'Rewind and drop', points: 500, needs: ['backwud', 'drop'] },
  { id: 'tea', name: 'Tea!', term: 'Bass tease', points: 400, needs: ['chop:low', 'swop:low'] },
  { id: 'old-skool', name: 'Proper Old Skool!', term: 'Blend by ear', points: 500, needs: ['marsta', 'blenda'] },
  { id: 'weeva', name: 'Weeva!', term: 'Three-band wash', points: 600, needs: ['wosha:high', 'wosha:mid', 'wosha:low'] },
  { id: 'trabbul', name: 'Dabbul Trabbul!', term: 'Double drop with a bass swap', points: 600, needs: ['dabbul', 'swop:low'] },
  { id: 'kat-froat', name: 'Kat Froat!', term: 'Scratch-in cut', points: 500, needs: ['scratcha', 'kat'] },
];

export const MODS: Record<ModId, { name: string; term: string; bonus: number; how: string }> = {
  peng: { name: 'Peng!', term: 'On the phrase', bonus: 0.5, how: 'The trick\'s key moment lands within a beat of a phrase start (every 32 beats).' },
  mint: { name: 'Mint!', term: 'Keys match', bonus: 0.25, how: 'The two tracks\' keys are the same or next to each other on the Camelot wheel.' },
};

export const BAILS: Record<BailId, { name: string; term: string; tip: string; cause: string }> = {
  minging: { name: 'Minging!', term: 'Trainwreck', cause: 'Both tracks heard with tempos over 1% apart for two beats, or kicks over a quarter of a beat apart for a bar. Closer than that, Marsta! warns you which way to nudge.', tip: 'Beats drifted apart. Try Sync or nudge.' },
  rank: { name: 'Rank!', term: 'Mud', cause: 'Both bass lines up and heard together for more than two bars.', tip: 'Two bass lines at once. Swop them.' },
  naff: { name: 'Naff!', term: 'Dead air', cause: 'The room goes quiet for over a second mid-mix, or the last track playing runs out.', tip: 'The room went quiet. Keep one deck up.' },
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

/** A combo's parts as line keys, with any combo it needs opened up into its own parts (a combo made of combos). */
export function comboParts(id: ComboId): string[] {
  const c = COMBOS.find((x) => x.id === id)!;
  return c.needs.flatMap((n) => (n.startsWith('combo:') ? comboParts(n.slice(6) as ComboId) : [n]));
}

/** The group a line entry belongs to: its trick's, or gold for a combo. */
export const groupOf = (kind: 'trick' | 'combo', id: string): Group => (kind === 'combo' ? 'special' : TRICKS[id as TrickId].group);
