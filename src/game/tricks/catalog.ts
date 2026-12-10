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
  /** Works on one EQ band; each band counts as its own trick. */
  banded?: boolean;
  /** Has one key moment, so On the phrase (Peng!) and Perfect (Banging!) can apply. */
  timed?: boolean;
}

export const TRICKS: Record<TrickId, TrickDef> = {
  raida: { name: 'Raida!', term: 'Fader ride', points: 250 },
  blenda: { name: 'Blenda!', term: 'Long blend', points: 200 },
  swop: { name: 'Swop!', term: 'EQ swap', points: 400, banded: true, timed: true },
  drop: { name: 'Drop!', term: 'Drop-in from the cue', points: 300, timed: true },
  kat: { name: 'Kat!', term: 'Quick cut', points: 250, timed: true },
  wosha: { name: 'Wosha!', term: 'Wash out', points: 300, banded: true },
  marsta: { name: 'Marsta!', term: 'Beatmatch by ear', points: 600 },
  backwud: { name: 'Backwud!', term: 'Rewind', points: 350, timed: true },
  chop: { name: 'Chop!', term: 'Chop', points: 400, banded: true, timed: true },
  scratcha: { name: 'Scratcha!', term: 'Scratch-in', points: 500, timed: true },
  dabbul: { name: 'Dabbul Drop!', term: 'Double drop', points: 900, timed: true },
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
}

/** Checked in order, so a combo can need an earlier one (Weeva! needs Trippul Swop!). */
export const COMBOS: readonly ComboDef[] = [
  { id: 'the-blend', name: 'The Blend', term: 'EQ blend', points: 400, needs: ['raida', 'swop:high'] },
  { id: 'trippul', name: 'Trippul Swop!', term: 'Three-band swap', points: 750, needs: ['swop:low', 'swop:mid', 'swop:high'] },
  { id: 'pull-up', name: 'Pull Up!', term: 'Rewind and drop', points: 500, needs: ['backwud', 'drop'] },
  { id: 'tea', name: 'Tea!', term: 'Bass tease', points: 400, needs: ['chop:low', 'swop:low'] },
  { id: 'old-skool', name: 'Proper Old Skool!', term: 'Blend by ear', points: 500, needs: ['marsta', 'blenda'] },
  { id: 'weeva', name: 'Weeva!', term: 'Long techno blend', points: 600, needs: ['blenda', 'combo:trippul'] },
  { id: 'trabbul', name: 'Dabbul Trabbul!', term: 'Double drop with a bass swap', points: 600, needs: ['dabbul', 'swop:low'] },
  { id: 'kat-froat', name: 'Kat Froat!', term: 'Scratch-in cut', points: 500, needs: ['scratcha', 'kat'] },
];

export const MODS: Record<ModId, { name: string; term: string; bonus: number }> = {
  peng: { name: 'Peng!', term: 'On the phrase', bonus: 0.5 },
  mint: { name: 'Mint!', term: 'Keys match', bonus: 0.25 },
  banging: { name: 'Banging!', term: 'Perfect timing', bonus: 0.25 },
};

export const BAILS: Record<BailId, { name: string; term: string; tip: string }> = {
  minging: { name: 'Minging!', term: 'Trainwreck', tip: 'Beats drifted apart. Try Sync or nudge.' },
  rank: { name: 'Rank!', term: 'Mud', tip: 'Two bass lines at once. Swop them.' },
  naff: { name: 'Naff!', term: 'Dead air', tip: 'The room went quiet. Keep one deck up.' },
  narsty: { name: 'Narsty!', term: 'Redline', tip: 'Too loud. Ease a fader down.' },
};
