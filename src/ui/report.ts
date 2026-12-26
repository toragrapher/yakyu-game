// スカウト報告の能力（ランクの幅）の表示。ドラフト・助っ人・トレードで使う
import type { ScoutReport } from '../core/draft';
import { rankOf } from '../core/ratings';

const ABIL_LABEL: Record<string, string> = { contact: '巧', power: '長', speed: '走', defense: '守', velocity: '速', control: '制', breaking: '変', stamina: '体' };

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
