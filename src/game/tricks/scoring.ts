import { BAND_LABEL, COMBOS, comboKey, meets, MODS, TRICKS, trickKey, type Band, type ComboId, type ModId, type Stars, type TrickId } from './catalog';

/** One popup in a line: a trick (with its band) or a named combo. */
export interface LineEntry {
  key: string;
  kind: 'trick' | 'combo';
  id: TrickId | ComboId;
  band?: Band;
  name: string;
  /** Points after stars, repeats, modifiers and a call, before combo and heat. */
  points: number;
  /** A trick's stars; none on specials and combos (the gold tier). */
  stars?: Stars;
  mods: ModId[];
  /** 1 for the first time in a line, then 0.5, then 0.25. */
  repeat: number;
  /** The coach called this trick and it landed in time: its points carry the CALL_MULT boost. */
  called?: boolean;
}

/**
 * A trick the coach called, landed while the call is open: its own points ×1.5 (stacking with combo and heat),
 * and +10 heat when its line banks. Kept here so the boost is one number to change.
 */
export const CALL_MULT = 1.5;
export const CALL_HEAT = 10;

/** A trick's own points by its stars, and the heat each star past the first adds when its line banks. */
export const STAR_MULT: Record<Stars, number> = { 1: 1, 2: 1.5, 3: 2 };
export const STAR_HEAT = 5;

export interface Tier {
  name: 'Cold' | 'Warm' | 'Hot' | 'On fire';
  min: number;
  mult: number;
}
export const TIERS: readonly Tier[] = [
  { name: 'Cold', min: 0, mult: 1 },
  { name: 'Warm', min: 25, mult: 1.5 },
  { name: 'Hot', min: 50, mult: 2 },
  { name: 'On fire', min: 75, mult: 3 },
];
export const MAX_HEAT = 100;
export const BAIL_HEAT = 35;
/** Bars heat holds after a line before it cools one point a bar. */
export const HEAT_HOLD_BARS = 64;

export function tierFor(heat: number): Tier {
  let tier = TIERS[0];
  for (const t of TIERS) if (heat >= t.min) tier = t;
  return tier;
}

const REPEAT = [1, 0.5, 0.25];

/** Name shown for a trick entry, with its band: "Swop! Highs". */
export function entryLabel(e: Pick<LineEntry, 'name' | 'band'>): string {
  return e.band ? `${e.name} ${BAND_LABEL[e.band]}` : e.name;
}

/**
 * Adds a landed trick to a line and returns the new entries: the trick, then any named combo it
 * completes. Stars pay ×1, ×1.5 or ×2; repeats of one trick in a line pay 50%, then 25%; modifiers add their bonus.
 * `blocked` holds combos whose timing rule the engine says failed (Trippul Swop! too close).
 */
export function addTrick(
  line: readonly LineEntry[], id: TrickId, band: Band | undefined, mods: ModId[], blocked: ReadonlySet<ComboId> = new Set(),
  called = false,
  stars?: Stars,
): LineEntry[] {
  const def = TRICKS[id];
  const key = trickKey(id, def.banded ? band : undefined);
  const times = line.filter((e) => e.key === key).length;
  const repeat = REPEAT[Math.min(times, REPEAT.length - 1)];
  const rated = def.group === 'special' ? undefined : (stars ?? 1);
  const trick: LineEntry = {
    key,
    kind: 'trick',
    id,
    ...(def.banded && band ? { band } : {}),
    name: def.name,
    points: 0,
    mods,
    repeat,
    ...(rated ? { stars: rated } : {}),
    ...(called ? { called: true } : {}),
  };
  trick.points = trickPoints(trick);
  const out = [trick];
  const keys = new Set([...line, trick].map((e) => e.key));
  for (const c of COMBOS) {
    const ck = comboKey(c.id);
    if (keys.has(ck) || blocked.has(c.id) || !c.needs.every((n) => [...keys].some((k) => meets(n, k)))) continue;
    out.push({ key: ck, kind: 'combo', id: c.id, name: c.name, points: c.points, mods: [], repeat: 1 });
    keys.add(ck);
  }
  return out;
}

/** A trick entry's points: base × stars × repeat × (1 + modifiers) × call. */
export function trickPoints(e: Pick<LineEntry, 'id' | 'mods' | 'repeat' | 'stars' | 'called'>): number {
  const bonus = e.mods.reduce((sum, m) => sum + MODS[m].bonus, 0);
  const star = e.stars ? STAR_MULT[e.stars] : 1;
  return Math.round(TRICKS[e.id as TrickId].points * star * e.repeat * (1 + bonus) * (e.called ? CALL_MULT : 1));
}

/** The same trick entry with more stars (a long trick that kept going), its points worked out again. */
export function restar(e: LineEntry, stars: Stars): LineEntry {
  const up = { ...e, stars };
  return { ...up, points: trickPoints(up) };
}

/** Different entries in a line: the combo multiplier. */
export const comboOf = (line: readonly LineEntry[]) => new Set(line.map((e) => e.key)).size;
export const sumOf = (line: readonly LineEntry[]) => line.reduce((sum, e) => sum + e.points, 0);
/** What the line would bank now: sum × combo × heat. */
export const lineTotal = (line: readonly LineEntry[], heat: number) =>
  Math.round(sumOf(line) * comboOf(line) * tierFor(heat).mult);

export interface Landing {
  total: number;
  heatGain: number;
  heat: number;
}

/**
 * Banks a clean line: +10 heat per different entry, +5 per modifier and per star past the first, +10 more when it
 * holds something none of the last three lines did, and CALL_HEAT for a called trick landed in it.
 */
export function landLine(line: readonly LineEntry[], heat: number, recent: readonly (readonly string[])[]): Landing {
  const total = lineTotal(line, heat);
  const keys = [...new Set(line.map((e) => e.key))];
  const seen = new Set(recent.slice(0, 3).flat());
  const fresh = keys.some((k) => !seen.has(k));
  const mods = line.reduce((n, e) => n + e.mods.length + (e.stars ? e.stars - 1 : 0), 0);
  const called = line.filter((e) => e.called).length;
  const heatGain = line.length ? 10 * keys.length + STAR_HEAT * mods + (fresh ? 10 : 0) + CALL_HEAT * called : 0;
  return { total, heatGain, heat: Math.min(MAX_HEAT, heat + heatGain) };
}

export const bailHeat = (heat: number) => Math.max(0, heat - BAIL_HEAT);
