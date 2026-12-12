import { BAILS, COMBOS, type ComboId, GROUP_LABEL, GROUPS, MODS, needLabel, TRICKS, type BailId, type ModId, type Stars, type TrickId } from '../../game/tricks/catalog';
import { BAIL_HEAT, CALL_HEAT, CALL_MULT, HEAT_HOLD_BARS, MAX_HEAT, STAR_HEAT, STAR_MULT, TIERS } from '../../game/tricks/scoring';
import { WINDOW_BARS } from '../../game/tricks/caller';
import { createButton } from '../controls';
import { trickIcon } from '../tricks/icons';
import { groupColor, multText, sparkles, starText } from '../tricks/tricks';
import './trick-list.css';

export type TrickListTab = 'tricks' | 'combos' | 'heat' | 'nasties';

export const TABS: readonly { id: TrickListTab; label: string }[] = [
  { id: 'tricks', label: 'Tricks' },
  { id: 'combos', label: 'Combos' },
  { id: 'heat', label: 'Heat & boosts' },
  { id: 'nasties', label: 'Nasties' },
];

/** What a row in the trick list asks the coach to call. */
export type CallAsk = { id: TrickId } | { combo: ComboId };

export interface TrickListOptions {
  /** A trick or combo row was picked: the coach calls it, and the list closes. Rows are plain text without it. */
  onCall?: (ask: CallAsk) => void;
}

export interface TrickList {
  el: HTMLElement;
  /** Opens on a tab (the one last shown if none). */
  open(tab?: TrickListTab): void;
  close(): void;
  isOpen(): boolean;
  tab(): TrickListTab;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) => {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const pct = (x: number) => `+${Math.round(x * 100)}%`;

export { needLabel };

/** Tricks with one key moment get Peng!; every trick can get Mint!. */
const modsFor = (id: TrickId): ModId[] => (TRICKS[id].timed ? ['peng', 'mint'] : ['mint']);

function icons(markup: string[]): HTMLElement {
  const box = el('div', 'dojo-trick-list-icons');
  box.innerHTML = markup.join('');
  return box;
}

/** One printed row: icons, name with its DJ term, how to land it, and the points at the end. */
function row(iconMarkup: string[], name: string, term: string, how: string, points: string, stripe: string): HTMLLIElement {
  const item = el('li', 'dojo-trick-list-row');
  item.style.setProperty('--stripe', stripe);
  const body = el('div', 'dojo-trick-list-body');
  const head = el('div', 'dojo-trick-list-head');
  head.append(el('span', 'dojo-trick-list-name', name), el('span', 'dojo-trick-list-term', term));
  body.append(head, el('p', 'dojo-trick-list-how', how));
  item.append(icons(iconMarkup), body, el('span', 'dojo-trick-list-pts', points));
  return item;
}

function tricksPanel(): HTMLElement {
  const panel = el('div', 'dojo-trick-list-panel');
  panel.append(el('p', 'dojo-trick-list-intro',
    `Land these while one track hands over to the next. Each earns up to three stars: ★ pays the points, ★★ ${multText(STAR_MULT[2])}, ★★★ ${multText(STAR_MULT[3])}. Points are before combo and heat.`));
  const entries = Object.entries(TRICKS) as [TrickId, (typeof TRICKS)[TrickId]][];
  for (const group of GROUPS) {
    const tricks = entries.filter(([, t]) => t.group === group);
    if (!tricks.length) continue;
    const section = el('section', 'dojo-trick-list-group');
    section.dataset.group = group;
    section.style.setProperty('--stripe', groupColor(group));
    section.append(el('h3', 'dojo-trick-list-group-h', GROUP_LABEL[group]));
    const list = el('ul', 'dojo-trick-list-rows');
    for (const [id, t] of tricks) {
      // Swop! has a sticker per band; show all three.
      const markup = id === 'swop' ? (['low', 'mid', 'high'] as const).map((b) => trickIcon(id, b)[0]) : trickIcon(id);
      const item = row(markup, t.name, t.term, t.how, fmt(t.points), groupColor(group));
      item.dataset.trick = id;
      const body = item.querySelector('.dojo-trick-list-body')!;
      if (t.stars) {
        const ladder = el('ol', 'dojo-trick-list-stars');
        t.stars.forEach((text, i) => {
          const step = el('li', 'dojo-trick-list-star');
          step.append(el('span', 'dojo-trick-list-star-mark', starText((i + 1) as Stars)), el('span', 'dojo-trick-list-star-text', text));
          ladder.append(step);
        });
        body.append(ladder);
      }
      const mods = el('div', 'dojo-trick-list-tags');
      if (t.banded) mods.append(el('span', 'dojo-trick-list-tag is-band', 'Per band'));
      for (const m of modsFor(id)) mods.append(el('span', 'dojo-trick-list-tag', MODS[m].name));
      body.append(mods);
      if (group === 'special') item.append(sparkles());
      item.dataset.call = id;
      list.append(item);
    }
    section.append(list);
    panel.append(section);
  }
  return panel;
}

function combosPanel(): HTMLElement {
  const panel = el('div', 'dojo-trick-list-panel');
  panel.append(el('p', 'dojo-trick-list-intro', 'Land all the parts in one line, any stars, and the named combo pays on top.'));
  const list = el('ul', 'dojo-trick-list-rows');
  list.dataset.group = 'special';
  for (const c of COMBOS) {
    const how = `In one line: ${c.needs.map(needLabel).join(' + ')}${c.note ? `. ${c.note}` : ''}`;
    const item = row(trickIcon(c.id), c.name, c.term, how, `+${fmt(c.points)}`, groupColor('special'));
    item.append(sparkles());
    item.dataset.call = `combo:${c.id}`;
    list.append(item);
  }
  panel.append(list);
  return panel;
}

function heatPanel(): HTMLElement {
  const panel = el('div', 'dojo-trick-list-panel');

  const section = (title: string) => {
    const box = el('section', 'dojo-trick-list-section');
    box.append(el('h3', 'dojo-trick-list-h', title));
    panel.append(box);
    return box;
  };

  const line = section('A line');
  line.append(
    el('p', 'dojo-trick-list-text',
      'A line opens when the new track comes in while the old one plays. It banks (Landed!) once the old track has gone for a bar.'),
  );
  const formula = el('div', 'dojo-trick-list-formula');
  formula.append(
    el('span', 'dojo-trick-list-f', 'Trick points'), el('span', 'dojo-trick-list-x', '×'),
    el('span', 'dojo-trick-list-f is-hot', 'Combo'), el('span', 'dojo-trick-list-x', '×'),
    el('span', 'dojo-trick-list-f is-hot', 'Heat'),
  );
  line.append(
    formula,
    el('p', 'dojo-trick-list-text',
      'Combo is how many different tricks the line holds (three tricks, ×3). The same trick again in one line pays half, then a quarter.'),
  );

  const tiers = section('Heat');
  const tierList = el('ul', 'dojo-trick-list-tiers');
  TIERS.forEach((t, i) => {
    const item = el('li', 'dojo-trick-list-tier');
    item.dataset.tier = t.name.toLowerCase().replace(' ', '-');
    const next = TIERS[i + 1];
    item.append(
      el('span', 'dojo-trick-list-swatch'),
      el('span', 'dojo-trick-list-tier-name', t.name),
      el('span', 'dojo-trick-list-tier-range', `${t.min}–${next ? next.min - 1 : MAX_HEAT}`),
      el('span', 'dojo-trick-list-tier-mult', multText(t.mult)),
    );
    tierList.append(item);
  });
  tiers.append(tierList);
  const rules = el('ul', 'dojo-trick-list-rules');
  for (const text of [
    `A landed line: +10 heat for each different trick, +5 for each boost, +${STAR_HEAT} for each star past the first.`,
    '+10 more when it holds a trick none of your last three lines had.',
    `A nasty: −${BAIL_HEAT} heat, and the open line is lost.`,
    `${HEAT_HOLD_BARS} bars after a line, heat cools a point a bar.`,
    `A trick the coach calls, landed in time: +${CALL_HEAT} heat more.`,
  ]) rules.append(el('li', 'dojo-trick-list-rule', text));
  tiers.append(rules);

  const boosts = section('Boosts');
  const list = el('ul', 'dojo-trick-list-rows is-boosts');
  for (const m of Object.values(MODS)) {
    const item = el('li', 'dojo-trick-list-row is-boost');
    const body = el('div', 'dojo-trick-list-body');
    const head = el('div', 'dojo-trick-list-head');
    head.append(el('span', 'dojo-trick-list-name', m.name), el('span', 'dojo-trick-list-term', m.term));
    body.append(head, el('p', 'dojo-trick-list-how', m.how));
    item.append(body, el('span', 'dojo-trick-list-pts', pct(m.bonus)));
    list.append(item);
  }
  // The coach's call, after the modifiers: its own row, since it's a multiplier on one trick, not a bonus.
  const callRow = el('li', 'dojo-trick-list-row is-boost');
  const callBody = el('div', 'dojo-trick-list-body');
  const callHead = el('div', 'dojo-trick-list-head');
  callHead.append(el('span', 'dojo-trick-list-name', 'Called!'), el('span', 'dojo-trick-list-term', 'The coach\'s call'));
  callBody.append(callHead, el('p', 'dojo-trick-list-how',
    `Now and then in free play the coach calls a trick, and once you land part of a combo it calls the part that finishes it. Land it within ${WINDOW_BARS} bars and its points count ${multText(CALL_MULT)}, on top of combo and heat.`));
  callRow.append(callBody, el('span', 'dojo-trick-list-pts', multText(CALL_MULT)));
  list.append(callRow);
  boosts.append(list, el('p', 'dojo-trick-list-text is-soft', 'Peng! needs a trick with one key moment: a swap, drop, cut, rewind, chop, scratch-in or double drop. A ★★★ Drop! already lands on the section, so Peng! doesn\'t add to it.'));
  return panel;
}

function nastiesPanel(): HTMLElement {
  const panel = el('div', 'dojo-trick-list-panel');
  panel.append(el('p', 'dojo-trick-list-intro', `Any of these mid-line loses the line and ${BAIL_HEAT} heat.`));
  const list = el('ul', 'dojo-trick-list-rows');
  for (const [id, b] of Object.entries(BAILS) as [BailId, (typeof BAILS)[BailId]][]) {
    const item = row(trickIcon(id), b.name, b.term, b.cause, `−${BAIL_HEAT}`, 'color-bad');
    item.classList.add('is-nasty');
    item.querySelector('.dojo-trick-list-body')!.append(el('p', 'dojo-trick-list-fix', b.tip));
    list.append(item);
  }
  panel.append(list);
  return panel;
}

let listCount = 0;

/**
 * The trick list: a modal printed card with every trick, named combo, how heat and boosts work,
 * and the nasties, each with Dylan's sticker. Opened from the score board (score → Tricks, heat →
 * Heat & boosts). Esc, Close or a click on the backdrop closes it.
 */
export function createTrickList({ onCall }: TrickListOptions = {}): TrickList {
  const n = listCount++;
  const root = el('div', 'dojo-trick-list');
  root.hidden = true;

  const card = el('section', 'panel dojo-trick-list-card');
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-labelledby', `dojo-trick-list-title-${n}`);

  const bar = el('header', 'panel-bar dojo-trick-list-bar');
  const title = el('h2', 'dojo-trick-list-title', 'Trick list');
  title.id = `dojo-trick-list-title-${n}`;
  const closeButton = createButton({ label: 'Close', tool: 'crossfader', onPress: () => close() });
  closeButton.el.classList.add('dojo-trick-list-close');
  bar.append(title, closeButton.el);

  const tabBar = el('div', 'dojo-trick-list-tabs');
  tabBar.setAttribute('role', 'tablist');
  tabBar.setAttribute('aria-label', 'Trick list');
  const build: Record<TrickListTab, () => HTMLElement> = {
    tricks: tricksPanel, combos: combosPanel, heat: heatPanel, nasties: nastiesPanel,
  };
  const tabs = new Map<TrickListTab, { button: HTMLButtonElement; panel: HTMLElement }>();
  const body = el('div', 'dojo-trick-list-scroll');
  for (const t of TABS) {
    const button = el('button', 'dojo-trick-list-tab', t.label);
    button.type = 'button';
    button.id = `dojo-trick-list-tab-${n}-${t.id}`;
    button.dataset.tab = t.id;
    button.setAttribute('role', 'tab');
    const panel = build[t.id]();
    panel.id = `dojo-trick-list-panel-${n}-${t.id}`;
    panel.dataset.tab = t.id;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', button.id);
    button.setAttribute('aria-controls', panel.id);
    button.addEventListener('click', () => show(t.id));
    tabBar.append(button);
    body.append(panel);
    tabs.set(t.id, { button, panel });
  }

  // A trick or combo row is a button that has the coach call it.
  if (onCall) {
    for (const item of body.querySelectorAll<HTMLElement>('[data-call]')) {
      const name = item.querySelector('.dojo-trick-list-name')?.textContent ?? '';
      item.classList.add('is-callable');
      item.tabIndex = 0;
      item.setAttribute('role', 'button');
      item.setAttribute('aria-label', `Coach, call ${name}`);
    }
    const pickRow = (target: EventTarget | null) => {
      const item = target instanceof Element ? target.closest<HTMLElement>('[data-call]') : null;
      if (!item) return false;
      const key = item.dataset.call!;
      close();
      onCall(key.startsWith('combo:') ? { combo: key.slice(6) as ComboId } : { id: key as TrickId });
      return true;
    };
    body.addEventListener('click', (e) => pickRow(e.target));
    body.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target instanceof HTMLElement && e.target.matches('[data-call]')) {
        e.preventDefault();
        pickRow(e.target);
      }
    });
    const hint = 'Pick one and the coach calls it.';
    for (const tab of ['tricks', 'combos'] as const) {
      const intro = tabs.get(tab)!.panel.querySelector('.dojo-trick-list-intro');
      if (intro) intro.textContent = `${intro.textContent} ${hint}`;
    }
  }

  card.append(bar, tabBar, body);
  root.append(card);

  let current: TrickListTab = 'tricks';
  function show(id: TrickListTab) {
    current = id;
    for (const [tid, { button, panel }] of tabs) {
      const on = tid === id;
      button.setAttribute('aria-selected', String(on));
      button.tabIndex = on ? 0 : -1;
      panel.hidden = !on;
    }
    body.scrollTop = 0;
  }
  show(current);

  // Arrow keys move between tabs (the ARIA tabs pattern).
  tabBar.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const i = TABS.findIndex((t) => t.id === current);
    const next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length].id;
    show(next);
    tabs.get(next)!.button.focus();
  });

  let opened = false;
  let returnTo: HTMLElement | null = null;

  root.addEventListener('keydown', (e) => {
    // Keys stay in the card: the app's shortcuts don't fire while it is open.
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  });
  root.addEventListener('pointerdown', (e) => {
    if (e.target === root) close();
  });

  function open(tab?: TrickListTab) {
    if (tab) show(tab);
    if (opened) return;
    opened = true;
    returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    root.hidden = false;
    tabs.get(current)!.button.focus();
  }

  function close() {
    if (!opened) return;
    opened = false;
    root.hidden = true;
    const target = returnTo;
    returnTo = null;
    if (target?.isConnected) target.focus();
  }

  return { el: root, open, close, isOpen: () => opened, tab: () => current };
}
