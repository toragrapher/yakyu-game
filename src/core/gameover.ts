// ゲームオーバー（GM解任）：年度を締めたときに、順位と残高を見る（design.md 7.4）
import { B_CLASS_LIMIT, DEBT_LIMIT, DEBT_WARNING, GRACE_YEARS } from '../config/gameover';
import type { TenureState, World } from './season/types';

/** その年がBクラス（リーグの下半分）か。球団数が奇数なら、真ん中はAクラス */
export function isBClass(w: World, rank: number, league: 0 | 1): boolean {
  return rank > Math.ceil(w.teams.filter((t) => t.league === league).length / 2);
}

/** 続いているBクラスの年数（猶予期間は数えない） */
export function bClassStreak(w: World): number {
  const me = w.teams.find((t) => t.id === w.userTeamId);
  if (!me) return 0;
  const years = (w.history ?? []).filter((h) => h.user);
  let n = 0;
  for (let i = years.length - 1; i >= 0; i--) {
    // 地区制の年は、地区優勝かワイルドカードで進出していれば、Bクラスに数えない
    if (i < GRACE_YEARS || years[i].user!.playoff || !isBClass(w, years[i].user!.rank, me.league)) break;
    n++;
  }
  return n;
}

/** 年度を締めたとき（決算の後）に呼ぶ：解任か、警告か */
export function judgeTenure(w: World): void {
  if (!w.finance || !w.teams.some((t) => t.id === w.userTeamId)) return;
  const streak = bClassStreak(w);
  const balance = w.finance.balance;
  const warned = w.tenure?.debtWarned ?? false;
  const t: TenureState = { warnings: [], debtWarned: false, fired: null };
  if (streak >= B_CLASS_LIMIT) t.fired = `Bクラスが${streak}年続いたため`;
  else if (balance < DEBT_LIMIT && warned) t.fired = '累積赤字が50億円を超えたため';
  if (!t.fired) {
    if (streak === B_CLASS_LIMIT - 1) t.warnings.push(`Bクラスが${streak}年続いています。来年もBクラスなら、GMを解任します`);
    if (balance < DEBT_WARNING) {
      t.debtWarned = true;
      t.warnings.push(`赤字が大きくなっています。来年、残高が−${Math.abs(DEBT_LIMIT) / 10000}億円を下回っていたら、GMを解任します`);
    }
  }
  w.tenure = t;
  for (const text of t.warnings) w.season.news.unshift({ date: w.season.postseason?.date ?? '', text: `【オーナーからの警告】${text}` });
}

/** 在任中の成績のまとめ */
export function tenureRecord(w: World): { years: number; w: number; l: number; t: number; best: number; aClass: number; league: number; champion: number; titles: number } {
  const me = w.userTeamId;
  const lg = w.teams.find((t) => t.id === me)!.league;
  const hs = (w.history ?? []).filter((h) => h.user);
  const sum = (f: (h: (typeof hs)[number]) => number) => hs.reduce((a, h) => a + f(h), 0);
  return {
    years: hs.length,
    w: sum((h) => h.user!.w),
    l: sum((h) => h.user!.l),
    t: sum((h) => h.user!.t),
    best: Math.min(...hs.map((h) => h.user!.rank)),
    aClass: sum((h) => (isBClass(w, h.user!.rank, lg) && !h.user!.playoff ? 0 : 1)),
    league: sum((h) => (h.leagueWinners.includes(me) ? 1 : 0)),
    champion: sum((h) => (h.championId === me ? 1 : 0)),
    titles: sum((h) => h.awards.filter((a) => a.teamId === me).length),
  };
}
