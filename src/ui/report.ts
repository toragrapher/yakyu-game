// スカウト報告の能力（ランクの幅）の表示。ドラフト・助っ人・トレードで使う
import { visitedThisMonth, type ScoutReport } from '../core/draft';
import type { DraftState, World } from '../core/season/types';
import { rankOf } from '../core/ratings';
import type { AbilityKey } from '../config/camp';
import { ABILITY_NAME } from '../core/abilities';

const ABIL_LABEL: Record<string, string> = { contact: '巧', power: '長', speed: '走', defense: '守', velocity: '速', control: '制', breaking: '変', stamina: '体' };


/** 視察の回数と、見えてきた能力 */
export function visitNote(w: World, d: DraftState, id: number): string {
  const s = d.scout[id];
  if (!s?.visits) return '視察 0回';
  if (s.last && d.phase === 'scouting' && visitedThisMonth(w, id)) return `視察 ${s.visits}回　<b class="sc-new">今月の視察：${s.last.map((k) => ABILITY_NAME[k as AbilityKey]).join('・')}がわかってきました</b>`;
  const got = Object.entries(s.seen ?? {}).filter(([, n]) => n > 0).map(([k, n]) => `${ABIL_LABEL[k]}${n > 1 ? `×${n}` : ''}`);
  return `視察 ${s.visits}回${got.length ? `（見えた能力：${got.join('・')}）` : ''}`;
}

/** ランクの幅（高い方から。例：「A〜C」。同じなら「B」） */
function rankRange([lo, hi]: [number, number]): string {
  const a = rankOf(hi);
  const b = rankOf(lo);
  return a === b ? a : `${a}〜${b}`;
}

/** 色は幅の一番上のランクに合わせる（本当の値を色で漏らさない） */
export const rankRangeBadge = (r: [number, number]) => `<span class="rank rank-${rankOf(r[1])}">${rankRange(r)}</span>`;

export const reportAbilities = (rep: ScoutReport) =>
  [['即', rep.now] as const, ['将', rep.pot] as const, ...rep.abilities.map((a) => [ABIL_LABEL[a.key], a.range] as const)].map(([l, r]) => `<span class="ab1">${l}${rankRangeBadge(r)}</span>`).join('');
