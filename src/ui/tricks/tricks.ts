import { BAILS, MODS } from '../../game/tricks/catalog';
import type { TrickEvent } from '../../game/tricks/engine';
import { comboOf, entryLabel, MAX_HEAT, sumOf, tierFor, type LineEntry, type Tier } from '../../game/tricks/scoring';
import { trickIcon } from './icons';
import './tricks.css';

export type CoachMood = 'neutral' | 'cheer' | 'hmm' | 'celebrate';

export interface TricksOptions {
  /** The coach reacts: cheer on a landed line, celebrate on reaching On fire, hmm on a bail. */
  onMood?: (mood: CoachMood) => void;
  /** Timers, for tests. */
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (handle: unknown) => void;
}

/** How long a landed line's popups stay before fading, and how long a bail card stays. */
export const LAND_MS = 2200;
export const BAIL_MS = 4000;
export const MOOD_MS = 2500;
/** Popups shown at once; older ones in the line drop off the top. */
export const MAX_POPS = 4;

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const tierKey = (t: Tier) => t.name.toLowerCase().replace(' ', '-');
const mult = (t: Tier) => `×${t.mult}`;

/**
 * The trick scoring HUD. `board` (score and heat meter) goes in the header's left column;
 * `pops` (trick popups, the line total, the bail card) floats over the top of the stage and
 * never takes a pointer. Feed it the engine's events with `handle`.
 */
export function createTricks(options: TricksOptions = {}) {
  const later = options.setTimeout ?? ((fn, ms) => window.setTimeout(fn, ms));
  const cancel = options.clearTimeout ?? ((h) => window.clearTimeout(h as number));

  const board = document.createElement('div');
  board.className = 'dojo-tricks-board';
  const scoreBox = document.createElement('div');
  scoreBox.className = 'dojo-tricks-score';
  const scoreLabel = document.createElement('span');
  scoreLabel.className = 'dojo-tricks-label';
  scoreLabel.textContent = 'Score';
  const scoreValue = document.createElement('output');
  scoreValue.className = 'dojo-tricks-points';
  scoreValue.textContent = '0';
  scoreBox.append(scoreLabel, scoreValue);

  const heat = document.createElement('div');
  heat.className = 'dojo-tricks-heat';
  heat.setAttribute('role', 'meter');
  heat.setAttribute('aria-label', 'Heat');
  heat.setAttribute('aria-valuemin', '0');
  heat.setAttribute('aria-valuemax', String(MAX_HEAT));
  const track = document.createElement('div');
  track.className = 'dojo-tricks-track';
  const bar = document.createElement('div');
  bar.className = 'dojo-tricks-fill';
  track.append(bar);
  const tierLabel = document.createElement('span');
  tierLabel.className = 'dojo-tricks-tier';
  heat.append(track, tierLabel);
  board.append(scoreBox, heat);

  const pops = document.createElement('div');
  pops.className = 'dojo-tricks-pops';
  pops.setAttribute('aria-live', 'polite');
  const stack = document.createElement('div');
  stack.className = 'dojo-tricks-stack';
  const total = document.createElement('div');
  total.className = 'dojo-tricks-total';
  total.hidden = true;
  pops.append(stack, total);

  let fadeTimer: unknown = null;
  let moodTimer: unknown = null;
  let lastTier: Tier = tierFor(0);

  function renderHeat(value: number, tier: Tier) {
    board.dataset.tier = tierKey(tier);
    bar.style.setProperty('--heat', String(Math.max(0, Math.min(1, value / MAX_HEAT))));
    heat.setAttribute('aria-valuenow', String(Math.round(value)));
    heat.setAttribute('aria-valuetext', `${tier.name}, points ${mult(tier)}`);
    tierLabel.textContent = `${tier.name} ${mult(tier)}`;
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

  function clearPops() {
    if (fadeTimer !== null) cancel(fadeTimer);
    fadeTimer = null;
    stack.replaceChildren();
    total.hidden = true;
    total.textContent = '';
    pops.dataset.state = 'idle';
  }
  clearPops();

  const fadeAfter = (ms: number) => {
    if (fadeTimer !== null) cancel(fadeTimer);
    pops.dataset.fading = 'false';
    fadeTimer = later(() => {
      fadeTimer = null;
      pops.dataset.fading = 'true';
      fadeTimer = later(clearPops, 300);
    }, ms);
  };

  function pop(e: LineEntry) {
    const el = document.createElement('div');
    el.className = 'dojo-trick-pop';
    el.dataset.kind = e.kind;
    const mods = e.mods.map((m) => MODS[m].name).join(' ');
    el.innerHTML = trickIcon(e.id);
    const name = document.createElement('span');
    name.className = 'dojo-trick-name';
    name.textContent = entryLabel(e);
    const pts = document.createElement('span');
    pts.className = 'dojo-trick-pts';
    pts.textContent = `+${fmt(e.points)}`;
    el.append(name, pts);
    if (mods) {
      const m = document.createElement('span');
      m.className = 'dojo-trick-mods';
      m.textContent = mods;
      el.append(m);
    }
    // Stickers may tilt a few degrees; alternate so a stack reads as hand-placed.
    el.style.setProperty('--tilt', `${stack.children.length % 2 ? 2 : -2}deg`);
    stack.append(el);
    while (stack.children.length > MAX_POPS) stack.firstElementChild?.remove();
  }

  function showLine(line: readonly LineEntry[], heatValue: number) {
    const tier = tierFor(heatValue);
    total.hidden = false;
    total.dataset.state = 'open';
    total.textContent = `${fmt(sumOf(line))} × ${comboOf(line)} combo × ${tier.mult}`;
  }

  function handle(e: TrickEvent) {
    switch (e.type) {
      case 'open':
        clearPops();
        pops.dataset.state = 'line';
        break;
      case 'trick':
        if (fadeTimer !== null) {
          cancel(fadeTimer);
          fadeTimer = null;
        }
        pops.dataset.state = 'line';
        pops.dataset.fading = 'false';
        e.entries.forEach(pop);
        showLine(e.line, Number(heat.getAttribute('aria-valuenow')));
        break;
      case 'land': {
        scoreValue.textContent = fmt(e.score);
        const before = lastTier;
        renderHeat(e.heat, e.tier);
        pops.dataset.state = 'land';
        total.hidden = false;
        total.dataset.state = 'land';
        total.textContent = `Landed +${fmt(e.total)}`;
        fadeAfter(LAND_MS);
        mood(e.tier.name === 'On fire' && before.name !== 'On fire' ? 'celebrate' : 'cheer');
        break;
      }
      case 'bail': {
        renderHeat(e.heat, e.tier);
        const b = BAILS[e.id];
        stack.replaceChildren();
        const card = document.createElement('div');
        card.className = 'dojo-trick-bail';
        card.innerHTML = trickIcon(e.id);
        const text = document.createElement('div');
        const name = document.createElement('strong');
        name.textContent = `${b.name} ${b.term}`;
        const tip = document.createElement('p');
        tip.textContent = b.tip;
        text.append(name, tip);
        card.append(text);
        stack.append(card);
        pops.dataset.state = 'bail';
        total.hidden = e.lost <= 0;
        total.dataset.state = 'bail';
        total.textContent = e.lost > 0 ? `Line lost −${fmt(e.lost)}` : '';
        fadeAfter(BAIL_MS);
        mood('hmm');
        break;
      }
      case 'cancel':
        fadeAfter(0);
        break;
      case 'heat':
        renderHeat(e.heat, e.tier);
        break;
    }
  }

  return { board, pops, handle };
}

export type Tricks = ReturnType<typeof createTricks>;
