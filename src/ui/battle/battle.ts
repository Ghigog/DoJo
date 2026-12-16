import { createButton } from '../controls';
import { keyCap } from '../key-hints/key-hints';
import { trickIcon } from '../tricks/icons';
import { BAILS } from '../../game/tricks/catalog';
import { clockWords } from '../../game/survival/survival';
import {
  BOO_LIMIT, LIVES, MIX_CAP, PICK_SECONDS, SYNC_RULES, YAYS_PER_WHISTLE, type BattleFormat, type BattlePlayer,
  type BattleView, type PickOption, type SyncRule,
} from '../../game/battle/battle';
import type { DeckId } from '../../game/tricks/signals';
import './battle.css';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) => {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const fmt = (n: number) => Math.round(n).toLocaleString('en-GB');
const STARS = ['', '★', '★★', '★★★'];
/** The other deck. */
const away = (d: DeckId): DeckId => (d === 'A' ? 'B' : 'A');

/** A format's name, key and one-line pitch. */
export const FORMATS: Record<BattleFormat, { name: string; key: string; pitch: string }> = {
  coop: {
    name: 'Co-op', key: 'O',
    pitch: 'Take turns picking a track for each other and mixing into it. Three Nasties and you are out.',
  },
  battle: {
    name: 'Battle', key: 'B',
    pitch: 'Take turns mixing your own track into the other\'s. The crowd judges: yays win, too many boos and you leave the dancefloor.',
  },
};

/** The header's "O Co-op" and "B Battle" switches, beside Survival: pressed while that format is on. */
export function createBattleButton({ format, onToggle }: { format: BattleFormat; onToggle: () => void }) {
  const f = FORMATS[format];
  const button = el('button', `app-auto-mix app-battle app-battle-${format}`);
  button.type = 'button';
  button.setAttribute('aria-label', `${f.name}: two DJs, one desk`);
  button.setAttribute('aria-description', f.pitch);
  button.setAttribute('aria-pressed', 'false');
  button.append(keyCap(f.key, { always: true }), ` ${f.name}`);
  button.addEventListener('mousedown', (e) => e.preventDefault()); // keep Space for Play / pause
  button.addEventListener('click', () => onToggle());
  return {
    el: button,
    setOn(on: boolean) {
      button.setAttribute('aria-pressed', String(on));
    },
  };
}

/**
 * The scoreboard, in the set score's place while a battle runs: each player's deck letter, name, points and lives,
 * the one on turn in ink, VS between them.
 */
export function createBattleScore() {
  const root = el('div', 'dojo-battle-score');
  root.hidden = true;
  const cell = (deck: DeckId) => {
    const box = el('div', 'dojo-battle-player');
    box.dataset.deck = deck;
    const head = el('span', 'dojo-battle-player-head');
    const letter = el('span', 'dojo-battle-letter', deck);
    const name = el('span', 'dojo-battle-name');
    head.append(letter, name);
    const points = el('strong', 'dojo-battle-points');
    const lives = el('span', 'dojo-battle-lives');
    box.append(head, points, lives);
    return { box, name, points, lives };
  };
  const a = cell('A');
  const b = cell('B');
  const vs = el('span', 'dojo-battle-vs', 'VS');
  root.append(a.box, vs, b.box);
  const fill = (c: ReturnType<typeof cell>, p: BattlePlayer, on: boolean, format: BattleFormat) => {
    c.box.toggleAttribute('data-on', on);
    c.name.textContent = p.name;
    c.points.textContent = fmt(p.points);
    if (format === 'battle') {
      // The crowd: yays as a count, boos as dots filling towards the limit.
      const yays = el('span', 'dojo-battle-yays', `${p.yays} ${p.yays === 1 ? 'yay' : 'yays'}`);
      const boos = el('span', 'dojo-battle-boos');
      boos.append(...Array.from({ length: BOO_LIMIT }, (_, i) => {
        const dot = el('i', 'dojo-battle-boo');
        if (i < p.boos) dot.dataset.on = '';
        return dot;
      }));
      c.lives.replaceChildren(yays, boos);
      c.lives.setAttribute('aria-label', `${p.yays} yays, ${p.boos} of ${BOO_LIMIT} boos`);
      return;
    }
    c.lives.replaceChildren(
      ...Array.from({ length: LIVES }, (_, i) => {
        const dot = el('i', 'dojo-battle-life');
        if (i >= p.lives) dot.dataset.lost = '';
        return dot;
      }),
    );
    c.lives.setAttribute('aria-label', `${p.lives} of ${LIVES} lives`);
  };
  return {
    el: root,
    render(v: BattleView) {
      root.hidden = v.phase === 'off' || v.phase === 'setup';
      if (root.hidden) return;
      root.dataset.format = v.format;
      fill(a, v.players.A, v.turn === 'A', v.format);
      fill(b, v.players.B, v.turn === 'B', v.format);
    },
  };
}

export interface TurnWords {
  /** The title of what each deck has loaded. */
  title: (deck: DeckId) => string;
}

/**
 * The coach's bubble during a battle: whose turn it is and what to do, with the old track's time left, the pick's
 * Dare and the mixer's Syncs while they mix, and the last Nasty's notice.
 */
export function createBattleTurn({ title }: TurnWords) {
  const root = el('div', 'dojo-battle-turn');
  root.hidden = true;
  root.setAttribute('role', 'status');
  const head = el('strong', 'dojo-battle-turn-head');
  const line = el('span', 'dojo-battle-turn-line');
  const chips = el('span', 'dojo-battle-turn-chips');
  root.append(head, line, chips);
  const chip = (text: string, kind: string) => {
    const c = el('span', 'dojo-battle-chip', text);
    c.dataset.kind = kind;
    return c;
  };
  return {
    el: root,
    render(v: BattleView) {
      const live = v.phase === 'opening' || v.phase === 'mix';
      root.hidden = !live;
      if (!live || !v.turn) return;
      const p = v.players[v.turn];
      root.dataset.deck = v.turn;
      chips.replaceChildren();
      root.removeAttribute('data-nasty');
      if (v.phase === 'opening') {
        head.textContent = `${p.name} opens`;
        line.textContent = v.format === 'battle' ? `Play ${title(v.turn)} on deck ${v.turn}.` : `Load a track on deck ${v.turn} and play it.`;
        return;
      }
      const mixer = v.mixer as DeckId;
      head.textContent = `${p.name}: mix it in`;
      const nasty = v.nasty && v.nasty.deck === mixer ? v.nasty : null;
      const left = v.format === 'battle'
        ? (n: NonNullable<typeof nasty>) => `The crowd boos: ${n.boos} of ${BOO_LIMIT}.`
        : (n: NonNullable<typeof nasty>) => (n.lives === 1 ? 'Last life!' : `${n.lives} lives left.`);
      line.textContent = nasty
        ? `${BAILS[nasty.id].name} ${left(nasty)} Try again.`
        : `Bring in ${title(mixer)}, take ${title(away(mixer))} out.`;
      root.toggleAttribute('data-nasty', !!nasty);
      if (v.timeLeft !== null) chips.append(chip(`${clockWords(v.timeLeft)} left`, v.timeLeft < 30 ? 'late' : 'time'));
      if (v.format === 'coop' && v.pick && v.pick.dare.mult > 1) chips.append(chip(`${v.pick.dare.name} ×${v.pick.dare.mult}`, 'dare'));
      // The crowd's last reaction to this turn, kept up until the next one.
      if (v.format === 'battle' && v.crowd && v.crowd.deck === mixer) {
        const c = v.crowd;
        chips.append(chip(c.boos ? `Boo! ×${c.boos}` : `Yay! +${c.yays}`, c.boos ? 'boo' : 'yay'));
      }
      if (v.syncRule === 'one') chips.append(chip(p.syncs > 0 ? '1 Sync' : 'No Sync', 'sync'));
    },
  };
}

export interface BattleCardOptions {
  onStart: (names: Record<DeckId, string>, rule: SyncRule) => void;
  onChoose: (id: string) => void;
  onGo: () => void;
  onRematch: () => void;
  onSwap: () => void;
  /** Done, or Cancel on the setup card: back to free play. */
  onDone: () => void;
  /** The remembered names, for the setup card. */
  names?: Record<DeckId, string>;
  /** The title of what a deck has loaded (the Battle handover names the track to mix into). */
  trackTitle?: (deck: DeckId) => string;
}

/**
 * The battle's modal cards, one at a time: setup (names, Sync rule), the pick card (the picker's choice for the
 * other player, with each track's Dare), the handover ("Dad's turn": pass the keyboard, Go) and the win card.
 */
export function createBattleCards({
  onStart, onChoose, onGo, onRematch, onSwap, onDone, names, trackTitle = (d) => `deck ${d}`,
}: BattleCardOptions) {
  const root = el('div', 'dojo-battle-modal');
  root.hidden = true;
  const card = el('section', 'panel dojo-battle-card');
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-labelledby', 'dojo-battle-title');
  const bar = el('header', 'panel-bar dojo-battle-bar');
  const kicker = el('span', 'dojo-battle-kicker');
  const title = el('h2', 'dojo-battle-title');
  title.id = 'dojo-battle-title';
  bar.append(kicker, title);
  const body = el('div', 'dojo-battle-body');
  card.append(bar, body);
  root.append(card);

  let kind: 'setup' | 'pick' | 'handover' | 'over' | null = null;
  let options: PickOption[] = [];
  let chosen = 0;
  let rule: SyncRule = 'one';
  let pickRows: HTMLButtonElement[] = [];
  let giveButton: ReturnType<typeof createButton> | null = null;
  let clock: HTMLElement | null = null;
  let mixer: DeckId | null = null;
  let picker: DeckId | null = null;
  let nameInputs: Record<DeckId, HTMLInputElement> | null = null;
  let lastView: BattleView | null = null;
  /** The format the card on show is for. */
  let format: BattleFormat = 'coop';

  const buttons = (...list: { label: string; key: string; tool: 'cue' | 'volume' | 'tempo'; onPress: () => void }[]) => {
    const row = el('div', 'dojo-battle-buttons');
    for (const b of list) {
      const button = createButton({ label: b.label, tool: b.tool, onPress: b.onPress });
      button.el.append(keyCap(b.key, { always: true }));
      row.append(button.el);
    }
    return row;
  };

  function showSetup() {
    kind = 'setup';
    card.dataset.kind = kind;
    card.dataset.format = format;
    kicker.textContent = 'Two DJs, one desk';
    title.textContent = FORMATS[format].name;
    const intro = el('p', 'dojo-battle-text', format === 'battle'
      ? 'Back to back, like in the clubs: each of you picks your own track and mixes it into the other\'s before it ends. ' +
        `The crowd judges: a yay for each trick and mix, every ${YAYS_PER_WHISTLE} gets a whistle; a Nasty gets boos, ` +
        `and ${BOO_LIMIT} boos sends you off the dancefloor. After ${MIX_CAP} mixes the most yays wins.`
      : 'Take turns: whoever\'s track is on picks the other\'s next one, and they mix into it before it ends. ' +
        `A Nasty costs a life; lose all ${LIVES} and you're out. After ${MIX_CAP} mixes the most points wins.`);
    const form = el('div', 'dojo-battle-names');
    const field = (deck: DeckId) => {
      const label = el('label', 'dojo-battle-field');
      const tag = el('span', 'dojo-battle-letter', deck);
      const input = el('input', 'dojo-battle-input');
      input.type = 'text';
      input.maxLength = 14;
      input.value = names?.[deck] ?? (deck === 'A' ? 'Player 1' : 'Player 2');
      input.setAttribute('aria-label', `Deck ${deck} player's name`);
      input.addEventListener('focus', () => input.select());
      label.append(tag, input);
      form.append(label);
      return input;
    };
    nameInputs = { A: field('A'), B: field('B') };
    const rules = el('fieldset', 'dojo-battle-rules');
    rules.append(el('legend', '', 'Sync'));
    for (const r of SYNC_RULES) {
      const label = el('label', 'dojo-battle-rule');
      const radio = el('input', '');
      radio.type = 'radio';
      radio.name = 'dojo-battle-sync';
      radio.value = r.id;
      radio.checked = r.id === rule;
      radio.addEventListener('change', () => (rule = r.id));
      label.append(radio, ` ${r.label}`);
      rules.append(label);
    }
    body.replaceChildren(intro, form, rules, buttons(
      { label: 'Start', key: 'Enter', tool: 'cue', onPress: () => start() },
      { label: 'Cancel', key: 'Esc', tool: 'volume', onPress: () => onDone() },
    ));
    root.hidden = false;
    nameInputs.A.focus();
  }

  function start() {
    if (!nameInputs) return;
    onStart({ A: nameInputs.A.value.trim() || 'Player 1', B: nameInputs.B.value.trim() || 'Player 2' }, rule);
  }

  function showPick(v: BattleView, list: PickOption[]) {
    kind = 'pick';
    card.dataset.kind = kind;
    picker = v.picker;
    mixer = v.mixer;
    const by = v.players[v.picker as DeckId].name;
    const to = v.players[v.mixer as DeckId].name;
    const own = v.format === 'battle';
    kicker.textContent = !own ? 'Your track is on · pass the keyboard after' : v.first ? 'You open' : 'Your turn';
    title.textContent = own ? `${by}: pick your ${v.first ? 'first' : 'next'} track` : `${by}: pick ${to}'s next track`;
    options = list;
    chosen = Math.max(0, options.findIndex((o) => !o.blocked));
    const text = el('p', 'dojo-battle-text', !own
      ? `${to} has to mix into it before your track ends. A harder pick scores more if ${to} lands it.`
      : v.first
        ? `It goes on deck ${v.mixer}. Play it to open; then the other DJ mixes into it.`
        : `It goes on deck ${v.mixer}. Mix it into the track that's on before it ends. Pick well: the crowd is listening.`);
    const listEl = el('div', 'dojo-battle-picks');
    listEl.setAttribute('role', 'listbox');
    listEl.setAttribute('aria-label', 'Tracks');
    pickRows = options.map((o, i) => {
      const row = el('button', 'dojo-battle-pick');
      row.type = 'button';
      row.setAttribute('role', 'option');
      row.disabled = !!o.blocked;
      const name = el('span', 'dojo-battle-pick-title', o.track.title);
      const bpm = el('span', 'dojo-battle-pick-bpm', o.track.bpm ? `${Math.round(o.track.bpm)} BPM` : '– BPM');
      const key = el('span', 'dojo-battle-pick-key', o.track.key ?? '');
      // Co-op: the Dare and its multiplier. Battle: how hard it is, no multiplier (the crowd judges); none to open.
      const tag = o.blocked
        ? el('span', 'dojo-battle-pick-why', o.blocked === 'played' ? 'played' : o.blocked === 'reach' ? 'out of reach' : 'reading BPM')
        : el('span', 'dojo-battle-chip', own ? (v.first ? '' : o.dare.name) : `${o.dare.name} ×${o.dare.mult}`);
      if (!o.blocked) tag.dataset.kind = `dare-${o.dare.level}`;
      row.append(name, bpm, key, tag);
      row.addEventListener('click', () => {
        if (o.blocked) return;
        choose(i);
      });
      row.addEventListener('dblclick', () => give());
      return row;
    });
    listEl.append(...pickRows);
    if (!options.length) listEl.append(el('p', 'dojo-battle-text', 'No tracks yet. Open a crate to fill it, or wait for the coach to pick.'));
    const foot = el('div', 'dojo-battle-foot');
    clock = el('span', 'dojo-battle-clock');
    giveButton = createButton({ label: own ? 'Load' : 'Give', tool: 'cue', onPress: () => give() });
    giveButton.el.append(keyCap('Enter', { always: true }));
    foot.append(clock, giveButton.el);
    body.replaceChildren(text, listEl, foot);
    choose(chosen);
    tick(v);
    root.hidden = false;
  }

  function choose(i: number) {
    chosen = i;
    pickRows.forEach((r, j) => r.setAttribute('aria-selected', String(j === i)));
    pickRows[i]?.scrollIntoView({ block: 'nearest' });
    const o = options[i];
    if (giveButton) {
      const label = giveButton.el.querySelector('.dojo-button-label') ?? giveButton.el.firstChild;
      const own = lastView?.format === 'battle';
      const words = !o || o.blocked || !mixer || !lastView ? (own ? 'Load' : 'Give')
        : own ? `Load ${o.track.title}` : `Give ${lastView.players[mixer].name} ${o.track.title}`;
      if (label) label.textContent = words;
      giveButton.setDisabled(!o || !!o.blocked);
    }
  }

  function give() {
    const o = options[chosen];
    if (kind === 'pick' && o && !o.blocked) onChoose(o.track.id);
  }

  function move(step: number) {
    for (let i = chosen + step; i >= 0 && i < options.length; i += step) {
      if (!options[i].blocked) {
        choose(i);
        return;
      }
    }
  }

  function tick(v: BattleView) {
    if (clock) clock.textContent = `${clockWords(v.pickLeft)} to pick, then the coach picks`;
    card.style.setProperty('--pick-share', String(v.pickLeft / PICK_SECONDS));
  }

  function showHandover(v: BattleView) {
    kind = 'handover';
    card.dataset.kind = kind;
    const m = v.players[v.mixer as DeckId];
    card.dataset.deck = m.deck;
    kicker.textContent = 'Pass the keyboard';
    title.textContent = `${m.name}'s turn`;
    const by = v.players[v.picker as DeckId].name;
    const text = el('p', 'dojo-battle-text');
    if (v.format === 'battle') {
      text.append(`Pick your next track for deck ${m.deck}, cue it in the headphones, and mix it into `,
        el('strong', '', trackTitle(away(m.deck))), ' before it ends. The whole desk is yours; the crowd is listening.');
    } else {
      text.append(`${by} gave you `, el('strong', '', v.pick?.title ?? 'a track'), ` on deck ${m.deck}. Sync, cue and mix it in, then take the other track out before it ends. The whole desk is yours.`);
    }
    const chips = el('p', 'dojo-battle-chips');
    if (v.pick && v.format === 'coop') {
      const dare = el('span', 'dojo-battle-chip', `${v.pick.dare.name} ×${v.pick.dare.mult}`);
      dare.dataset.kind = `dare-${v.pick.dare.level}`;
      chips.append(dare);
    }
    const sync = el('span', 'dojo-battle-chip', v.syncRule === 'on' ? 'Sync on' : v.syncRule === 'off' ? 'No Sync' : m.syncs > 0 ? '1 Sync left' : 'No Sync left');
    sync.dataset.kind = 'sync';
    chips.append(sync);
    const lives = v.format === 'battle'
      ? el('span', 'dojo-battle-chip', `${m.yays} ${m.yays === 1 ? 'yay' : 'yays'} · ${m.boos} of ${BOO_LIMIT} boos`)
      : el('span', 'dojo-battle-chip', `${m.lives} ${m.lives === 1 ? 'life' : 'lives'}`);
    lives.dataset.kind = 'lives';
    chips.append(lives);
    body.replaceChildren(text, chips, buttons({ label: 'Go', key: 'Enter', tool: 'cue', onPress: () => onGo() }));
    root.hidden = false;
  }

  function showOver(v: BattleView) {
    kind = 'over';
    card.dataset.kind = kind;
    const w = v.winner ? v.players[v.winner] : null;
    card.dataset.deck = v.winner ?? '';
    kicker.textContent = `${FORMATS[v.format].name} over · ${v.mixesDone} ${v.mixesDone === 1 ? 'mix' : 'mixes'}`;
    title.textContent = w ? `${w.name} wins the floor!` : 'A draw!';
    const parts: HTMLElement[] = [];
    if (v.reason === 'boos' && v.nasty) {
      const loser = v.players[v.nasty.deck];
      const why = el('div', 'dojo-battle-why');
      const sticker = el('span', 'dojo-battle-sticker');
      sticker.innerHTML = trickIcon(v.nasty.id).join('');
      const words = el('p', '');
      words.append(el('strong', '', `${loser.name}, leave the dancefloor!`), ` ${BOO_LIMIT} boos: the last was a ${BAILS[v.nasty.id].name}`);
      why.append(sticker, words);
      parts.push(why);
    } else if (v.reason === 'lives' && v.nasty) {
      const loser = v.players[v.nasty.deck];
      const why = el('div', 'dojo-battle-why');
      const sticker = el('span', 'dojo-battle-sticker');
      sticker.innerHTML = trickIcon(v.nasty.id).join('');
      const words = el('p', '');
      words.append(el('strong', '', `${loser.name} got a ${BAILS[v.nasty.id].name}`), ` ${v.nasty.detail ?? BAILS[v.nasty.id].cause}`, ' Out of lives: the floor emptied.');
      why.append(sticker, words);
      parts.push(why);
    } else {
      const most = v.format === 'battle' ? 'the most yays wins' : 'the most points wins';
      parts.push(el('p', 'dojo-battle-text', v.mixesDone >= MIX_CAP ? `${MIX_CAP} mixes done: ${most}.` : `No tracks left to pick: ${most}.`));
    }
    const crowdCols = v.format === 'battle';
    const table = el('table', 'dojo-battle-table');
    const headRow = el('tr', '');
    for (const h of ['', 'Mixes', 'Best trick', ...(crowdCols ? ['Yays', 'Boos'] : ['Lives']), 'Points']) headRow.append(el('th', '', h));
    table.append(headRow);
    const order: DeckId[] = v.winner === 'B' ? ['B', 'A'] : ['A', 'B'];
    for (const d of order) {
      const p = v.players[d];
      const row = el('tr', '');
      if (d === v.winner) row.dataset.won = '';
      row.append(
        el('td', '', p.name), el('td', '', String(p.mixes)),
        el('td', '', p.best ? `${p.best.name} ${STARS[p.best.stars ?? 0]}`.trim() : '–'),
        ...(crowdCols ? [el('td', '', String(p.yays)), el('td', '', String(p.boos))] : [el('td', '', String(p.lives))]),
        el('td', '', fmt(p.points)),
      );
      table.append(row);
    }
    parts.push(table);
    parts.push(buttons(
      { label: 'Rematch', key: 'Enter', tool: 'cue', onPress: () => onRematch() },
      { label: 'Swap decks', key: 'S', tool: 'tempo', onPress: () => onSwap() },
      { label: 'Done', key: 'Esc', tool: 'volume', onPress: () => onDone() },
    ));
    body.replaceChildren(...parts);
    root.hidden = false;
  }

  function hide() {
    kind = null;
    root.hidden = true;
    nameInputs = null;
    giveButton = null;
    clock = null;
  }

  return {
    el: root,
    isOpen: () => !root.hidden,
    showSetup,
    hide,
    /** The pick card's list changed (tracks found, BPMs read): redraw it, keeping the choice. */
    refreshPick(list: PickOption[]) {
      if (kind !== 'pick' || !lastView) return;
      const id = options[chosen]?.track.id;
      const same = list.length === options.length && list.every((o, i) => o.track.id === options[i].track.id && o.blocked === options[i].blocked);
      if (same) return;
      showPick(lastView, list);
      const at = options.findIndex((o) => o.track.id === id && !o.blocked);
      if (at >= 0) choose(at);
    },
    /** Shows the card the battle's phase needs (or none), from its view. */
    render(v: BattleView, list: () => PickOption[]) {
      lastView = v;
      const changed = format !== v.format;
      format = v.format;
      if (v.phase === 'pick') {
        if (kind !== 'pick' || picker !== v.picker || changed) showPick(v, list());
        else tick(v);
      } else if (v.phase === 'handover') {
        if (kind !== 'handover') showHandover(v);
      } else if (v.phase === 'over') {
        if (kind !== 'over') showOver(v);
      } else if (v.phase === 'setup') {
        if (kind !== 'setup' || changed) showSetup();
      } else if (kind) hide();
    },
    /**
     * A key while a card is up: Enter does the main button, Esc the way out, ↑/↓ move the pick. True when the card
     * took it (the app then keeps it from the deck keys).
     */
    key(e: KeyboardEvent): boolean {
      if (!kind) return false;
      const typing = (e.target as Element | null)?.closest?.('input[type=text]');
      if (kind === 'setup') {
        if (e.key === 'Enter') start();
        else if (e.key === 'Escape') onDone();
        else return !typing && e.key !== 'Tab';
        return true;
      }
      if (e.key === 'Tab') return false;
      if (kind === 'pick') {
        if (e.key === 'ArrowDown') move(1);
        else if (e.key === 'ArrowUp') move(-1);
        else if (e.key === 'Enter') give();
      } else if (kind === 'handover') {
        if (e.key === 'Enter' || e.key === ' ') onGo();
      } else if (kind === 'over') {
        if (e.key === 'Enter') onRematch();
        else if (e.key.toLowerCase() === 's') onSwap();
        else if (e.key === 'Escape') onDone();
      }
      return true;
    },
  };
}

/**
 * The crowd: a referee's whistle (Co-op: a ★★★ trick or a combo; Battle: every third yay), an air horn (a mix banked
 * On fire) and boos (a Nasty in a Battle), synthesised in
 * Web Audio on the main output. Battle sounds, so they play whether or not the UI sounds are on.
 */
export function createCrowd(getCtx: () => AudioContext | null) {
  function whistle(ctx: AudioContext, at: number) {
    const osc = ctx.createOscillator();
    const trill = ctx.createOscillator();
    const depth = ctx.createGain();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(2600, at);
    trill.frequency.setValueAtTime(28, at);
    depth.gain.setValueAtTime(140, at);
    trill.connect(depth).connect(osc.frequency);
    // Two blasts: short, then long.
    gain.gain.setValueAtTime(0.0001, at);
    for (const [start, len] of [[0, 0.16], [0.24, 0.5]] as const) {
      gain.gain.setValueAtTime(0.0001, at + start);
      gain.gain.linearRampToValueAtTime(0.12, at + start + 0.02);
      gain.gain.setValueAtTime(0.12, at + start + len - 0.04);
      gain.gain.linearRampToValueAtTime(0.0001, at + start + len);
    }
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    trill.start(at);
    osc.stop(at + 0.8);
    trill.stop(at + 0.8);
  }
  function horn(ctx: AudioContext, at: number) {
    const out = ctx.createGain();
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.setValueAtTime(2400, at);
    out.gain.setValueAtTime(0.0001, at);
    // Three blasts, the last one long, like a dancehall air horn.
    for (const [start, len] of [[0, 0.18], [0.24, 0.18], [0.48, 0.7]] as const) {
      out.gain.setValueAtTime(0.0001, at + start);
      out.gain.linearRampToValueAtTime(0.09, at + start + 0.015);
      out.gain.setValueAtTime(0.09, at + start + len - 0.05);
      out.gain.linearRampToValueAtTime(0.0001, at + start + len);
    }
    tone.connect(out).connect(ctx.destination);
    for (const hz of [415, 523, 622]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(hz * 0.94, at);
      osc.frequency.linearRampToValueAtTime(hz, at + 0.06);
      osc.connect(tone);
      osc.start(at);
      osc.stop(at + 1.25);
    }
  }
  /** A crowd booing: a handful of low voices on an "oo", each a little off the others, sliding down. */
  function boo(ctx: AudioContext, at: number) {
    const vowel = ctx.createBiquadFilter();
    vowel.type = 'bandpass';
    vowel.frequency.setValueAtTime(380, at);
    vowel.Q.setValueAtTime(1.6, at);
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, at);
    out.gain.linearRampToValueAtTime(0.16, at + 0.18);
    out.gain.setValueAtTime(0.16, at + 0.9);
    out.gain.linearRampToValueAtTime(0.0001, at + 1.4);
    vowel.connect(out).connect(ctx.destination);
    for (const [hz, delay] of [[118, 0], [131, 0.05], [104, 0.09], [146, 0.12], [124, 0.16]] as const) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(hz, at + delay);
      osc.frequency.linearRampToValueAtTime(hz * 0.82, at + 1.4);
      osc.connect(vowel);
      osc.start(at + delay);
      osc.stop(at + 1.45);
    }
  }
  return {
    play(kind: 'whistle' | 'horn' | 'boo') {
      const ctx = getCtx();
      if (!ctx) return;
      if (ctx.state === 'suspended') void ctx.resume();
      const at = ctx.currentTime + 0.02;
      if (kind === 'whistle') whistle(ctx, at);
      else if (kind === 'boo') boo(ctx, at);
      else horn(ctx, at);
    },
  };
}
