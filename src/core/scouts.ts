// スカウト配置：地域ごとの人数と、能力の幅への効果
import { REGIONS, SCOUT_MAX, SCOUT_MAX_PER_REGION, SCOUT_SALARY, SCOUT_START, WIDTH_BY_SCOUTS, type RegionKey } from '../config/scouts';
import { clubOf } from './clubs';
import type { World } from './season/types';

export type ScoutPlan = Record<RegionKey, number>;

/** 最初の配置 */
export const startPlan = () => Object.fromEntries(REGIONS.map((r) => [r.key, SCOUT_START[r.key] ?? 0])) as ScoutPlan;

export function initScouts(w: World): void {
  if (w.club && !w.club.scouts) w.club.scouts = startPlan();
}

export const regionOf = (pref: string): RegionKey => REGIONS.find((r) => r.prefs.includes(pref))?.key ?? 'overseas';
export const scoutTotal = (p: ScoutPlan) => Object.values(p).reduce((a, b) => a + b, 0);
export const scoutCost = (w: World, teamId = w.userTeamId) => {
  const plan = clubOf(w, teamId)?.scouts;
  return plan ? scoutTotal(plan) * SCOUT_SALARY : 0;
};

/** 地域の能力の幅の倍率（人数が多いほど狭い） */
export const regionWidth = (w: World, key: RegionKey) => (w.club?.scouts ? WIDTH_BY_SCOUTS[w.club.scouts[key]] : 1);

/** 配置を変えられる区切り（シーズン中は月ごと、オフシーズンは1回） */
function periodKey(w: World): string {
  if (w.offseason) return `${w.offseason.year}-off`;
  const s = w.season;
  if (s.postseason) return s.postseason.date.slice(0, 7);
  return s.schedule.days[Math.min(s.dayIndex, s.schedule.days.length - 1)].date.slice(0, 7);
}

/** 今、配置を変えられるか（1か月に1回まで） */
export const canMoveScouts = (w: World) => w.club?.scoutMoved !== periodKey(w);

/** 配置を決める。afford は使える資金（万円） */
export function setScouts(w: World, plan: ScoutPlan, afford: number): string | null {
  const c = w.club;
  if (!c?.scouts) return '自球団がありません';
  if (!canMoveScouts(w)) return '配置を変えられるのは、1か月に1回までです';
  const n = scoutTotal(plan);
  if (n > SCOUT_MAX) return `スカウトは${SCOUT_MAX}人までです`;
  if (Object.values(plan).some((x) => x < 0 || x > SCOUT_MAX_PER_REGION)) return `1つの地域は${SCOUT_MAX_PER_REGION}人までです`;
  const more = (n - scoutTotal(c.scouts)) * SCOUT_SALARY;
  if (more > 0 && more > afford) return '使える資金が足りません（増える年俸の分が必要です）';
  c.scouts = { ...plan };
  c.scoutMoved = periodKey(w);
  return null;
}
