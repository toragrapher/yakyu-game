// 並べ替えの欄。場面ごとに選べる順番が違い、選んだ順番は端末に覚える
import type { AbilityKey } from '../config/camp';
import { ABILITY_NAME } from '../core/abilities';
import type { Cmp } from '../core/playerSort';
import { app } from './app';

export type SortItem<T> = readonly [key: string, label: string, cmp: Cmp<T>];
const KEY = 'yakyu-sort';
const load = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { return {}; } };
const picked = load();

export const BAT_ABILITIES: AbilityKey[] = ['contact', 'power', 'speed', 'defense'];
export const PITCH_ABILITIES: AbilityKey[] = ['velocity', 'control', 'breaking', 'stamina'];
/** 能力ごとの順番（kind で、投手だけ・野手だけに絞る） */
export const abilityItems = <T>(make: (k: AbilityKey) => Cmp<T>, kind: 'all' | 'P' | 'F' = 'all'): SortItem<T>[] =>
  [...(kind === 'P' ? [] : BAT_ABILITIES), ...(kind === 'F' ? [] : PITCH_ABILITIES)].map((k) => [k, `${ABILITY_NAME[k]}の高い順`, make(k)]);

/** 並べ替えの欄（html）と、選んだ順番で並べる関数。最初の順番が初めの形 */
export function sorter<T>(screen: string, items: SortItem<T>[]): { html: string; sort: (list: T[]) => T[] } {
  const now = items.find(([k]) => k === picked[screen]) ?? items[0];
  return {
    html: `<label class="sort-bar small"><span>並べ替え</span><select data-sortbar="${screen}">${items.map(([k, l]) => `<option value="${k}" ${k === now[0] ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`,
    sort: (list) => list.slice().sort(now[2]),
  };
}

/** 起動のとき1回だけ呼ぶ */
export function installSortBar(): void {
  document.addEventListener('change', (e) => {
    const s = e.target as HTMLSelectElement;
    const screen = s.dataset?.sortbar;
    if (!screen) return;
    picked[screen] = s.value;
    try { localStorage.setItem(KEY, JSON.stringify(picked)); } catch { /* 覚えられなくても遊べる */ }
    app.refresh();
  });
}
