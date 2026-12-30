// 上位球団へのマーク：前年と今年の順位が上の球団ほど研究され、相手の分析室のレベルに応じて、その試合の力が少し落ちる
import { MARK, MARK_EVADE_BY_LEVEL, MARK_POWER_BY_LEVEL, MARK_WORDS } from '../config/mark';
import { at, facilityLevel } from './facilities';
import { rankOfTeam } from './season/standings';
import type { World } from './season/types';

const byRank = (rank: number): number => MARK.rank[rank - 1] ?? 0;
/** 前年のリーグの順位（記録がなければ0） */
export function lastRank(w: World, teamId: number): number {
  const h = w.history?.at(-1);
  return h ? h.standings.map((x) => x.indexOf(teamId) + 1).find((x) => x > 0) ?? 0 : 0;
}
/** 前年まで、何年続けて1位か */
export function titleStreak(w: World, teamId: number): number {
  let n = 0;
  for (const h of (w.history ?? []).slice().reverse()) { if (!h.standings.some((x) => x[0] === teamId)) break; n++; }
  return n;
}

/** その球団がマークされる強さ（0〜1.75）。開幕は前年の順位で決まり、シーズンが進むほど今年の順位の割合が増える */
export function markedLevel(w: World, teamId: number): number {
  const s = w.season;
  const done = s.finished ? 1 : s.dayIndex / Math.max(1, s.schedule.days.length);
  const st = s.standings.first[teamId];
  const now = st && st.w + st.l > 0 ? byRank(rankOfTeam(w, 'first', teamId)) : 0;
  // 前年の記録がない年（設立の年）は、今年の順位だけ
  if (!w.history?.length) return now * done;
  const share = MARK.nowShare * done;
  const more = Math.min(MARK.streakMax, Math.max(0, titleStreak(w, teamId) - 1) * MARK.perStreak);
  return (byRank(lastRank(w, teamId)) + more) * (1 - share) + now * share;
}

/** その球団の、上位球団をマークする力と、マークをかいくぐる割合 */
export const markPower = (w: World, teamId: number): number => at(MARK_POWER_BY_LEVEL, facilityLevel(w, 'data', teamId));
export const markEvade = (w: World, teamId: number): number => at(MARK_EVADE_BY_LEVEL, facilityLevel(w, 'data', teamId));

/** 相手（rival）との試合で、選手の力から引くポイント */
export const markDrop = (w: World, teamId: number, rival: number): number => MARK.points * markedLevel(w, teamId) * markPower(w, rival) * (1 - markEvade(w, teamId));

/** 画面に出す言葉（マークされていなければ空） */
export const markWord = (w: World, teamId: number): string => { const v = markedLevel(w, teamId); return MARK_WORDS.find(([x]) => v >= x)?.[1] ?? ''; };
