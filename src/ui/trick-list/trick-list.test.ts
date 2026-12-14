import { afterEach, describe, expect, it } from 'vitest';
import { BAILS, COMBOS, GROUPS, MODS, TRICKS } from '../../game/tricks/catalog';
import { TIERS } from '../../game/tricks/scoring';
import { createTrickList, needLabel } from './trick-list';

function mount() {
  const list = createTrickList();
  document.body.append(list.el);
  return list;
}
const panel = (l: { el: HTMLElement }, tab: string) => l.el.querySelector<HTMLElement>(`[role=tabpanel][data-tab=${tab}]`)!;
const names = (p: HTMLElement) => [...p.querySelectorAll('.dojo-trick-list-name')].map((n) => n.textContent);

afterEach(() => {
  document.body.innerHTML = '';
});

describe('createTrickList', () => {
  it('is closed until opened, then a modal dialog on the asked tab', () => {
    const list = mount();
    expect(list.el.hidden).toBe(true);
    list.open('heat');
    expect(list.isOpen()).toBe(true);
    expect(list.el.querySelector('[role=dialog]')!.getAttribute('aria-modal')).toBe('true');
    expect(panel(list, 'heat').hidden).toBe(false);
    expect(panel(list, 'tricks').hidden).toBe(true);
    expect(document.activeElement?.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement?.textContent).toBe('Heat & boosts');
  });

  it('lists every trick, combo, boost and nasty with Dylan\'s stickers', () => {
    const list = mount();
    // Grouped: Fade, EQ, Deck, then the specials (Basics has no tricks).
    expect(names(panel(list, 'tricks'))).toEqual(GROUPS.flatMap((g) => Object.values(TRICKS).filter((t) => t.group === g).map((t) => t.name)));
    expect([...panel(list, 'tricks').querySelectorAll<HTMLElement>('.dojo-trick-list-group')].map((s) => s.dataset.group)).toEqual(GROUPS.filter((g) => Object.values(TRICKS).some((t) => t.group === g)));
    expect(names(panel(list, 'combos'))).toEqual(COMBOS.map((c) => c.name));
    // The modifiers, then the coach's call.
    expect(names(panel(list, 'heat'))).toEqual([...Object.values(MODS).map((m) => m.name), 'Called!']);
    expect(names(panel(list, 'nasties'))).toEqual(Object.values(BAILS).map((b) => b.name));
    for (const tab of ['tricks', 'combos', 'nasties']) {
      for (const row of panel(list, tab).querySelectorAll('.dojo-trick-list-row')) {
        expect(row.querySelector('img.dojo-trick-icon[src]')).not.toBeNull();
        expect(row.querySelector('.dojo-trick-list-how')!.textContent!.length).toBeGreaterThan(10);
      }
    }
    // Swop! wears a sticker for each band.
    const swop = panel(list, 'tricks').querySelector('[data-trick=swop]')!;
    // Every rated trick lists its three stars; the gold Dabbul Drop! has none.
    expect(swop.querySelectorAll('.dojo-trick-list-star')).toHaveLength(3);
    expect(panel(list, 'tricks').querySelector('[data-trick=dabbul] .dojo-trick-list-star')).toBeNull();
    expect([...swop.querySelectorAll('img')].map((i) => i.dataset.icon)).toEqual(['swop-low', 'swop-mid', 'swop-high']);
    expect(panel(list, 'heat').querySelectorAll('.dojo-trick-list-tier').length).toBe(TIERS.length);
  });

  it('spells out what a combo needs', () => {
    expect(needLabel('swop:high')).toBe('Swop! Highs');
    expect(needLabel('swop:*')).toBe('Swop! (any band)');
    expect(needLabel('combo:trippul')).toBe('Trippul Swop!');
    const list = mount();
    const weeva = [...panel(list, 'combos').querySelectorAll('.dojo-trick-list-how')].map((p) => p.textContent);
    expect(weeva).toContain('In one line: Wosha! Highs + Wosha! Mids + Wosha! Lows');
  });

  it('switches tabs by click and arrow keys, and closes on Esc back to the opener', () => {
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    const list = mount();
    list.open('tricks');
    const tab = (id: string) => list.el.querySelector<HTMLButtonElement>(`[role=tab][data-tab=${id}]`)!;
    tab('nasties').click();
    expect(list.tab()).toBe('nasties');
    tab('nasties').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(list.tab()).toBe('tricks');
    expect(document.activeElement).toBe(tab('tricks'));
    list.el.querySelector('[role=dialog]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(list.isOpen()).toBe(false);
    expect(document.activeElement).toBe(opener);
  });

  it('keeps its keys from the app\'s shortcuts', () => {
    const list = mount();
    list.open();
    let heard = false;
    const spy = () => (heard = true);
    document.addEventListener('keydown', spy);
    list.el.querySelector('[role=tab]')!.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    document.removeEventListener('keydown', spy);
    expect(heard).toBe(false);
  });

  it('with onCall, a trick or combo row calls it and closes the list', () => {
    const asks: unknown[] = [];
    const list = createTrickList({ onCall: (a) => asks.push(a) });
    document.body.append(list.el);
    list.open('tricks');
    panel(list, 'tricks').querySelector<HTMLElement>('[data-call=kat] .dojo-trick-list-how')!.click();
    expect(asks).toEqual([{ id: 'kat' }]);
    expect(list.isOpen()).toBe(false);
    list.open('combos');
    const row = panel(list, 'combos').querySelector<HTMLElement>('[data-call]')!;
    expect(row.getAttribute('role')).toBe('button');
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(asks[1]).toEqual({ combo: COMBOS[0].id });
    // Nasties aren't calls.
    expect(panel(list, 'nasties').querySelector('[data-call]')).toBeNull();
  });

  it('without onCall, rows are plain text', () => {
    const list = mount();
    expect(list.el.querySelector('[role=button]')).toBeNull();
  });
});
