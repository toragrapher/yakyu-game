// 獲ったばかりの選手は手放せない決まりと、新人を早くに手放した球団の評判（指名拒否の起きやすさ）
import { EARLY_CUT_MEMORY, EARLY_CUT_YEARS, REFUSE_BASE, REFUSE_MAX, REFUSE_PER_CUT, REPUTATION } from '../config/draft';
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

/** ドラフトで獲った選手を、入団から数年のうちに自由契約や育成落ちにしたことを記録する（育成の期限で外れる選手は数えない） */
export function noteEarlyCut(w: World, p: Player, teamId: number): void {
  if (p.draftTeamId !== teamId || p.proYears > EARLY_CUT_YEARS || ikuseiDue(w, p)) return;
  const list = ((w.earlyCuts ??= {})[teamId] ??= []);
  if (!list.some((x) => x.id === p.id)) list.push({ y: yearOf(w), id: p.id });
}

/** 最近、早くに手放した新人の数 */
export const earlyCuts = (w: World, teamId: number): number => (w.earlyCuts?.[teamId] ?? []).filter((x) => x.y > yearOf(w) - EARLY_CUT_MEMORY).length;

/** 指名した選手が入団を拒否する確率（球団設立の年は起きない） */
export const refuseChance = (w: World, teamId: number): number => (w.draft?.firstYear ? 0 : Math.min(REFUSE_MAX, REFUSE_BASE + REFUSE_PER_CUT * earlyCuts(w, teamId)));

/** 画面に出す、新人からの評判 */
export function reputation(w: World, teamId: number): { word: '良い' | '普通' | '悪い'; cuts: number } {
  const cuts = earlyCuts(w, teamId);
  return { word: cuts >= REPUTATION.bad ? '悪い' : cuts >= REPUTATION.normal ? '普通' : '良い', cuts };
}
