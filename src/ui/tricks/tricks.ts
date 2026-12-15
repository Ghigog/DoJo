import { BAND_LABEL, BAILS, groupOf, MODS, TRICKS, type Group, type Stars, type TrickId } from '../../game/tricks/catalog';
import type { Progress, TrickEvent } from '../../game/tricks/engine';
import { BAIL_HEAT, CALL_MULT, comboOf, MAX_HEAT, sumOf, tierFor, type LineEntry, type Tier } from '../../game/tricks/scoring';
import { trickIcon } from './icons';
import './tricks.css';

export type CoachMood = 'neutral' | 'cheer' | 'hmm' | 'celebrate';

export interface TricksOptions {
  /** The coach reacts: cheer on a landed line, celebrate on reaching On fire, hmm on a bail. */
  onMood?: (mood: CoachMood) => void;
  /** The score or the heat was clicked: open the trick list on that part. */
  onOpenList?: (part: 'tricks' | 'heat' | 'combos') => void;
  /**
   * A landed line's next-star tip, for the coach to say in his own bubble. Return false when he can't (he's already
   * saying something, or there's no room beside him): the landed card shows it instead.
   */
  onTip?: (tip: string) => boolean;
  /** Timers, for tests. */
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (handle: unknown) => void;
}

/** How long a landed line's card stays once its multipliers have hit, and how long a bail card stays. */
export const LAND_MS = 1800;
/** A landed card that carries the next-star tip itself (the coach couldn't say it) stays a little longer. */
export const LAND_TIP_MS = 2800;
/**
 * The landed sequence (Nico): the heat bar fills first, then each multiplier over ×1 (the heat tier's, then the
 * combo's) flies from the board into the trick's sticker, HIT_GAP_MS apart, the first landing at FIRST_HIT_MS; each
 * takes FLY_MS in the air. The set score, the new tier and the coach's tip follow SETTLE_MS after the last hit.
 */
export const FIRST_HIT_MS = 1100;
export const HIT_GAP_MS = 800;
export const FLY_MS = 500;
export const SETTLE_MS = 400;
/** How far a hit knocks the sticker back, in px: ×1.5 a nudge, ×2 a shove, ×3 a big hit. */
export const knockPower = (mult: number) => Math.round(10 + (mult - 1) * 18);
/** Stickers on the landed card, at most. */
export const LAND_ICONS = 3;
export const BAIL_MS = 4000;
export const MOOD_MS = 2500;
/** Popups shown at once; older ones in the line drop off. */
export const MAX_POPS = 4;

/** A trick group's accent: the popup's stripe and the trick list's rows. */
export const groupColor = (g: Group) => `var(--color-group-${g})`;
/** Paints a node in a group's colour: `--stripe`, and `--on-stripe`, the text colour that passes on it. */
export function setStripe(node: HTMLElement, g: Group) {
  node.style.setProperty('--stripe', groupColor(g));
  node.style.setProperty('--on-stripe', `var(--color-on-group-${g})`);
}

/** "★★☆": a trick's stars out of 3. */
export const starText = (stars: Stars) => '★'.repeat(stars) + '☆'.repeat(3 - stars);

/** The coach's tip for the next star, or null at ★★★ (and for specials and combos). */
export function nextStarTip(e: Pick<LineEntry, 'kind' | 'id' | 'stars'>): string | null {
  if (e.kind !== 'trick' || !e.stars || e.stars >= 3) return null;
  return TRICKS[e.id as TrickId].next?.[e.stars - 1] ?? null;
}

/** The landed card's stickers: the line's tricks, newest first, one each, at most LAND_ICONS. */
export function landedIcons(line: readonly Pick<LineEntry, 'id' | 'band'>[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const e of [...line].reverse()) {
    for (const img of trickIcon(e.id, e.band)) {
      if (seen.has(img) || out.length >= LAND_ICONS) continue;
      seen.add(img);
      out.push(img);
    }
  }
  return out;
}

/** The landed card's one coach line: the next-star tip of the newest trick short of ★★★, if any. */
export function landedTip(line: readonly Pick<LineEntry, 'kind' | 'id' | 'stars'>[]): string | null {
  for (const e of [...line].reverse()) {
    const tip = nextStarTip(e);
    if (tip) return tip;
  }
  return null;
}

/** "1 / 2 bars", "3 / 8 cuts". */
export function progressText(p: Pick<Progress, 'value' | 'max' | 'unit'>): string {
  if (p.unit === 'tip') return '';
  if (p.unit === 'cuts') return `${Math.floor(p.value)} / ${p.max} cuts`;
  const bars = (n: number) => Math.floor(n / 4);
  const max = bars(p.max);
  return `${Math.min(max, bars(p.value))} / ${max} ${max === 1 ? 'bar' : 'bars'}`;
}

/** One progress bar: the trick's name, a fill in its group colour, a star at each mark. */
export function progressRow(p: Progress): HTMLElement {
  const row = el('div', 'dojo-progress');
  row.dataset.key = p.key;
  setStripe(row, TRICKS[p.id].group);
  const name = p.band ? `${TRICKS[p.id].name} ${BAND_LABEL[p.band]}` : TRICKS[p.id].name;
  // A helper with no bar: the trick's name and what to do now.
  if (p.unit === 'tip') {
    row.dataset.tip = 'true';
    row.append(el('span', 'dojo-progress-name', name), el('span', 'dojo-progress-hint', p.hint ?? ''));
    return row;
  }
  const track = el('div', 'dojo-progress-track');
  track.setAttribute('role', 'progressbar');
  track.setAttribute('aria-label', name);
  track.setAttribute('aria-valuemin', '0');
  track.setAttribute('aria-valuemax', String(p.max));
  track.setAttribute('aria-valuenow', String(Math.min(p.max, Math.round(p.value * 10) / 10)));
  track.setAttribute('aria-valuetext', progressText(p));
  const fill = el('div', 'dojo-progress-fill');
  fill.style.setProperty('--p', String(Math.max(0, Math.min(1, p.value / p.max))));
  track.append(fill);
  // Bar lines for beats, and a star at each mark (lit once reached).
  if (p.unit === 'beats') for (let b = 4; b < p.max; b += 4) {
    const tick = el('span', 'dojo-progress-bar-line');
    tick.style.setProperty('--at', String(b / p.max));
    track.append(tick);
  }
  for (const m of p.marks) {
    const mark = el('span', 'dojo-progress-mark', '★'.repeat(m.stars));
    mark.style.setProperty('--at', String(m.at / p.max));
    mark.dataset.reached = String(p.value >= m.at);
    track.append(mark);
  }
  row.append(el('span', 'dojo-progress-name', name), track, el('span', 'dojo-progress-count', progressText(p)));
  // What to do next, live.
  if (p.hint) {
    row.dataset.near = 'true';
    row.append(el('span', 'dojo-progress-hint', p.hint));
  }
  return row;
}

/** Four sparkles around a gold card (decorative). */
export function sparkles(): HTMLElement {
  const box = el('span', 'dojo-sparkles');
  box.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 4; i++) box.append(el('span', 'dojo-sparkle', '✦'));
  return box;
}

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const tierKey = (t: Tier) => t.name.toLowerCase().replace(' ', '-');
export const multText = (m: number) => `×${m % 1 ? m.toFixed(1) : m}`;
const REPEAT_NOTE: Record<number, string> = { 0.5: 'again · half', 0.25: 'again · quarter' };

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) => {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/**
 * The trick scoring HUD, after Dylan's prototype. `board` (set score, heat bar split in four tiers
 * and a round multiplier sticker) goes in the header; `pops` (trick cards, the running total, the
 * LANDED stamp, the bail card) lies over the board itself (`createApp` hangs it over the logo instead), so nothing ever covers the decks or the
 * mixer, and never takes a pointer.
 * Feed it the engine's events with `handle`.
 */
export function createTricks(options: TricksOptions = {}) {
  const later = options.setTimeout ?? ((fn, ms) => window.setTimeout(fn, ms));
  const cancel = options.clearTimeout ?? ((h) => window.clearTimeout(h as number));

  const board = el('div', 'dojo-tricks-board');
  // Score and heat are buttons: each opens the trick list (score → the tricks, heat → its rules).
  const scoreBox = el('button', 'dojo-tricks-score dojo-tricks-open');
  scoreBox.type = 'button';
  scoreBox.addEventListener('click', () => options.onOpenList?.('tricks'));
  const scoreValue = el('output', 'dojo-tricks-points', '0');
  scoreBox.append(el('span', 'dojo-tricks-label', 'Set score'), scoreValue);
  scoreBox.setAttribute('aria-label', 'Set score 0. Show the trick list');

  const heat = el('div', 'dojo-tricks-heat');
  heat.setAttribute('role', 'meter');
  heat.setAttribute('aria-label', 'Heat');
  heat.setAttribute('aria-valuemin', '0');
  heat.setAttribute('aria-valuemax', String(MAX_HEAT));
  // The tier's name in the band (Cold, Warm, Hot, On fire), its points multiplier beside the value.
  const heatHead = el('div', 'dojo-tricks-heat-head');
  const heatName = el('span', 'dojo-tricks-label dojo-tricks-tier');
  const heatValue = el('span', 'dojo-tricks-heat-value');
  const heatMult = el('span', 'dojo-tricks-heat-mult');
  const heatMultText = el('span', 'dojo-tricks-heat-mult-text');
  const flame = '<svg class="dojo-tricks-flame" viewBox="0 0 26 22" aria-hidden="true"><path d="M13 1c2 5 8 7 8 13a8 8 0 0 1-16 0c0-4 3-5 3-9 2 2 3 3 3 5 1-3 2-6 2-9z" style="fill:var(--color-star)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
  heatMult.innerHTML = flame;
  heatMult.append(heatMultText);
  const heatRead = el('span', 'dojo-tricks-heat-read');
  heatRead.append(heatValue, heatMult);
  heatHead.append(heatName, heatRead);
  const track = el('div', 'dojo-tricks-track');
  const bar = el('div', 'dojo-tricks-fill');
  track.append(bar);
  heat.append(heatHead, track);

  // The combo circle: the open line's combo, ×1 until a second trick joins it. A button of its own (Nico): it opens
  // the trick list on its Combos tab, as the heat card opens Heat & boosts.
  const comboBox = el('button', 'dojo-tricks-combo dojo-tricks-open');
  comboBox.type = 'button';
  comboBox.addEventListener('click', () => options.onOpenList?.('combos'));
  const comboMult = el('span', 'dojo-tricks-combo-mult');
  comboMult.setAttribute('aria-hidden', 'true');
  const comboWord = el('span', 'dojo-tricks-combo-word', 'Combo');
  comboWord.setAttribute('aria-hidden', 'true');
  comboBox.append(comboMult, comboWord);
  const heatBox = el('button', 'dojo-tricks-heat-box dojo-tricks-open');
  heatBox.type = 'button';
  heatBox.setAttribute('aria-description', 'Show heat and boosts');
  heatBox.addEventListener('click', () => options.onOpenList?.('heat'));
  heatBox.append(heat);
  board.append(scoreBox, heatBox, comboBox);

  const pops = el('div', 'dojo-tricks-pops');
  pops.setAttribute('aria-live', 'polite');
  const stack = el('div', 'dojo-tricks-stack');
  const total = el('div', 'dojo-tricks-total');
  const result = el('div', 'dojo-tricks-result');
  // Long tricks under way: a bar each, with where each star is earned, so the DJ knows when to move.
  const meters = el('div', 'dojo-tricks-progress');
  pops.append(stack, total, result, meters);
  board.append(pops);

  let fadeTimer: unknown = null;
  let moodTimer: unknown = null;
  let heatNow = 0;
  let lastTier: Tier = tierFor(0);

  /** The bar and its value; `tier` names the band and its multiplier (a landing shows the new one only at its end). */
  function renderHeat(value: number, tier: Tier) {
    heatNow = value;
    bar.style.setProperty('--heat', String(Math.max(0, Math.min(1, value / MAX_HEAT))));
    heat.setAttribute('aria-valuenow', String(Math.round(value)));
    heatValue.textContent = `${Math.round(value)} / ${MAX_HEAT}`;
    renderTier(tier);
  }
  function renderTier(tier: Tier) {
    board.dataset.tier = tierKey(tier);
    heatName.textContent = tier.name;
    heatMultText.textContent = multText(tier.mult);
    heat.setAttribute('aria-valuetext', `${tier.name}, points ${multText(tier.mult)}`);
    heatBox.setAttribute('aria-label', `Heat ${Math.round(heatNow)} of ${MAX_HEAT}, ${tier.name}, points ${multText(tier.mult)}. Show heat and boosts`);
    lastTier = tier;
  }
  function setCombo(n: number) {
    comboMult.textContent = multText(Math.max(1, n));
    comboBox.dataset.live = String(n > 1);
    comboBox.setAttribute('aria-label', `Combo ${multText(Math.max(1, n))}. Show the combos`);
  }
  renderHeat(0, lastTier);
  setCombo(1);

  const mood = (m: CoachMood) => {
    if (!options.onMood) return;
    if (moodTimer !== null) cancel(moodTimer);
    options.onMood(m);
    moodTimer = later(() => {
      moodTimer = null;
      options.onMood?.('neutral');
    }, MOOD_MS);
  };

  const stopFade = () => {
    if (fadeTimer !== null) cancel(fadeTimer);
    fadeTimer = null;
    pops.dataset.fading = 'false';
  };
  function clearPops() {
    finishLanding();
    stopFade();
    stack.replaceChildren();
    total.replaceChildren();
    result.replaceChildren();
    meters.replaceChildren();
    pops.querySelector(':scope > .dojo-sparkles')?.remove();
    pops.dataset.state = 'idle';
    ending = false;
  }
  /** A line's end (landed, bailed, dropped) is showing: helpers wait until it fades. */
  let ending = false;
  /** A landing's timers still to run, and what puts its end state in place at once if something cuts it short. */
  let landTimers: unknown[] = [];
  let landEnd: (() => void) | null = null;
  function finishLanding() {
    for (const h of landTimers) cancel(h);
    landTimers = [];
    const end = landEnd;
    landEnd = null;
    end?.();
  }
  /** The helpers last sent with no line open, shown once nothing else is. */
  let freeItems: readonly Progress[] = [];
  clearPops();

  const fadeAfter = (ms: number) => {
    stopFade();
    ending = true;
    fadeTimer = later(() => {
      pops.dataset.fading = 'true';
      fadeTimer = later(() => {
        clearPops();
        showFree();
      }, 300);
    }, ms);
  };

  /** With no line open: a hold building in the headphones (Marsta!) and the helpers show on their own. */
  function showFree() {
    if (lineOpen || ending) return;
    if (freeItems.length) {
      stopFade();
      pops.dataset.state = 'line';
      renderProgress(freeItems);
    } else if (pops.dataset.state === 'line') clearPops();
  }

  function pop(e: LineEntry) {
    const card = el('div', 'dojo-trick-pop');
    card.dataset.kind = e.kind;
    card.dataset.key = e.key;
    const group = groupOf(e.kind, e.id);
    card.dataset.group = group;
    pops.dataset.group = group;
    setStripe(card, group);
    setStripe(pops, group);
    // Cards tilt a couple of degrees either way, like the prototype; named combos a little more.
    card.style.setProperty('--tilt', e.kind === 'combo' ? '-3deg' : stack.children.length % 2 ? '1.5deg' : '-2deg');
    const icons = el('div', 'dojo-trick-icons');
    icons.innerHTML = trickIcon(e.id, e.band).join('');
    const body = el('div', 'dojo-trick-body');
    const kind = e.kind === 'combo' ? 'Named combo' : e.band ? BAND_LABEL[e.band] : 'Trick';
    const ptsRow = el('div', 'dojo-trick-pts-row');
    ptsRow.append(el('span', 'dojo-trick-pts', `+${fmt(e.points)}`));
    if (REPEAT_NOTE[e.repeat]) ptsRow.append(el('span', 'dojo-trick-note', REPEAT_NOTE[e.repeat]));
    body.append(el('div', 'dojo-trick-kind', kind), el('div', 'dojo-trick-name', e.name));
    if (e.stars) {
      const stars = el('span', 'dojo-trick-stars', starText(e.stars));
      stars.setAttribute('aria-label', `${e.stars} of 3 stars`);
      body.append(stars);
    }
    body.append(ptsRow);
    if (e.mods.length || e.called) {
      const tags = el('div', 'dojo-trick-mods');
      // The coach's call: shown first, since it's the biggest boost on the card.
      if (e.called) tags.append(el('span', 'dojo-trick-mod is-called', `Called ${multText(CALL_MULT)}`));
      for (const m of e.mods) tags.append(el('span', 'dojo-trick-mod', `${MODS[m].name} +${MODS[m].bonus * 100}%`));
      body.append(tags);
    }
    if (e.called) card.dataset.called = 'true';
    card.append(el('div', 'dojo-trick-stripe'), icons, body);
    const tip = nextStarTip(e);
    if (tip) card.append(el('p', 'dojo-trick-next', tip));
    // Gold sparkles round the whole popup (on the card itself its tilt would carry them over the text).
    pops.querySelector(':scope > .dojo-sparkles')?.remove();
    if (group === 'special') pops.append(sparkles());
    stack.append(card);
    while (stack.children.length > MAX_POPS) stack.firstElementChild?.remove();
  }

  /**
   * NOT BANKED YET while the line is open, with how to bank it (the old deck out: the line banks once it has been
   * quiet a bar). The combo shows in the board's circle, the heat multiplier on the heat card (Nico).
   */
  function showUnbanked(line: readonly LineEntry[]) {
    setCombo(comboOf(line));
    const label = el('span', 'dojo-tricks-unbanked', 'Not banked yet');
    if (outDeck) label.append(el('span', 'dojo-tricks-bank', `Take deck ${outDeck} out`));
    total.replaceChildren(label);
  }

  let shown: LineEntry[] = [];
  /** The open line's outgoing deck: taking it out banks the line. */
  let outDeck: string | null = null;
  /** A line is open in the engine (between 'open' and its land, bail or cancel). */
  let lineOpen = false;

  function renderProgress(items: readonly Progress[]) {
    meters.replaceChildren(...items.slice(0, 2).map(progressRow));
    // No trick card yet: the popup's stripe takes the first bar's colour.
    if (!stack.children.length && items.length) setStripe(pops, TRICKS[items[0].id].group);
  }

  /**
   * A banked line (Nico): the card names the trick with its points before any multiplier; the heat bar fills with
   * "+N heat" rising off it; then the heat tier's multiplier, and then the combo's, fly from the board into the
   * trick's sticker, knocking it back (harder for a bigger multiplier) as the points grow to the line's total; then
   * the set score, the new tier, the coach's cheer and his next-star tip.
   */
  function land(e: Extract<TrickEvent, { type: 'land' }>) {
    lineOpen = false;
    meters.replaceChildren();
    clearPops();
    const before = lastTier;
    const banked = e.line.length ? e.line : shown;
    const combo = Math.max(1, comboOf(banked));
    const sum = sumOf(banked);
    renderHeat(e.heat, before);
    if (e.heatGain > 0) riseGain(e.heatGain);
    pops.dataset.state = 'land';

    const newest = banked.at(-1);
    if (newest) setStripe(pops, groupOf(newest.kind, newest.id));
    const stamp = el('div', 'dojo-tricks-stamp is-landed');
    const icons = el('div', 'dojo-trick-icons');
    icons.setAttribute('aria-hidden', 'true');
    icons.innerHTML = landedIcons(banked).join('');
    const burst = el('span', 'dojo-tricks-burst');
    if (icons.childElementCount) icons.prepend(burst);
    const title = el('div', 'dojo-tricks-stamp-title', newest?.name ?? 'Landed');
    if (newest?.stars) {
      const stars = el('span', 'dojo-trick-stars', starText(newest.stars));
      stars.setAttribute('aria-label', `${newest.stars} of 3 stars`);
      title.append(stars);
    }
    const pts = el('div', 'dojo-tricks-stamp-pts');
    // Under the points: the multipliers as they hit (nothing before), so the card stays narrow over the logo.
    const note = el('div', 'dojo-tricks-stamp-note');
    stamp.append(...(icons.childElementCount ? [icons] : []), title, pts, note);
    result.replaceChildren(stamp);

    // The multipliers that hit, in order, and the points after each.
    const hits: { mult: number; label: string; cls: string; from: () => Element; value: number }[] = [];
    if (before.mult > 1) {
      hits.push({ mult: before.mult, label: before.name, cls: 'is-heat', from: () => (visible(heatMult) ? heatMult : track), value: Math.round(sum * before.mult) });
    }
    if (combo > 1) hits.push({ mult: combo, label: 'Combo', cls: 'is-combo', from: () => comboBox, value: e.total });
    if (hits.length) hits[hits.length - 1].value = e.total;
    pts.textContent = `+${fmt(hits.length ? sum : e.total)}`;
    // Wide enough for the total from the start, so the card doesn't grow as the multipliers land.
    pts.style.minWidth = `${fmt(e.total).length + 1}ch`;
    const said: string[] = [];

    const at = (ms: number, fn: () => void) => landTimers.push(later(fn, ms));
    hits.forEach((h, i) => {
      const hitAt = FIRST_HIT_MS + i * HIT_GAP_MS;
      at(hitAt - FLY_MS, () => fly(`${multText(h.mult)}`, h.label, h.cls, h.from(), icons.childElementCount ? icons : pts));
      at(hitAt, () => {
        pts.textContent = `+${fmt(h.value)}`;
        said.push(`${multText(h.mult)} ${h.label}`);
        showSaid(note, said);
        if (h.cls === 'is-combo') setCombo(1);
        knock(icons, burst, pts, stamp, h.mult);
      });
    });

    let done = false;
    landEnd = () => {
      if (done) return;
      done = true;
      pts.textContent = `+${fmt(e.total)}`;
      if (hits.length) showSaid(note, hits.map((h) => `${multText(h.mult)} ${h.label}`));
      setCombo(1);
      renderTier(e.tier);
      scoreValue.textContent = fmt(e.score);
      scoreBox.setAttribute('aria-label', `Set score ${fmt(e.score)}. Show the trick list`);
      bump(scoreValue);
      mood(e.tier.name === 'On fire' && before.name !== 'On fire' ? 'celebrate' : 'cheer');
    };
    const settle = hits.length ? FIRST_HIT_MS + (hits.length - 1) * HIT_GAP_MS + SETTLE_MS : 0;
    const wrapUp = () => {
      landEnd?.();
      landEnd = null;
      landTimers = [];
      // The next-star tip: the coach says it if he can, else it goes on the card.
      const tip = landedTip(banked);
      const onCard = !!tip && !options.onTip?.(tip);
      if (onCard) stamp.append(el('p', 'dojo-trick-next', tip!));
      fadeAfter(onCard ? LAND_TIP_MS : LAND_MS);
    };
    if (settle) at(settle, wrapUp);
    else wrapUp();
  }

  /** "×1.5 Warm · ×2 Combo", each multiplier kept whole where the line wraps. */
  function showSaid(note: HTMLElement, parts: readonly string[]) {
    note.replaceChildren(...parts.flatMap((p, i) => (i ? [' · ', el('span', '', p)] : [el('span', '', p)])));
  }

  const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canAnimate = (node: Element) => typeof (node as HTMLElement).animate === 'function' && !reduced();
  const visible = (node: Element) => node.getBoundingClientRect().width > 0;

  /** "+N heat" rises up off the bar and fades. */
  function riseGain(gain: number) {
    const tag = el('span', 'dojo-tricks-gain', `+${gain} heat`);
    heat.append(tag);
    if (!canAnimate(tag)) {
      later(() => tag.remove(), FIRST_HIT_MS);
      return;
    }
    tag
      .animate(
        [
          { opacity: 0, transform: 'translate(-50%, 0)' },
          { opacity: 1, transform: 'translate(-50%, -12px)', offset: 0.15 },
          { opacity: 1, transform: 'translate(-50%, -38px)', offset: 0.75 },
          { opacity: 0, transform: 'translate(-50%, -48px)' },
        ],
        { duration: FIRST_HIT_MS + 100, easing: 'ease-out', fill: 'forwards' },
      )
      .finished.then(() => tag.remove(), () => tag.remove());
  }

  /** A multiplier token flies in an arc from the board to the trick's sticker. */
  function fly(mult: string, label: string, cls: string, from: Element, to: Element) {
    const a = from.getBoundingClientRect();
    const b = to.getBoundingClientRect();
    if (!a.width || !b.width) return;
    const token = el('div', `dojo-tricks-token ${cls}`, mult);
    token.append(el('small', '', label));
    document.body.append(token);
    if (!canAnimate(token)) {
      token.remove();
      return;
    }
    const x0 = a.left + a.width / 2, y0 = a.top + a.height / 2;
    const dx = b.left + b.width / 2 - x0, dy = b.top + b.height / 2 - y0;
    token.style.left = `${x0}px`;
    token.style.top = `${y0}px`;
    token
      .animate(
        [
          { transform: 'translate(-50%, -50%) scale(1) rotate(-8deg)' },
          { transform: `translate(calc(-50% + ${dx * 0.5}px), calc(-50% + ${dy * 0.5 - 40}px)) scale(1.5) rotate(0deg)`, offset: 0.5 },
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.9) rotate(8deg)` },
        ],
        { duration: FLY_MS, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'forwards' },
      )
      .finished.then(() => token.remove(), () => token.remove());
  }

  /** A hit: the sticker is knocked back (away, tipped, smaller) by the multiplier's power and springs back. */
  function knock(icons: HTMLElement, burst: HTMLElement, pts: HTMLElement, stamp: HTMLElement, mult: number) {
    bump(pts);
    if (!canAnimate(icons)) return;
    const p = knockPower(mult);
    const frames: Keyframe[] = [];
    for (let i = 0; i <= 10; i++) {
      const k = i / 10;
      const spring = i === 10 ? 0 : Math.exp(-k * 6) * Math.cos(k * 20);
      frames.push({ transform: `translateX(${(-p * 0.5 * spring).toFixed(1)}px) rotate(${(-4 - p * 0.7 * spring).toFixed(1)}deg) scale(${(1 - 0.014 * p * Math.max(0, spring)).toFixed(3)})` });
    }
    icons.animate(frames, { duration: 800 });
    stamp.animate(
      [{ transform: 'translateX(0)' }, { transform: `translateX(${-p * 0.2}px)` }, { transform: `translateX(${p * 0.08}px)` }, { transform: 'translateX(0)' }],
      { duration: 400, easing: 'ease-out' },
    );
    burst.animate(
      [
        { opacity: 1, transform: 'scale(0.5) rotate(0deg)' },
        { opacity: 1, transform: `scale(${0.9 + p / 60}) rotate(20deg)`, offset: 0.3 },
        { opacity: 0, transform: `scale(${1 + p / 60}) rotate(30deg)` },
      ],
      { duration: 450, easing: 'ease-out' },
    );
  }

  /** A number that just changed pops. */
  function bump(node: HTMLElement) {
    if (!canAnimate(node)) return;
    node.animate([{ transform: 'scale(1.3)' }, { transform: 'scale(1)' }], { duration: 300, easing: 'ease-out' });
  }

  function handle(e: TrickEvent) {
    switch (e.type) {
      case 'open':
        lineOpen = true;
        clearPops();
        shown = [];
        outDeck = e.out ?? null;
        freeItems = [];
        setCombo(1);
        pops.dataset.state = 'line';
        break;
      case 'trick':
        stopFade();
        result.replaceChildren();
        pops.dataset.state = 'line';
        // A trick that earned another star, or that a Dabbul Drop! took the place of: its old card goes.
        for (const key of [...(e.replaced ?? []), ...(e.upgrade ? e.entries.map((x) => x.key) : [])]) {
          stack.querySelector(`.dojo-trick-pop[data-key="${key}"]`)?.remove();
        }
        e.entries.forEach(pop);
        shown = e.line;
        showUnbanked(e.line);
        break;
      case 'land':
        land(e);
        break;
      case 'bail': {
        finishLanding();
        lineOpen = false;
        setCombo(1);
        meters.replaceChildren();
        renderHeat(e.heat, e.tier);
        const b = BAILS[e.id];
        stack.replaceChildren();
        total.replaceChildren();
        const card = el('div', 'dojo-tricks-stamp is-bail');
        const icon = el('div', 'dojo-trick-icons');
        icon.innerHTML = trickIcon(e.id).join('');
        card.append(
          icon,
          el('div', 'dojo-tricks-stamp-title', b.name),
          el('div', 'dojo-tricks-stamp-kind', b.term),
          el('p', 'dojo-tricks-stamp-tip', e.detail ?? b.tip),
          el('div', 'dojo-tricks-stamp-cost', `${e.lost > 0 ? `${fmt(e.lost)} points lost · ` : ''}heat −${BAIL_HEAT}`),
        );
        result.replaceChildren(card);
        pops.dataset.state = 'bail';
        fadeAfter(BAIL_MS);
        mood('hmm');
        break;
      }
      case 'cancel': {
        lineOpen = false;
        setCombo(1);
        meters.replaceChildren();
        // Tricks were in it: say why they didn't bank before the card goes.
        const label = total.querySelector('.dojo-tricks-unbanked');
        if (!e.empty && e.back && shown.length && label) {
          label.replaceChildren('Not banked', el('span', 'dojo-tricks-bank', `Deck ${e.back} went out first`));
          fadeAfter(BAIL_MS);
        } else fadeAfter(0);
        break;
      }
      case 'heat':
        renderHeat(e.heat, e.tier);
        break;
      case 'progress': {
        // Not Marsta!: the beatmatch shows as "Syncing…" / "Synced!" beside the coach (sync-status), not as a row here.
        const items = e.items.filter((p) => p.id !== 'marsta');
        if (lineOpen) {
          if (pops.dataset.state === 'line') renderProgress(items);
        } else {
          freeItems = items;
          showFree();
        }
        break;
      }
    }
  }

  /** Empty the popup and forget the open line: a lesson took over (the coach shows its own progress). */
  function clear() {
    lineOpen = false;
    outDeck = null;
    shown = [];
    freeItems = [];
    clearPops();
  }

  /**
   * Nothing to show (a line open with no trick yet, its bars gone): the popup hides rather than sit as an empty box.
   */
  function markBlank() {
    pops.dataset.blank = String([stack, total, result, meters].every((part) => !part.childElementCount));
  }
  return {
    board,
    pops,
    handle(e: TrickEvent) {
      handle(e);
      markBlank();
    },
    clear() {
      clear();
      markBlank();
    },
  };
}

export type Tricks = ReturnType<typeof createTricks>;
