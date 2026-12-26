// 初期メンバーを選ぶ画面の並べ替え。画面に出ている単位（能力と将来性はランク、総合と年齢は数字）で比べ、同じなら第2条件で並べる
import { overall, potentialOverall, rankOf } from './ratings';
import type { Player } from './types';

export type SortKey = 'value' | 'now' | 'pot' | 'age' | 'contact' | 'power' | 'speed' | 'defense' | 'velocity' | 'control' | 'breaking' | 'stamina';
const BAT_KEYS: readonly SortKey[] = ['contact', 'power', 'speed', 'defense'];
const PITCH_KEYS: readonly SortKey[] = ['velocity', 'control', 'breaking', 'stamina'];
const RANKS = 'GFEDCBAS';

export interface SortRule { key: SortKey; desc: boolean; }

/** 並び順の値。対象外（野手の能力で並べたときの投手など）は null */
function valueOf(p: Player, key: SortKey): number | null {
  switch (key) {
    case 'value': return Math.max(overall(p), potentialOverall(p) - 8);
    case 'now': return overall(p);
    case 'pot': return potentialOverall(p);
    case 'age': return p.age;
    default:
      if (BAT_KEYS.includes(key)) return p.mainPos === 'P' ? null : p.bat[key as keyof Player['bat']];
      return p.pitch ? p.pitch[key as keyof NonNullable<Player['pitch']>] : null;
  }
}

/** 画面に出ている単位に直す */
const shown = (v: number, key: SortKey) => (key === 'now' || key === 'age' ? Math.round(v) : key === 'value' ? v : RANKS.indexOf(rankOf(v)));

function compare(a: Player, b: Player, r: SortRule, exact: boolean): number {
  const va = valueOf(a, r.key);
  const vb = valueOf(b, r.key);
  // 対象外の選手は、向きに関係なく下へ
  if (va == null || vb == null) return va == null && vb == null ? 0 : va == null ? 1 : -1;
  const d = exact ? va - vb : shown(va, r.key) - shown(vb, r.key);
  return r.desc ? -d : d;
}

/** 第1条件 → 第2条件 → 第1条件の細かい差 → おすすめ順 */
export function sortCandidates(list: Player[], first: SortRule, second: SortRule | null): Player[] {
  return list.slice().sort((a, b) =>
    compare(a, b, first, false)
    || (second ? compare(a, b, second, false) : 0)
    || compare(a, b, first, true)
    || (second ? compare(a, b, second, true) : 0)
    || compare(a, b, { key: 'value', desc: true }, true));
}

/** 並び順に選べるもの：投手だけ・野手だけに絞っているときは、もう片方の能力を外す */
export function sortKeysFor(filter: string): SortKey[] {
  const base: SortKey[] = ['value', 'now', 'pot', 'age'];
  const bat = filter !== 'P';
  const pitch = !['C', 'IF', 'OF'].includes(filter);
  return [...base, ...(bat ? BAT_KEYS : []), ...(pitch ? PITCH_KEYS : [])];
}

/** 第2条件に選べるもの。「おすすめ」は同じ点の選手がほとんどいないので、第2条件を使えない（空） */
export function secondKeysFor(filter: string, first: SortKey): SortKey[] {
  if (first === 'value') return [];
  const other = BAT_KEYS.includes(first) ? PITCH_KEYS : PITCH_KEYS.includes(first) ? BAT_KEYS : [];
  return sortKeysFor(filter).filter((k) => k !== first && k !== 'value' && !other.includes(k));
}

// ---------- 能力が幅でしかわからない選手（ドラフト候補・助っ人・他球団・自由契約） ----------

type Range = readonly [number, number];
interface Seen { now: Range; pot: Range; }
const seenRank = ([lo, hi]: Range) => RANKS.indexOf(rankOf(lo)) + RANKS.indexOf(rankOf(hi));

/** 画面のランクの幅で、高い順に比べる（keys の順に見る）。全部同じランクなら、幅の真ん中で決める */
export function compareSeen(a: Seen, b: Seen, keys: readonly (keyof Seen)[] = ['now', 'pot']): number {
  for (const k of keys) { const d = seenRank(b[k]) - seenRank(a[k]); if (d) return d; }
  for (const k of keys) { const d = b[k][0] + b[k][1] - a[k][0] - a[k][1]; if (d) return d; }
  return 0;
}
