// 球団施設：レベル、工事、効果（どの球団も同じ仕組み。他球団の分は aiClub.ts が決める）
import {
  DATA_WIDTH_BY_LEVEL, FACILITIES, FACILITY_MAX, GOODS_BY_LEVEL, GROWTH_BY_LEVEL, HEAL_BY_LEVEL, INJURY_BY_LEVEL, LIGHT_BY_LEVEL, RECOVERY_BY_LEVEL, RUNNING_COST, SCOUT_VISITS_BY_LEVEL,
  SCOUT_WIDTH_BY_LEVEL, UPGRADE_COST, YOUNG_AGE, YOUNG_GROWTH_BY_LEVEL, type FacilityKey,
} from '../config/facilities';
import { clubOf } from './clubs';
import { canAfford, pay } from './finance';
import { growthLag } from './newClub';
import { scoutCost } from './scouts';
import type { World } from './season/types';
import type { Player } from './types';

const KEYS: readonly FacilityKey[] = ['batting', 'pitching', 'farm', 'stretch', 'medical', 'scout', 'data', 'stadium'];
export const filled = (v: number) => Object.fromEntries(KEYS.map((k) => [k, v])) as Record<FacilityKey, number>;

/** 自球団の運営の記録を用意する（古いセーブにも足す） */
export function initClub(w: World): void {
  if (!w.teams.some((t) => t.id === w.userTeamId)) return;
  if (!w.club) {
    w.club = { facilities: filled(1), facilityAcc: { days: 0, sum: filled(0) } };
    w.facilityScale = FACILITY_MAX;
  }
}

/** 5段階だったころのセーブ：同じ効果のレベル（LvN → Lv(2N−1)）に、1回だけ読み替える（全球団） */
export function upgradeFacilityScale(w: World): void {
  if (!w.club || w.facilityScale === FACILITY_MAX) return;
  for (const c of [w.club, ...Object.values(w.clubs ?? {})]) for (const k of KEYS) {
    c.facilities[k] = c.facilities[k] * 2 - 1;
    c.facilityAcc.sum[k] = c.facilityAcc.sum[k] * 2 - c.facilityAcc.days;
  }
  w.facilityScale = FACILITY_MAX;
}

export function facilityLevel(w: World, key: FacilityKey, teamId = w.userTeamId): number {
  return clubOf(w, teamId)?.facilities[key] ?? 1;
}

/** レベルごとの値を引く（年平均のレベルのように、間の値なら前後から求める） */
export function at(table: readonly number[], level: number): number {
  const lo = Math.max(1, Math.min(FACILITY_MAX, Math.floor(level)));
  const hi = Math.min(FACILITY_MAX, lo + 1);
  return table[lo - 1] + (table[hi - 1] - table[lo - 1]) * Math.max(0, level - lo);
}

/** 今ある施設の、1年の運用費（万円） */
export function facilityCost(w: World, teamId = w.userTeamId): number {
  const c = clubOf(w, teamId);
  return c ? KEYS.reduce((s, k) => s + RUNNING_COST[c.facilities[k] - 1], 0) : 0;
}

/** 1つ上げる。できないときは理由 */
export function upgradeFacility(w: World, key: FacilityKey): string | null {
  if (!w.club) return '自球団がありません';
  const lv = w.club.facilities[key];
  if (lv >= FACILITY_MAX) return 'もう最高のレベルです';
  const cost = UPGRADE_COST[lv - 1];
  const more = RUNNING_COST[lv] - RUNNING_COST[lv - 1];
  if (!canAfford(w, cost + more)) return '使える資金が足りません（工事費と、増える運用費が必要です）';
  const def = FACILITIES.find((f) => f.key === key)!;
  w.club.facilities[key] = lv + 1;
  pay(w, `施設の工事（${def.name} Lv${lv + 1}）`, -cost);
  return null;
}

/** 1つ下げる（工事費は戻らない。運用費が下がる） */
export function downgradeFacility(w: World, key: FacilityKey): string | null {
  if (!w.club) return '自球団がありません';
  if (w.club.facilities[key] <= 1) return 'これ以上は下げられません';
  w.club.facilities[key]--;
  return null;
}

/** 1日分のレベルを記録する（年平均を出すため） */
export function noteFacilityDay(w: World): void {
  for (const t of w.teams) {
    const c = clubOf(w, t.id);
    if (!c) continue;
    c.facilityAcc.days++;
    for (const k of KEYS) c.facilityAcc.sum[k] += c.facilities[k];
    c.facilityAcc.facilityCost = (c.facilityAcc.facilityCost ?? 0) + facilityCost(w, t.id);
    c.facilityAcc.scoutCost = (c.facilityAcc.scoutCost ?? 0) + scoutCost(w, t.id);
  }
}

/**
 * 途中で増減する費用の、今年の分：これまでの日ごとの額と、残りの日は今の額で計算する
 * （年度を締める直前に減らしても、それまでの分は払う）
 */
export function yearCost(w: World, key: 'facilityCost' | 'scoutCost', now: number, teamId = w.userTeamId): number {
  const a = clubOf(w, teamId)?.facilityAcc;
  if (w.offseason || !a || a.days === 0) return now;
  const total = w.season.schedule.days.length;
  const left = Math.max(0, total - w.season.dayIndex);
  return Math.round(((a[key] ?? 0) + now * left) / (a.days + left));
}

/** 今年の平均のレベル */
export function yearLevel(w: World, key: FacilityKey, teamId = w.userTeamId): number {
  const a = clubOf(w, teamId)?.facilityAcc;
  return a && a.days > 0 ? a.sum[key] / a.days : facilityLevel(w, key, teamId);
}

/** 新しい年：記録を空にする */
export function resetFacilityYear(w: World): void {
  for (const t of w.teams) {
    const c = clubOf(w, t.id);
    if (c) c.facilityAcc = { days: 0, sum: filled(0) };
  }
}

// ---------- 効果 ----------

/** 成長の倍率（その年の平均のレベルで決まる） */
export function facilityGrowth(w: World, p: Player): number {
  if (!clubOf(w, p.teamId)) return 1;
  const id = p.teamId!;
  const level = yearLevel(w, p.mainPos === 'P' ? 'pitching' : 'batting', id);
  // 設立したばかりの自球団は、練習場が整うまで伸びが小さい
  const main = at(GROWTH_BY_LEVEL, level) * (id === w.userTeamId ? 1 - growthLag(w, level) : 1);
  return main * (p.age <= YOUNG_AGE ? at(YOUNG_GROWTH_BY_LEVEL, yearLevel(w, 'farm', id)) : 1);
}

export const recoveryFactor = (w: World, teamId: number | null) => (teamId == null ? 1 : at(RECOVERY_BY_LEVEL, facilityLevel(w, 'stretch', teamId)));
/** 故障の起きやすさと、離脱の日数の倍率 */
export const injuryFactor = (w: World, teamId: number | null) => (teamId == null ? 1 : at(INJURY_BY_LEVEL, facilityLevel(w, 'stretch', teamId)));
export const healFactor = (w: World, teamId: number | null) => (teamId == null ? 1 : at(HEAL_BY_LEVEL, facilityLevel(w, 'medical', teamId)));
export const goodsFactor = (w: World, teamId: number) => at(GOODS_BY_LEVEL, facilityLevel(w, 'stadium', teamId));
export const lightWinFactor = (w: World, teamId: number) => at(LIGHT_BY_LEVEL, facilityLevel(w, 'stadium', teamId));
export const scoutWidthFactor = (w: World, teamId = w.userTeamId) => at(SCOUT_WIDTH_BY_LEVEL, facilityLevel(w, 'scout', teamId));
export const dataWidthFactor = (w: World, teamId = w.userTeamId) => at(DATA_WIDTH_BY_LEVEL, facilityLevel(w, 'data', teamId));
export const extraVisits = (w: World) => SCOUT_VISITS_BY_LEVEL[facilityLevel(w, 'scout') - 1];
