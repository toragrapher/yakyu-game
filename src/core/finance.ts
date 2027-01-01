// 自球団のお金（design.md 7.0）：初年度の支給、ドラフト契約金・キャンプ費用の支払い、決算とスポンサー収益
import {
  GATE_FORECAST_RATE, INITIAL_FUNDS, SPONSOR_NO_GOALS, SPONSOR_CHAMPION, SPONSOR_LEAGUE_WIN, SPONSOR_PER_STAR, SPONSOR_PER_TITLE,
  SPONSOR_POSTSEASON, SPONSOR_RANK_BONUS, SPONSOR_STAR_OVERALL, TRAVEL_OFFICE_COST,
} from '../config/budget';
import { loanPaid, loanYearly, parkUpkeep, stadiumRent } from './ballpark';
import { clubPay } from './clubs';
import { facilityCost, yearCost } from './facilities';
import { scoutCost } from './scouts';
import { estimateAwayGoods, estimateGateNet } from './gate';
import { promoCost } from './promo';
import { revenueItems, revenueTotal } from './revenue';
import { pendingIncentives } from './incentive';
import { moneyLabel } from './money';
import { addDays, monthOf } from './season/dates';
import { FIRST_PAY_MONTH, PAY_MONTHS } from '../config/salary';
import { overall } from './ratings';
import { standingsTable } from './season/standings';
import { coachCost } from './training';
import type { Award, Finance, MonthMoney, World } from './season/types';

/** 球団の支配下・育成の年俸総額（万円） */
export function payroll(w: World, teamId = w.userTeamId): number {
  return w.players.filter((p) => p.teamId === teamId && !p.retired).reduce((s, p) => s + p.salary, 0);
}

/** 収支の記録の、初年度の資金の名前 */
export const FIRST_FUNDS_LABEL = 'オーナーからの初年度資金';

/** お金の記録を始める（自球団があるときだけ） */
export function initFinance(w: World, funds = INITIAL_FUNDS): void {
  if (!w.teams.some((t) => t.id === w.userTeamId) || w.finance) return;
  w.finance = { balance: funds, ledger: [{ year: w.season.year, label: FIRST_FUNDS_LABEL, amount: funds }] };
}

/** 月ごとの収支の、開幕前とオフの置き場所 */
export const BEFORE_OPENING = 2;
export const OFF_SEASON = 12;

/** 今の月（開幕前は2、年度を締めた後は12） */
function moneyMonth(w: World): number {
  const s = w.season;
  if (s.postseason) return w.offseason ? OFF_SEASON : monthOf(s.postseason.date);
  if (s.dayIndex === 0) return BEFORE_OPENING;
  return monthOf(s.schedule.days[Math.min(s.dayIndex, s.schedule.days.length - 1)].date);
}

/** 月ごとの収支に足す（game＝試合の収支、salary＝選手の年俸、other＝そのほか） */
function noteMonth(w: World, kind: keyof MonthMoney, amount: number, month = moneyMonth(w)): void {
  const m = ((w.season.months ??= {})[month] ??= { game: 0, salary: 0, other: 0 });
  m[kind] += amount;
}

/** 入出金を記録する（amount は入金がプラス、支払いがマイナス） */
export function pay(w: World, label: string, amount: number, month?: number): void {
  const f = w.finance;
  if (!f) return;
  f.balance += amount;
  f.ledger.push({ year: w.season.year, label, amount });
  noteMonth(w, 'other', amount, month);
}

/** 入出金を、同じ年・同じ項目の記録にまとめて足す（試合の収支や毎月の年俸など、回数の多いもの） */
export function payAccum(w: World, label: string, amount: number, kind: keyof MonthMoney, month?: number): void {
  const f = w.finance;
  if (!f || !amount) return;
  f.balance += amount;
  const e = f.ledger.find((x) => x.year === w.season.year && x.label === label);
  if (e) e.amount += amount;
  else f.ledger.push({ year: w.season.year, label, amount });
  noteMonth(w, kind, amount, month);
}

// ---------- 年俸の月払い ----------

/** その日までに末日を過ぎた月の数（5月に入ったら4月分の1、10月に入ったら9月分までの6） */
export function monthsDue(date: string): number {
  return Math.max(0, Math.min(PAY_MONTHS, monthOf(date) - FIRST_PAY_MONTH));
}

/** 選手の年俸を、何か月目の分から払うか（ずっといれば0。途中で入った選手は入った月から） */
function firstMonthOf(w: World, playerId: number): number {
  const s = w.season;
  const from = s.payFrom?.[playerId];
  if (from != null) return from;
  // 月払いになる前のセーブ：入団したときの消化試合数から、おおよその月を出す
  const games = s.joinedAt?.[playerId];
  if (!games) return 0;
  return games >= s.schedule.games ? PAY_MONTHS : Math.floor((games / s.schedule.games) * (PAY_MONTHS - 1));
}

/** 選手の年俸のうち、from か月目の後から to か月目までに払う額（今在籍している選手） */
function salaryBetween(w: World, teamId: number, from: number, to: number): number {
  let sum = 0;
  for (const p of w.players) {
    if (p.teamId !== teamId || p.retired) continue;
    sum += (p.salary * Math.max(0, to - Math.max(from, firstMonthOf(w, p.id)))) / PAY_MONTHS;
  }
  return Math.round(sum);
}

/** 今年まだ払っていない年俸（10月分まで） */
export function remainingPayroll(w: World, teamId = w.userTeamId): number {
  return salaryBetween(w, teamId, w.season.paidMonths ?? 0, PAY_MONTHS) + (teamId === w.userTeamId ? Math.round(w.season.leftPay ?? 0) : 0);
}

/**
 * 末日を過ぎた月の年俸を払う（何度呼んでもよい）。date は、次に試合をする日。
 * その月の最後の試合が終わったところで、次の試合の日を渡して呼ぶので、当月の末日に払う形になる
 */
export function payMonthlySalary(w: World, date: string, due = monthsDue(date)): void {
  const s = w.season;
  const from = s.paidMonths ?? 0;
  if (due <= from) return;
  for (const id of Object.keys(w.clubs ?? {}).map(Number)) clubPay(w, id, 'salary', -salaryBetween(w, id, from, due));
  s.paidMonths = due;
  if (!w.finance) return;
  let total = 0;
  for (let m = from; m < due; m++) {
    const amount = salaryBetween(w, w.userTeamId, m, m + 1);
    total += amount;
    payAccum(w, '選手の年俸（月払い）', -amount, 'salary', FIRST_PAY_MONTH + m);
  }
  const first = FIRST_PAY_MONTH + from;
  const last = FIRST_PAY_MONTH + due - 1;
  // お知らせの日付は、払った月の末日（4月分なら4月30日）
  const paidOn = addDays(`${s.year}-${String(last + 1).padStart(2, '0')}-01`, -1);
  s.news.unshift({ date: paidOn, text: `【お金】${first === last ? '' : `${first}〜`}${last}月分の選手の年俸 ${moneyLabel(total)}を払いました` });
}

/** シーズン途中に入団した選手を記録する（契約金はその場で払い、年俸は入った月の分から払う。シーズン後の入団は、その年は0） */
export function registerJoin(w: World, playerId: number, teamId: number): void {
  const s = w.season;
  const st = s.standings.first[teamId];
  (s.joinedAt ??= {})[playerId] = st ? st.w + st.l + st.t : 0;
  (s.payFrom ??= {})[playerId] = s.finished ? PAY_MONTHS : monthsDue(s.schedule.days[s.dayIndex].date);
}

/** 選手の年俸のほかに、1年にかかる費用の内訳（年度を締めるときに払う） */
export function annualCosts(w: World, teamId = w.userTeamId): { label: string; amount: number }[] {
  // 古いセーブの途中の年は、球場運営費のうち、もう試合ごとに払った分を除く
  const from = w.offseason || teamId !== w.userTeamId ? 0 : (w.season.stadiumFrom ?? 0);
  const stadium = Math.round(stadiumRent(w, teamId) * (1 - from / w.season.schedule.games));
  return [
    { label: '球場運営費', amount: stadium },
    { label: '球場の改修の維持費', amount: parkUpkeep(w, teamId) },
    { label: '新球場の分割払い', amount: loanYearly(w, teamId) },
    { label: '球団施設の運用費', amount: yearCost(w, 'facilityCost', facilityCost(w, teamId), teamId) },
    { label: '広告費', amount: promoCost(w, teamId).ad },
    { label: '地域活動費', amount: promoCost(w, teamId).local },
    { label: '少年野球アカデミー', amount: promoCost(w, teamId).academy },
    { label: 'コーチの年俸', amount: coachCost(w, teamId) },
    { label: 'スカウトの年俸', amount: yearCost(w, 'scoutCost', scoutCost(w, teamId), teamId) },
    { label: '遠征費・事務費', amount: TRAVEL_OFFICE_COST },
  ].filter((x) => x.amount > 0);
}

/** これから入る収入の見込み（残りの試合の収支と、放映権やスポンサーなどの契約） */
export function expectedIncome(w: World, me = w.userTeamId): number {
  const s = w.season;
  // オフシーズンに入ったら、次のシーズン（全試合の半分がホーム）で考える
  const rest = s.schedule.days.slice(s.dayIndex).flatMap((d) => d.games);
  const homeGames = w.offseason ? Math.floor(s.schedule.games / 2) : rest.filter((g) => g.homeId === me).length;
  const awayGames = w.offseason ? Math.floor(s.schedule.games / 2) : rest.filter((g) => g.awayId === me).length;
  return Math.round((Math.max(0, estimateGateNet(w, me)) * homeGames + estimateAwayGoods(w, me) * awayGames) * GATE_FORECAST_RATE) + revenueTotal(w, me);
}

/** これから払う支出の見込み：年俸（シーズン中は、まだ払っていない月の分）と、年間の費用 */
export function pendingCosts(w: World, teamId = w.userTeamId): number {
  return (w.offseason ? payroll(w, teamId) : remainingPayroll(w, teamId)) + annualCosts(w, teamId).reduce((a, x) => a + x.amount, 0) + pendingIncentives(w, teamId);
}

/** 使える資金 ＝ 残高 ＋ これから入る見込みの収入 − これから払う年俸と費用（手元の残高は超えない） */
export function availableFunds(w: World, teamId = w.userTeamId): number {
  const balance = teamId === w.userTeamId ? w.finance?.balance : w.clubs?.[teamId]?.balance;
  if (balance == null) return Infinity;
  // 交渉の回答を待っている条件の分は、先に引いておく
  const hold = teamId === w.userTeamId ? Object.values(w.talks ?? {}).reduce((s, t) => s + (t.status === 'waiting' ? t.hold : 0), 0) : 0;
  return Math.min(balance, balance + expectedIncome(w, teamId) - pendingCosts(w, teamId)) - hold;
}

export function canAfford(w: World, cost: number): boolean {
  return availableFunds(w) >= cost;
}

/** スポンサー収益の内訳 */
export function sponsorIncome(w: World, awards: Award[], teamId = w.userTeamId): { label: string; amount: number }[] {
  const me = w.teams.find((t) => t.id === teamId);
  if (!me) return [];
  const rank = standingsTable(w, 'first', me.league).findIndex((r) => r.teamId === me.id);
  const ps = w.season.postseason;
  const items = [
    ...revenueItems(w, teamId, rank + 1),
    ...((teamId === w.userTeamId ? w.owner : w.clubs?.[teamId]?.owner)?.year === w.season.year ? [] : [{ label: '追加予算の代わり', amount: SPONSOR_NO_GOALS }]),
    { label: `順位（${rank + 1}位）`, amount: SPONSOR_RANK_BONUS[Math.min(rank, SPONSOR_RANK_BONUS.length - 1)] },
  ];
  if (ps?.seeds[me.league].includes(me.id)) items.push({ label: 'ポストシーズン進出', amount: SPONSOR_POSTSEASON });
  if (ps?.leagueWinners[me.league] === me.id) items.push({ label: 'リーグ優勝', amount: SPONSOR_LEAGUE_WIN });
  if (ps?.championId === me.id) items.push({ label: '日本一', amount: SPONSOR_CHAMPION });
  const titles = new Set(awards.filter((a) => a.teamId === me.id).map((a) => a.playerId)).size;
  if (titles) items.push({ label: `タイトル獲得選手（${titles}人）`, amount: titles * SPONSOR_PER_TITLE });
  const stars = w.players.filter((p) => p.teamId === me.id && !p.retired && overall(p) >= SPONSOR_STAR_OVERALL).length;
  if (stars) items.push({ label: `スター選手（総合${SPONSOR_STAR_OVERALL}以上 ${stars}人）`, amount: stars * SPONSOR_PER_STAR });
  return items;
}

/** 決算：年俸と年間の費用を払い、スポンサー収益を受け取る */
export function settleYear(w: World, awards: Award[]): void {
  payMonthlySalary(w, w.season.postseason?.date ?? '', PAY_MONTHS);
  for (const id of Object.keys(w.clubs ?? {}).map(Number)) {
    clubPay(w, id, 'costs', -annualCosts(w, id).reduce((a, x) => a + x.amount, 0));
    clubPay(w, id, 'sponsor', sponsorIncome(w, awards, id).reduce((a, x) => a + x.amount, 0));
  }
  if (!w.finance) return;
  // 月払いになる前のセーブで、途中で出た選手に払うことになっていた分
  if (w.season.leftPay) payAccum(w, '選手の年俸（月払い）', -Math.round(w.season.leftPay), 'salary', OFF_SEASON);
  w.season.leftPay = undefined;
  for (const x of annualCosts(w)) pay(w, x.label, -x.amount, OFF_SEASON);
  loanPaid(w, w.userTeamId);
  for (const x of sponsorIncome(w, awards)) pay(w, x.label, x.amount, OFF_SEASON);
}

export type { Finance };
