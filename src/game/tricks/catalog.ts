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
export type ComboId = 'the-blend' | 'trippul' | 'pull-up' | 'tea' | 'old-skool' | 'weeva' | 'trabbul' | 'kat-froat';
export type BailId = 'minging' | 'rank' | 'naff' | 'narsty';
export type ModId = 'peng' | 'mint' | 'banging';

export interface TrickDef {
  name: string;
  /** What DJs call it. */
  term: string;
  points: number;
  /** How to land it, for the trick list: what the engine looks for, in plain words. */
  how: string;
  /** Works on one EQ band; each band counts as its own trick. */
  banded?: boolean;
  /** Has one key moment, so On the phrase (Peng!) and Perfect (Banging!) can apply. */
  timed?: boolean;
}

export const TRICKS: Record<TrickId, TrickDef> = {
  raida: { name: 'Raida!', term: 'Fader ride', points: 250, how: 'Hand over slowly, with the channel faders or the crossfader: the new track up, the old one down, over 8 beats or more, never pulling back more than 10%.' },
  blenda: { name: 'Blenda!', term: 'Long blend', points: 200, how: 'Keep both tracks heard together for 32 beats (8 bars), beats lined up: Sync matches the speed, then nudge until the kicks land together. Keep one bass down, or two basses turn to mud (Rank!).' },
  swop: { name: 'Swop!', term: 'EQ swap', points: 400, how: 'Take a band down on the old track and bring the same band up on the new one within a beat, both heard as it starts. Lows, Mids and Highs each count.', banded: true, timed: true },
  drop: { name: 'Drop!', term: 'Drop-in from the cue', points: 300, how: 'Start the new track from its cue with its fader already open, right on a beat of the playing track.', timed: true },
  kat: { name: 'Kat!', term: 'Quick cut', points: 250, how: 'Slam the crossfader (or a fader) from the old track to the new one in under 150 ms, on the beat.', timed: true },
  wosha: { name: 'Wosha!', term: 'Wash out', points: 300, how: 'Roll one band of the old track from up to down, steadily, over 8 beats or more. Each band counts.', banded: true },
  marsta: { name: 'Marsta!', term: 'Beatmatch by ear', points: 600, how: 'Match the new track by hand, no Sync: its speed with the tempo slider, then nudge until its kicks land on the other track\'s, and hold it a bar. Its fader can be down (lining it up in your headphones counts).' },
  backwud: { name: 'Backwud!', term: 'Rewind', points: 350, how: 'Spin the old track backwards, then let it go quiet within two beats.', timed: true },
  chop: { name: 'Chop!', term: 'Chop', points: 400, how: 'Kill one band of the old track and bring it back four times in two bars, each cut on a beat.', banded: true, timed: true },
  scratcha: { name: 'Scratcha!', term: 'Scratch-in', points: 500, how: 'With the new track playing, open its fader and rock its record, then let go on the old track\'s beat while the playhead is blue: two beats later the beats must sit together.', timed: true },
  dabbul: { name: 'Dabbul Drop!', term: 'Double drop', points: 900, how: 'Both tracks start a phrase together (within an eighth of a beat), then play a bar with both basses up.', timed: true },
};

/** A line entry's identity: the trick, plus its band for banded tricks ("swop:high"). */
export const trickKey = (id: TrickId, band?: Band) => (band ? `${id}:${band}` : id);
export const comboKey = (id: ComboId) => `combo:${id}`;

export interface ComboDef {
  id: ComboId;
  name: string;
  term: string;
  points: number;
  /** Line entry keys that must all be in one line. */
  needs: string[];
  /** An extra rule the engine checks, for the trick list. */
  note?: string;
}

/** Checked in order, so a combo can need an earlier one (Weeva! needs Trippul Swop!). */
export const COMBOS: readonly ComboDef[] = [
  { id: 'the-blend', name: 'The Blend', term: 'EQ blend', points: 400, needs: ['raida', 'swop:high'] },
  { id: 'trippul', name: 'Trippul Swop!', term: 'Three-band swap', points: 750, needs: ['swop:low', 'swop:mid', 'swop:high'], note: 'Each swap at least 4 beats apart.' },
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
  banging: { name: 'Banging!', term: 'Perfect timing', bonus: 0.25, how: 'The trick\'s key moment lands within 1/32 of a beat.' },
};

export const BAILS: Record<BailId, { name: string; term: string; tip: string; cause: string }> = {
  minging: { name: 'Minging!', term: 'Trainwreck', cause: 'Both tracks heard with tempos over 1% apart, or beats over an eighth of a beat apart, for two beats.', tip: 'Beats drifted apart. Try Sync or nudge.' },
  rank: { name: 'Rank!', term: 'Mud', cause: 'Both bass lines up and heard together for more than two bars.', tip: 'Two bass lines at once. Swop them.' },
  naff: { name: 'Naff!', term: 'Dead air', cause: 'The room goes quiet for over a second mid-mix.', tip: 'The room went quiet. Keep one deck up.' },
  narsty: { name: 'Narsty!', term: 'Redline', cause: 'The master stays too loud for a whole bar.', tip: 'Too loud. Ease a fader down.' },
};
