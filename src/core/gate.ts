// ファンと観客動員、ホームゲームの収支（design.md 7.2・7.3）
import { farewellCrowd } from './farewell';
import {
  AWAY_GOODS_PER_FAN, BASE_MOVE, BASE_RANGE, CORE_ATTEND_RATE, CORE_LOSS, CORE_PRICE_ELASTICITY, CORE_WIN, FAN_PENALTY, FORM_BASE, FORM_PER_STREAK, FORM_PER_WINPCT,
  GAME_COST_BASE, GAME_COST_MAX, GAME_COST_PER_FAN, GOODS_FOOD_PER_FAN, INITIAL_CORE_FANS, INITIAL_FAN_SD, INITIAL_LIGHT_FANS, LIGHT_ATTEND_RATE, LIGHT_LOSS,
  LIGHT_PRICE_ELASTICITY, LIGHT_EXCESS_LOSS, LIGHT_STREAK, LIGHT_RECOVERY, LIGHT_TO_CORE, LIGHT_WIN, CORE_DECAY, NEW_CLUB_FANS, SEATS, VISITOR_RATE, WEEKDAY_FACTOR,
  WEEKEND_FACTOR, type SeatKey,
} from '../config/gate';
import { parkGoods, parkLight, seatsOf } from './ballpark';
import { noteFans } from './fanLog';
import { fameGoods } from './fame';
import { rivalCrowd, rivalVisitors } from './rivalry';
import { eventOn } from './promo';
import { goodsFactor, lightWinFactor } from './facilities';
import type { Rng } from './rng';
import { seasonScale } from './season/scale';
import { winPct } from './season/standings';
import type { Fans, GateResult, GateTotals, World } from './season/types';

export const defaultPrices = (): Record<SeatKey, number> =>
  Object.fromEntries(SEATS.map((s) => [s.key, s.price])) as Record<SeatKey, number>;

const emptySeats = (): Record<SeatKey, number> => ({ S: 0, A: 0, B: 0, OH: 0, OV: 0 });

/** ファンを用意する（全球団）。newClub なら、自球団は新しくできた球団として少ない人数から始める */
export function initFans(w: World, rng: Rng, newClub = false): void {
  w.fans ??= {};
  for (const t of w.teams) {
    if (w.fans[t.id]) continue;
    const k = Math.max(0.6, 1 + rng.normal(0, INITIAL_FAN_SD));
    const from = newClub && t.id === w.userTeamId ? NEW_CLUB_FANS : { core: INITIAL_CORE_FANS * k, light: INITIAL_LIGHT_FANS * k };
    w.fans[t.id] = { core: Math.round(from.core), light: Math.round(from.light), base: Math.round(from.light) };
  }
  w.ticketPrices ??= defaultPrices();
}

export function fansOf(w: World, teamId: number): Fans {
  return w.fans?.[teamId] ?? { core: INITIAL_CORE_FANS, light: INITIAL_LIGHT_FANS };
}

/** チケットの値段を変えられるか（年に1回、シーズンが始まる前だけ） */
export function canChangePrices(w: World): boolean {
  return !!w.offseason || w.season.dayIndex === 0;
}

/** その球団の値段（自球団は設定した値段、AI球団は初期値） */
function pricesOf(w: World, teamId: number): Record<SeatKey, number> {
  return teamId === w.userTeamId && w.ticketPrices ? w.ticketPrices : defaultPrices();
}

/** チームの調子（勝率と連勝・連敗） */
function form(w: World, teamId: number): number {
  const st = w.season.standings.first[teamId];
  const pct = st && st.w + st.l > 0 ? winPct(st) : 0.5;
  const streak = w.season.streak?.[teamId] ?? 0;
  return Math.max(0.4, FORM_BASE + FORM_PER_WINPCT * pct + FORM_PER_STREAK * Math.max(-5, Math.min(5, streak)));
}

/** 試合運営コスト（万円）：観客が多いほど、人手がかかる */
const gameCost = (attendance: number) => Math.round(Math.min(GAME_COST_MAX, GAME_COST_BASE + attendance * GAME_COST_PER_FAN));

/** ホームゲーム1試合の観客と収支 */
export function computeGate(w: World, rng: Rng, homeId: number, awayId: number, date: string): GateResult {
  const fans = fansOf(w, homeId);
  const prices = pricesOf(w, homeId);
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  const weekend = day === 0 || day === 5 || day === 6 ? WEEKEND_FACTOR : WEEKDAY_FACTOR;
  const f = form(w, homeId);
  const crowd = farewellCrowd(w, homeId, date);
  const seats = emptySeats();
  const soldOut: SeatKey[] = [];
  const event = eventOn(w, homeId, date);
  const rival = rivalCrowd(w, homeId, awayId);
  const buzz = parkLight(w, homeId) * (event?.crowd ?? 1) * rival;
  // 試合の少ない年ほど、1試合に客が集まる
  const few = seasonScale(w);
  let ticket = 0;
  for (const s of seatsOf(w, homeId)) {
    let n: number;
    if (s.key === 'OV') {
      const opp = fansOf(w, awayId);
      n = (opp.core + opp.light) * VISITOR_RATE * Math.pow(s.price / prices[s.key], LIGHT_PRICE_ELASTICITY) * weekend * rivalVisitors(w, homeId, awayId);
    } else {
      const core = fans.core * CORE_ATTEND_RATE * Math.pow(s.price / prices[s.key], CORE_PRICE_ELASTICITY);
      const light = fans.light * LIGHT_ATTEND_RATE * buzz * f * weekend * Math.pow(s.price / prices[s.key], LIGHT_PRICE_ELASTICITY);
      n = (core + light) * s.share;
    }
    n = Math.round(n * crowd * few * (0.92 + rng.next() * 0.16));
    if (n >= s.capacity) {
      n = s.capacity;
      soldOut.push(s.key);
    }
    seats[s.key] = n;
    ticket += n * prices[s.key];
  }
  const attendance = Object.values(seats).reduce((a, b) => a + b, 0);
  const t = Math.round(ticket / 10000);
  const goods = Math.round((attendance * GOODS_FOOD_PER_FAN * goodsFactor(w, homeId) * parkGoods(w, homeId) * fameGoods(w, homeId) * (event?.goods ?? 1)) / 10000);
  const cost = gameCost(attendance) + (event?.cost ?? 0);
  return { attendance, seats, soldOut, ticket: t, goods, cost, net: t + goods - cost, ...(event ? { event: event.key } : {}) };
}

/** ホームゲーム1試合の収支の見込み（万円。入場料とグッズから試合運営コストを引く。勝率5割。day は曜日の倍率、add は増やす席、light はライト層の来場の上乗せ） */
function forecast(w: World, teamId: number, day: number, add: Partial<Record<SeatKey, number>> = {}, light = 0): number {
  const fans = fansOf(w, teamId);
  const prices = pricesOf(w, teamId);
  const others = w.teams.filter((t) => t.id !== teamId).map((t) => fansOf(w, t.id));
  const visitors = others.reduce((s, f) => s + f.core + f.light, 0) / Math.max(1, others.length);
  const buzz = parkLight(w, teamId) + light;
  const few = seasonScale(w);
  let ticket = 0;
  let people = 0;
  for (const s of seatsOf(w, teamId)) {
    const r = s.price / prices[s.key];
    const want = s.key === 'OV'
      ? visitors * VISITOR_RATE * Math.pow(r, LIGHT_PRICE_ELASTICITY) * day
      : (fans.core * CORE_ATTEND_RATE * Math.pow(r, CORE_PRICE_ELASTICITY) + fans.light * LIGHT_ATTEND_RATE * buzz * day * Math.pow(r, LIGHT_PRICE_ELASTICITY)) * s.share;
    const n = Math.min(s.capacity + (add[s.key] ?? 0), want * few);
    people += n;
    ticket += n * prices[s.key];
  }
  return (ticket + people * GOODS_FOOD_PER_FAN * goodsFactor(w, teamId) * parkGoods(w, teamId) * fameGoods(w, teamId)) / 10000 - gameCost(people);
}

/** ホームゲーム1試合の黒字の見込み（勝率5割・平均的な曜日。使える資金の計算に使う） */
export const estimateGateNet = (w: World, teamId: number): number => Math.round(forecast(w, teamId, (WEEKEND_FACTOR + WEEKDAY_FACTOR) / 2));

/** 席やビジョンを増やしたとき、1年に増える収入の見込み（万円。満員になりやすい週末と、平日を分けて数える） */
export function estimateParkGain(w: World, teamId: number, add: Partial<Record<SeatKey, number>>, light = 0): number {
  const one = (day: number) => forecast(w, teamId, day, add, light) - forecast(w, teamId, day);
  return Math.round(((one(WEEKEND_FACTOR) + one(WEEKDAY_FACTOR)) / 2) * Math.floor(w.season.schedule.games / 2));
}

/** ビジターの試合のグッズ収入（万円）：ビジター席に来た自球団のファンの分 */
export function awayGoods(fans: number): number {
  return Math.round((fans * AWAY_GOODS_PER_FAN) / 10000);
}

/** ビジターの試合1試合のグッズ収入の見込み */
export function estimateAwayGoods(w: World, teamId: number): number {
  const f = fansOf(w, teamId);
  const cap = SEATS.find((s) => s.key === 'OV')!.capacity;
  return awayGoods(Math.min(cap, (f.core + f.light) * VISITOR_RATE * seasonScale(w) * ((WEEKEND_FACTOR + WEEKDAY_FACTOR) / 2)));
}

/** シーズンの合計に足す */
export function addGate(w: World, teamId: number, g: GateResult): void {
  const all = (w.season.gate ??= {});
  const t: GateTotals = (all[teamId] ??= { games: 0, attendance: 0, seats: emptySeats(), ticket: 0, goods: 0, cost: 0 });
  t.games++;
  t.attendance += g.attendance;
  for (const k of Object.keys(g.seats) as SeatKey[]) t.seats[k] += g.seats[k];
  if (teamId === w.userTeamId) for (const k of g.soldOut) (t.full ??= {})[k] = (t.full[k] ?? 0) + 1;
  t.ticket += g.ticket;
  t.goods += g.goods;
  t.cost += g.cost;
}

/** 勝敗によるファンの増減（増えた人数を返す）。big は、因縁の対戦での大きさの倍率 */
export function updateFans(w: World, teamId: number, result: 'W' | 'L' | 'T', big = 1): number {
  const fans = (w.fans ??= {})[teamId] ?? (w.fans[teamId] = { core: INITIAL_CORE_FANS, light: INITIAL_LIGHT_FANS });
  const streaks = (w.season.streak ??= {});
  const prev = streaks[teamId] ?? 0;
  const next = result === 'T' ? 0 : result === 'W' ? (prev > 0 ? prev + 1 : 1) : prev < 0 ? prev - 1 : -1;
  streaks[teamId] = next;
  if (result === 'T') return 0;
  const run = Math.min(5, Math.abs(next) - 1);
  const few = seasonScale(w);
  const from = { ...fans };
  const before = fans.core + fans.light;
  if (result === 'W') {
    fans.light = Math.round(fans.light * (1 + (LIGHT_WIN + LIGHT_STREAK * run) * lightWinFactor(w, teamId) * big * few));
    fans.core = Math.round(fans.core * (1 + CORE_WIN * few));
  } else {
    fans.light = Math.round(fans.light * (1 - (LIGHT_LOSS + LIGHT_STREAK * run) * big * few));
    fans.core = Math.round(fans.core * (1 - CORE_LOSS * few));
  }
  noteFans(w, teamId, result === 'W' ? 'win' : 'lose', fans.core - from.core, fans.light - from.light);
  return fans.core + fans.light - before;
}

/** 年度を締めるとき：ライト層の一部がコア層に移り、コア層は少し自然に離れる。ライト層は、その球団の人気の土台へ近づく。自球団で離れたライト層の人数を返す */
export function yearEndFans(w: World): number {
  let mine = 0;
  for (const [id, f] of Object.entries(w.fans ?? {})) {
    const team = Number(id);
    // 続けて勝つほど、土台が上がって増えたファンが残る（土台の記録がないのは前の版のセーブ）
    const base = Math.round(Math.max(BASE_RANGE[0], Math.min(BASE_RANGE[1], (f.base ?? INITIAL_LIGHT_FANS) + (f.light - (f.base ?? INITIAL_LIGHT_FANS)) * BASE_MOVE)));
    f.base = base;
    const move = Math.round(f.light * LIGHT_TO_CORE);
    f.light -= move;
    f.core += move;
    noteFans(w, team, 'move', move, -move);
    const back = Math.round(Math.max(0, base - f.light) * LIGHT_RECOVERY);
    f.light += back;
    noteFans(w, team, 'recover', 0, back);
    const over = Math.round(Math.max(0, f.light - base) * LIGHT_EXCESS_LOSS);
    f.light -= over;
    noteFans(w, team, 'excess', 0, -over);
    if (team === w.userTeamId) mine = over;
    const core = Math.round(f.core * (1 - CORE_DECAY));
    noteFans(w, team, 'decay', core - f.core, 0);
    f.core = core;
  }
  return mine;
}

/** 年度を締めるときに、ライト層からコア層へ移る見込みの人数 */
export const moveForecast = (w: World): number => Math.round(fansOf(w, w.userTeamId).light * LIGHT_TO_CORE);

export type FanPenaltyKind = 'trade' | 'release' | 'ikusei' | 'contractBreak' | 'retire';

/** 選手の扱いでコア層が離れる（自球団のオフシーズン）。離れた人数を返す */
export function fanPenalty(w: World, kind: FanPenaltyKind, info: { proYears: number; attachment: number; releasesThisYear: number }): number {
  const fans = w.fans?.[w.userTeamId];
  if (!fans) return 0;
  let rate = 0;
  if (kind === 'release') {
    if (info.releasesThisYear > FAN_PENALTY.freeReleases) rate += info.proYears <= FAN_PENALTY.youngYears ? FAN_PENALTY.perExtraYoung : FAN_PENALTY.perExtraRelease;
    if (info.proYears >= FAN_PENALTY.veteranYears || info.attachment >= FAN_PENALTY.lovedAttachment) rate += FAN_PENALTY.perVeteran;
  } else if (kind === 'retire') {
    if (info.proYears >= FAN_PENALTY.veteranYears || info.attachment >= FAN_PENALTY.lovedAttachment) rate += FAN_PENALTY.perAdvised;
  } else if (kind === 'ikusei') {
    rate += info.proYears <= FAN_PENALTY.youngYears ? FAN_PENALTY.perYoungIkusei : FAN_PENALTY.perIkusei;
  } else if (kind === 'trade') {
    if (info.proYears >= FAN_PENALTY.veteranYears || info.attachment >= FAN_PENALTY.lovedAttachment) rate += FAN_PENALTY.perLovedTrade;
  } else {
    rate += FAN_PENALTY.perContractBreak;
  }
  const lost = Math.round(fans.core * rate);
  fans.core -= lost;
  noteFans(w, w.userTeamId, 'care', -lost, 0);
  return lost;
}
