// これから1週間の自球団の日程（試合のない日は移動日。オールスターの日はオールスター）
import { CHAMPIONSHIP_HOME_PATTERN, ROUNDS, TRAVEL_DAYS } from '../../config/postseason';
import { addDays } from './dates';
import type { Series, World } from './types';

export interface WeekDay {
  date: string;
  kind: 'game' | 'move' | 'allstar';
  opponent?: number;
  home?: boolean;
  interleague?: boolean;
  /** ポストシーズンの第何戦か。maybe は、その前に決着がつけば行わない試合 */
  no?: number;
  maybe?: boolean;
}

/** シリーズの gameNo 試合目（0始まり）のホームが、上位（0）と下位（1）のどちらか */
export const seriesHome = (sr: Series, gameNo: number): 0 | 1 => (sr.key === 'C' ? (CHAMPIONSHIP_HOME_PATTERN[gameNo] ?? 0) : sr.round ? (ROUNDS[sr.round].home[gameNo] ?? 0) : 0) as 0 | 1;

/** レギュラーシーズン：最後に試合をした日の翌日から（開幕前は、開幕日から） */
export function weekAhead(w: World, days = 7): WeekDay[] {
  const s = w.season;
  const list = s.schedule.days;
  if (s.finished || !list[s.dayIndex]) return [];
  const from = s.dayIndex > 0 ? addDays(list[s.dayIndex - 1].date, 1) : list[0].date;
  const last = list[list.length - 1].date;
  const byDate = new Map(list.slice(s.dayIndex, s.dayIndex + days).map((d) => [d.date, d.games]));
  const out: WeekDay[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(from, i);
    if (date > last) break;
    const g = byDate.get(date)?.find((x) => x.awayId === w.userTeamId || x.homeId === w.userTeamId);
    if (g) out.push({ date, kind: 'game', home: g.homeId === w.userTeamId, opponent: g.homeId === w.userTeamId ? g.awayId : g.homeId, interleague: g.interleague });
    else out.push({ date, kind: s.schedule.allstar?.includes(date) ? 'allstar' : 'move' });
  }
  return out;
}

/** ポストシーズン：自球団のシリーズの、これからの試合（次の試合までの空いた日は移動日） */
export function postWeek(w: World, sr: Series & { startDate?: string }, days = 7): WeekDay[] {
  const ps = w.season.postseason!;
  const me = sr.teams.indexOf(w.userTeamId) as 0 | 1;
  const need = sr.winsNeeded - Math.max(...sr.wins);
  // 地区制の年と最後のシリーズは、引き分けがあれば決着がつくまで続く
  const limit = sr.round || sr.key === 'C' ? Math.max(sr.maxGames, sr.games.length + need) : sr.maxGames;
  const from = addDays(ps.date, 1);
  const out: WeekDay[] = [];
  let no = sr.games.length;
  // 次の試合をしてよい日（球場が替わるときは、移動日を空ける）
  let open = sr.startDate ?? from;
  for (let i = 0; i < days && no < limit; i++) {
    const date = addDays(from, i);
    if (date < open) { out.push({ date, kind: 'move' }); continue; }
    out.push({ date, kind: 'game', home: seriesHome(sr, no) === me, opponent: sr.teams[1 - me], no: no + 1, maybe: no - sr.games.length >= need });
    if (seriesHome(sr, no + 1) !== seriesHome(sr, no)) open = addDays(date, 1 + TRAVEL_DAYS);
    no++;
  }
  return out;
}
