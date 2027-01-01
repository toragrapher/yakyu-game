// ゲームオーバー（GM解任）：年度を締めたときに、順位と残高を見る（design.md 7.4）
import { B_CLASS_LIMIT, DEBT_LIMIT, GRACE_YEARS } from '../config/gameover';
import { expectedIncome, pendingCosts } from './finance';
import { moneyLabel } from './money';
import { supportAmount, supportProblem, takeSupport } from './owner';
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

/** 支援の額を決める信頼。年度を締めるときは、目標の判定で動く前の値（締める前に見せた額と変わらないように） */
const trustAt = (w: World): number => (w.owner?.last?.year === w.season.year ? w.owner.last.trust[0] : (w.owner?.trust ?? 0));
/** 今年、まだ受けられる緊急支援の額（受け終えていれば0） */
const supportLeft = (w: World): number => (w.owner && supportProblem(w) === null ? supportAmount(trustAt(w)) : 0);

/** シーズン中：年度末の残高の見込みが赤字なら、その額と、残っている緊急支援の額（赤字の見込みでなければ null） */
export function deficitForecast(w: World): { balance: number; support: number } | null {
  if (!w.finance || w.offseason || w.tenure?.fired) return null;
  const balance = w.finance.balance + expectedIncome(w) - pendingCosts(w);
  return balance < DEBT_LIMIT ? { balance, support: supportLeft(w) } : null;
}

/** 年度を締めたとき（決算の後）に呼ぶ：解任か、警告か */
export function judgeTenure(w: World): void {
  if (!w.finance || !w.teams.some((t) => t.id === w.userTeamId)) return;
  const streak = bClassStreak(w);
  const balance = w.finance.balance;
  const t: TenureState = { warnings: [], fired: null };
  if (streak >= B_CLASS_LIMIT) t.fired = `Bクラスが${streak}年続いたため`;
  else if (balance < DEBT_LIMIT) {
    // 赤字：今年の緊急支援がまだなら受け、それで埋まれば続けられる
    const left = supportLeft(w);
    if (balance + left < DEBT_LIMIT) t.fired = `残高が${moneyLabel(balance)}になり、${left ? 'オーナーの緊急支援でも' : '今年の緊急支援も受け終えていて、'}赤字を埋められなかったため`;
    else {
      takeSupport(w, w.userTeamId, trustAt(w));
      t.warnings.push(`残高が${moneyLabel(balance)}の赤字になったため、緊急支援${moneyLabel(left)}で埋めました`);
    }
  }
  if (!t.fired && streak === B_CLASS_LIMIT - 1) t.warnings.push(`Bクラスが${streak}年続いています。来年もBクラスなら、GMを解任します`);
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
