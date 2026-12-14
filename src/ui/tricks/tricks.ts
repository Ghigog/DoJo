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
  onOpenList?: (part: 'tricks' | 'heat') => void;
  /** Timers, for tests. */
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (handle: unknown) => void;
}

/** How long a landed line's stamp stays before everything fades, and how long a bail card stays. */
export const LAND_MS = 2200;
/** A landed card with the coach's next-star tip stays a little longer, to read the line. */
export const LAND_TIP_MS = 3200;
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
  const heatHead = el('div', 'dojo-tricks-heat-head');
  const heatValue = el('span', 'dojo-tricks-heat-value');
  heatHead.append(el('span', 'dojo-tricks-label', 'Heat'), heatValue);
  const track = el('div', 'dojo-tricks-track');
  const bar = el('div', 'dojo-tricks-fill');
  track.append(bar);
  heat.append(heatHead, track);

  const sticker = el('div', 'dojo-tricks-sticker');
  sticker.setAttribute('aria-hidden', 'true');
  const flame = '<svg class="dojo-tricks-flame" viewBox="0 0 26 22" aria-hidden="true"><path d="M13 1c2 5 8 7 8 13a8 8 0 0 1-16 0c0-4 3-5 3-9 2 2 3 3 3 5 1-3 2-6 2-9z" style="fill:var(--color-star)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
  const stickerMult = el('span', 'dojo-tricks-sticker-mult');
  const stickerTier = el('span', 'dojo-tricks-sticker-tier');
  sticker.innerHTML = flame;
  sticker.append(stickerMult, stickerTier);
  const heatBox = el('button', 'dojo-tricks-heat-box dojo-tricks-open');
  heatBox.type = 'button';
  heatBox.setAttribute('aria-description', 'Show heat and boosts');
  heatBox.addEventListener('click', () => options.onOpenList?.('heat'));
  heatBox.append(heat, sticker);
  board.append(scoreBox, heatBox);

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

  function renderHeat(value: number, tier: Tier) {
    heatNow = value;
    board.dataset.tier = tierKey(tier);
    bar.style.setProperty('--heat', String(Math.max(0, Math.min(1, value / MAX_HEAT))));
    heat.setAttribute('aria-valuenow', String(Math.round(value)));
    heat.setAttribute('aria-valuetext', `${tier.name}, points ${multText(tier.mult)}`);
    heatValue.textContent = `${Math.round(value)} / ${MAX_HEAT}`;
    heatBox.setAttribute('aria-label', `Heat ${Math.round(value)} of ${MAX_HEAT}, ${tier.name}, points ${multText(tier.mult)}. Show heat and boosts`);
    stickerMult.textContent = multText(tier.mult);
    stickerTier.textContent = tier.name;
    lastTier = tier;
  }
  renderHeat(0, lastTier);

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
   * The ink strip: "sum × combo COMBO × heat HEAT", and NOT BANKED YET while the line is open, with how to bank it
   * (the old deck out: the line banks once it has been quiet a bar).
   */
  function showTotal(line: readonly LineEntry[], open: boolean) {
    const strip = el('div', 'dojo-tricks-strip');
    strip.append(
      el('span', 'dojo-tricks-num', fmt(sumOf(line))),
      el('span', 'dojo-tricks-x', '×'),
      el('span', 'dojo-tricks-num is-hot', multText(comboOf(line))),
      el('span', 'dojo-tricks-unit', 'Combo'),
      el('span', 'dojo-tricks-x', '×'),
      el('span', 'dojo-tricks-num is-hot', multText(tierFor(heatNow).mult)),
      el('span', 'dojo-tricks-unit', 'Heat'),
    );
    total.replaceChildren(strip);
    if (open) {
      const label = el('span', 'dojo-tricks-unbanked', 'Not banked yet');
      if (outDeck) label.append(el('span', 'dojo-tricks-bank', `Take deck ${outDeck} out`));
      total.append(label);
    }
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

  function handle(e: TrickEvent) {
    switch (e.type) {
      case 'open':
        lineOpen = true;
        clearPops();
        shown = [];
        outDeck = e.out ?? null;
        freeItems = [];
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
        showTotal(e.line, true);
        break;
      case 'land': {
        lineOpen = false;
        meters.replaceChildren();
        scoreValue.textContent = fmt(e.score);
        scoreBox.setAttribute('aria-label', `Set score ${fmt(e.score)}. Show the trick list`);
        const before = lastTier;
        const banked = e.line.length ? e.line : shown;
        showTotal(banked, false);
        renderHeat(e.heat, e.tier);
        pops.dataset.state = 'land';
        // The tricks' stickers with the points, and one short coach line on the next star, then gone.
        const stamp = el('div', 'dojo-tricks-stamp is-landed');
        const icons = el('div', 'dojo-trick-icons');
        icons.setAttribute('aria-hidden', 'true');
        icons.innerHTML = landedIcons(banked).join('');
        if (banked.length) setStripe(pops, groupOf(banked.at(-1)!.kind, banked.at(-1)!.id));
        const tip = landedTip(banked);
        stamp.append(
          icons,
          el('div', 'dojo-tricks-stamp-title', 'Landed'),
          el('div', 'dojo-tricks-stamp-pts', `+${fmt(e.total)}`),
          el('div', 'dojo-tricks-stamp-note', `Heat +${e.heatGain}${e.tier.name !== before.name ? ` · ${e.tier.name}` : ''}`),
        );
        if (!icons.childElementCount) icons.remove();
        if (tip) stamp.append(el('p', 'dojo-trick-next', tip));
        result.replaceChildren(stamp);
        fadeAfter(tip ? LAND_TIP_MS : LAND_MS);
        mood(e.tier.name === 'On fire' && before.name !== 'On fire' ? 'celebrate' : 'cheer');
        break;
      }
      case 'bail': {
        lineOpen = false;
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
