// 衰え：ピークを過ぎた選手の、1年に落ちる量（月ごとの分と年度末の分に分けて使う。design.md 4.3）
import { PEAK_AGES } from '../config/generate';
import { DECLINE_BASE, DECLINE_FACTOR, DECLINE_PER_YEAR, STEADY_FACTOR } from '../config/growth';
import { REVIVAL } from '../config/overseas';
import type { Player } from './types';

/** その能力が1年に落ちる量の平均（ピークを過ぎていなければ0） */
export function declinePerYear(p: Player, key: string): number {
  const years = p.age - PEAK_AGES[p.growthType][1];
  if (years <= 0) return 0;
  // 海外から復活して帰った選手は、しばらく衰えにくい
  const wind = p.secondWind != null && p.age < p.secondWind ? REVIVAL.decline : 1;
  return wind * (DECLINE_BASE + DECLINE_PER_YEAR * (years - 1)) * (DECLINE_FACTOR[key] ?? 1) * (p.growthType === 'steady' ? STEADY_FACTOR : 1);
}
