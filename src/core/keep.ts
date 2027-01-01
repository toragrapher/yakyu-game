// 獲ったばかりの選手は手放せない決まりと、新人を早くに手放した球団の評判（指名拒否の起きやすさ）
import { EARLY_CUT_MEMORY, EARLY_CUT_YEARS, REFUSE_BASE, REFUSE_DEMOTE_SHARE, REFUSE_MAX, REFUSE_PER_CUT, REFUSE_PER_RETIRE, REFUSE_RETIRE_MIN, REPUTATION } from '../config/draft';
import { ikuseiDue } from './ikusei';
import type { World } from './season/types';
import type { Player } from './types';

/** この冬に獲ったばかりで、自由契約にも育成契約にもできない理由（できるなら null）。全球団に同じ決まり */
export function lockedReason(w: World, p: Player): string | null {
  if (!w.offseason) return null;
  if (w.draft?.picks.some((x) => x.playerId === p.id)) return 'この秋のドラフトで獲った新人は、次の年の契約更改まで、自由契約にも育成契約にもできません';
  if (w.offseason.active?.picks.some((x) => x.playerId === p.id)) return '現役ドラフトで獲ったばかりの選手は、次の年の契約更改まで、自由契約にも育成契約にもできません';
  return null;
}

const yearOf = (w: World) => w.offseason?.year ?? w.season.year;

/** その球団がドラフトで獲って、まだ年数の浅い選手か */
export const isRecentPick = (p: Player): boolean => p.draftTeamId != null && p.draftTeamId === p.teamId && p.proYears <= EARLY_CUT_YEARS;

/** ドラフトで獲った選手を、入団から数年のうちに自由契約や育成落ち（demoted）にしたことを記録する（育成の期限で外れる選手は数えない） */
export function noteEarlyCut(w: World, p: Player, teamId: number, demoted = false): void {
  if (p.draftTeamId !== teamId || p.proYears > EARLY_CUT_YEARS || ikuseiDue(w, p)) return;
  const list = ((w.earlyCuts ??= {})[teamId] ??= []);
  const old = list.find((x) => x.id === p.id);
  if (!old) list.push({ y: yearOf(w), id: p.id, ...(demoted ? { demoted } : {}) });
  // 育成落ちの後で自由契約にしたら、自由契約として数え直す
  else if (old.demoted && !demoted) { delete old.demoted; old.y = yearOf(w); }
}

/** その球団で引退したことを記録する */
export function noteRetire(w: World, p: Player, teamId: number): void {
  const list = ((w.retirees ??= {})[teamId] ??= []).filter((x) => x.y > yearOf(w) - EARLY_CUT_MEMORY && x.id !== p.id);
  list.push({ y: yearOf(w), id: p.id });
  w.retirees[teamId] = list;
}

const recent = <T extends { y: number }>(w: World, list: T[] | undefined): T[] => (list ?? []).filter((x) => x.y > yearOf(w) - EARLY_CUT_MEMORY);
/** 最近、早くに自由契約にした新人の数と、育成落ちにした新人の数 */
export const earlyCuts = (w: World, teamId: number): number => recent(w, w.earlyCuts?.[teamId]).filter((x) => !x.demoted).length;
export const earlyDemotions = (w: World, teamId: number): number => recent(w, w.earlyCuts?.[teamId]).filter((x) => x.demoted).length;
/** 指名拒否の計算に使う人数（育成落ちは軽く数える） */
const cutWeight = (w: World, teamId: number): number => earlyCuts(w, teamId) + earlyDemotions(w, teamId) * REFUSE_DEMOTE_SHARE;
/** 最近、その球団で引退した選手の数 */
export const retirees = (w: World, teamId: number): number => recent(w, w.retirees?.[teamId]).length;
/** 引退まで選手がいる球団ほど、新人に安心される（拒否の起きやすさにかける割合） */
const trust = (w: World, teamId: number): number => Math.max(REFUSE_RETIRE_MIN, 1 - REFUSE_PER_RETIRE * retirees(w, teamId));

/** 指名した選手が入団を拒否する確率（球団設立の年は起きない） */
export const refuseChance = (w: World, teamId: number): number => (w.draft?.firstYear ? 0 : Math.min(REFUSE_MAX, REFUSE_BASE + REFUSE_PER_CUT * cutWeight(w, teamId)) * trust(w, teamId));

/** 画面に出す、新人からの評判 */
export function reputation(w: World, teamId: number): { word: '良い' | '普通' | '悪い'; cuts: number; demoted: number; retired: number } {
  const n = Math.round(cutWeight(w, teamId) * trust(w, teamId));
  return { word: n >= REPUTATION.bad ? '悪い' : n >= REPUTATION.normal ? '普通' : '良い', cuts: earlyCuts(w, teamId), demoted: earlyDemotions(w, teamId), retired: retirees(w, teamId) };
}
