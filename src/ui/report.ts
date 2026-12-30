// スカウト報告の能力（ランクの幅）の表示。ドラフト・助っ人・トレードで使う
import { scoutReport, seenCount, visitedThisMonth, widthFactor, type ScoutReport } from '../core/draft';
import type { Player } from '../core/types';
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
  return `視察 ${s.visits}回`;
}

/** ランクの幅（高い方から。例：「A〜C」。同じなら「B」） */
function rankRange([lo, hi]: [number, number]): string {
  const a = rankOf(hi);
  const b = rankOf(lo);
  return a === b ? a : `${a}〜${b}`;
}

/** 色は幅の一番上のランクに合わせる（本当の値を色で漏らさない） */
export const rankRangeBadge = (r: [number, number]) => `<span class="rank rank-${rankOf(r[1])}">${rankRange(r)}</span>`;

export const reportAbilities = (rep: ScoutReport, seen?: { d: DraftState; id: number; fresh: boolean }) => {
  const one = (l: string, r: [number, number]) => `<span class="ab1">${l}${rankRangeBadge(r)}</span>`;
  const top = one('即', rep.now) + one('将', rep.pot);
  const low = rep.abilities.map((a) => {
    const n = seen ? seenCount(seen.d, seen.id, a.key) : 0;
    if (!n) return one(ABIL_LABEL[a.key], a.range);
    const now = seen!.fresh && !!seen!.d.scout[seen!.id]?.last?.includes(a.key);
    return `<span class="ab1 ab-seen ${now ? 'ab-new' : ''}">${ABIL_LABEL[a.key]}${rankRangeBadge(a.range)}${seenDots(n)}</span>`;
  }).join('');
  // ドラフト候補は、上の段に即戦力と将来性、下の段に4つの能力（3段にはしない）
  return seen ? `<div class="ab-top">${top}</div><div class="ab-low">${low}</div>` : top + low;
};
/** ドラフト候補の能力：視察でわかった能力に、金色の印を付ける */
export const candidateAbilities = (w: World, d: DraftState, p: Player): string =>
  reportAbilities(scoutReport(d, p, widthFactor(w, p)), { d, id: p.id, fresh: d.phase === 'scouting' && visitedThisMonth(w, p.id) });

/** わかった回数（5回でほぼ全部わかる） */
const seenDots = (n: number) => `<i class="sn-dots" title="視察で${n}回わかった">${'●'.repeat(Math.min(5, n))}</i>`;
