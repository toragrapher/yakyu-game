// 新しくできた球団（自球団）の始まりの厳しさ：選手の不安と、育成の遅れ。設立した年の記録がないセーブには効かない
import { GROWTH_LAG, GROWTH_LAG_CLEAR, NEW_CLUB_YEARS, TRUST_PER_GOOD_YEAR, TRUST_RANK } from '../config/newClub';
import { nextYear } from './deal';
import type { World } from './season/types';

/** 新しい球団である度合い（1年目が1で、年ごとに下がる） */
export function newness(w: World): number {
  const from = w.revenue?.founded;
  return from == null ? 0 : Math.max(0, Math.min(1, 1 - (nextYear(w) - from) / NEW_CLUB_YEARS));
}

/** 選手から見た、新しい球団への不安（0〜1）。上位に入った年があるほど、早くなくなる */
export function wariness(w: World): number {
  const n = newness(w);
  if (!n) return 0;
  const good = (w.history ?? []).filter((h) => h.user && h.user.rank <= TRUST_RANK).length;
  return Math.max(0, n - good * TRUST_PER_GOOD_YEAR);
}

/** 育成の遅れ（伸びが小さくなる割合）。練習場のレベルで打ち消せる */
export function growthLag(w: World, level: number): number {
  return GROWTH_LAG * newness(w) * (1 - Math.max(0, Math.min(1, (level - 1) / (GROWTH_LAG_CLEAR - 1))));
}
