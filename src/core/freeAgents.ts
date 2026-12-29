// 自由契約の選手の市場：希望額、関心のある球団、行き先の決定、週ごとの動き
import { AI_FA_YEARS } from '../config/deal';
import { MIN_SALARY_ROSTER } from '../config/budget';
import {
  FREE_AI_MAX, FREE_BID, FREE_BID_NEED, FREE_BID_SCORE, FREE_DEPTH, FREE_FANS_GAIN, FREE_FANS_MAX, FREE_IKUSEI, FREE_SCOUT_NOISE, FREE_WEEKLY, FREE_WISH, FREE_WORRY,
} from '../config/freeAgents';
import { ROSTER_LIMIT } from '../config/league';
import { TERM_WEIGHTS as TW } from '../config/negotiation';
import { POLICIES } from '../config/aiClub';
import { payrollRoom } from './aiClub';
import { phaseFrom } from './calendar';
import { noteMove } from './career';
import { setDeal } from './deal';
import { dataWidthFactor } from './facilities';
import { availableFunds } from './finance';
import { friendScore } from './honors';
import { fullName } from './labels';
import { RETURN_HOME } from '../config/overseas';
import { isRecentPick, lockedReason, noteEarlyCut } from './keep';
import { ensureNumbers } from './numbers';
import { noteReturn, returneeOf } from './overseas';
import { usage } from './offseason/contract';
import { overall } from './ratings';
import { Rng } from './rng';
import { daysBetween } from './season/dates';
import { winPct } from './season/standings';
import type { AiClub, MarketEvent, World } from './season/types';
import { teamNeed, TOP, tradeGroup } from './trade';
import { rosterOf } from './transfer';
import type { Player } from './types';

/** 市場にいる、まだ決まっていない選手（自球団が自由契約にした選手も含む） */
export function freePlayers(w: World): Player[] {
  if (!w.tryout) return [];
  const pool = new Set(w.tryout.pool);
  return w.players.filter((p) => pool.has(p.id) && p.teamId == null && !p.retired);
}

const infoOf = (w: World, p: Player) => ((w.tryout!.info ??= {})[p.id] ??= { last: p.salary, fans: [] });
/** 今年の年俸 */
export const lastSalary = (w: World, p: Player): number => infoOf(w, p).last;
/** 自球団が、この冬に自由契約にした選手か（獲り直せない） */
export const isOwnCut = (w: World, p: Player): boolean => !!w.tryout?.info?.[p.id]?.own;
/** 関心のある球団の数（画面に出すのは数だけ） */
export const interest = (w: World, p: Player): number => w.tryout?.info?.[p.id]?.fans.length ?? 0;

/** 市場が開いてからの週の数 */
export function marketWeeks(w: World): number {
  const off = w.offseason;
  return off?.date ? Math.max(0, Math.floor(daysBetween(phaseFrom(off, 'roster'), off.date) / 7)) : 0;
}

/** 来年の所属がない不安（0〜1）：オフの後半ほど大きく、関心のある球団が多い選手ほど小さい（全球団に同じ） */
export function worryOf(w: World, p: Player): number {
  const F = FREE_WORRY;
  const late = Math.max(0, Math.min(1, (marketWeeks(w) - F.from) / (F.full - F.from)));
  return late * Math.max(0, 1 - interest(w, p) * F.calm);
}
/** 球団への不満は、所属がない不安が大きいほど気にしなくなる */
export const eased = (v: number, worry: number): number => (v < 0 ? v * (1 - worry) : v);

/** 本当の希望額：今年の年俸の3〜9割から、週がたつほど、来年の所属を気にするほど下がる。能力からは決めない（額から力が読めないように） */
export function freeWish(w: World, p: Player): number {
  const F = FREE_WISH;
  const rng = new Rng((w.seed ^ Math.imul(p.id, 2654435761) ^ 0x3f7e) >>> 0);
  const rate = F.base + interest(w, p) * F.perClub + (p.age <= F.youngAge ? F.young : p.age >= F.oldAge ? F.old : 0) + usage(w, p) * F.usage + (rng.next() * 2 - 1) * F.noise;
  const v = lastSalary(w, p) * Math.max(F.range[0], Math.min(F.range[1], rate)) * (1 - F.weekly) ** marketWeeks(w) * (1 - FREE_WORRY.salary * worryOf(w, p));
  return Math.max(MIN_SALARY_ROSTER, Math.round(v / 10) * 10);
}

/** 育成契約の提示を受ける見込み（0〜1） */
export function freeIkuseiChance(w: World, p: Player): number {
  const I = FREE_IKUSEI;
  return Math.max(0, Math.min(I.max, I.base - Math.max(0, overall(p) - I.from) * I.perOverall + (p.age <= I.youngAge ? I.young : 0) - interest(w, p) * I.perClub + worryOf(w, p) * FREE_WORRY.ikusei));
}

/** 他球団が1人に使えるお金。海外から復帰する選手には、FAと同じく、手元に残す分を除いた資金の中で払う */
const moneyFor = (w: World, id: number, c: AiClub, p: Player) => (returneeOf(w, p.id) ? availableFunds(w, id) - POLICIES[c.policy].reserve : Math.min(availableFunds(w, id), payrollRoom(w, id, c)));
/** 他球団が獲れるか（枠・お金・1年の人数） */
function canTake(w: World, id: number, p: Player): boolean {
  const c = w.clubs?.[id];
  return !!c && (w.tryout!.taken?.[id] ?? 0) < FREE_AI_MAX && freeWish(w, p) <= moneyFor(w, id, c, p);
}

/** 関心のある球団を選び直す：力を見誤りながら、今いる主力より上なら関心を持つ */
export function refreshInterest(w: World, rng: Rng): void {
  if (!w.tryout) return;
  const ids = Object.keys(w.clubs ?? {}).map(Number);
  const line = new Map<string, number>();
  const lineOf = (id: number, g: ReturnType<typeof tradeGroup>) => {
    const k = `${id}:${g}`;
    if (!line.has(k)) line.set(k, rosterOf(w, id).filter((x) => tradeGroup(x) === g).map(overall).sort((a, b) => b - a)[Math.round(TOP[g] * FREE_DEPTH) - 1] ?? 0);
    return line.get(k)!;
  };
  // 使えるお金は1回だけ計算する
  const room = new Map(ids.map((id) => [id, Math.min(availableFunds(w, id), payrollRoom(w, id, w.clubs![id]))]));
  const open = ids.filter((id) => (w.tryout!.taken?.[id] ?? 0) < FREE_AI_MAX);
  for (const p of freePlayers(w)) {
    const info = infoOf(w, p);
    const price = freeWish(w, p);
    const g = tradeGroup(p);
    const o = overall(p);
    info.fans = p.injury ? [] : open.filter((id) => price <= (returneeOf(w, p.id) ? moneyFor(w, id, w.clubs![id], p) : room.get(id)!))
      .map((id) => ({ id, gain: o + rng.normal(0, FREE_SCOUT_NOISE * dataWidthFactor(w, id)) - lineOf(id, g) }))
      .filter((x) => x.gain >= FREE_FANS_GAIN).sort((a, b) => b.gain - a.gain).slice(0, FREE_FANS_MAX).map((x) => x.id);
  }
}

/** 画面で発表する出来事をためる */
export function noteMarket(w: World, e: MarketEvent): void {
  ((w.offseason ?? w.season).events ??= []).push(e);
}

/** 他球団が契約する */
function take(w: World, rng: Rng, p: Player, teamId: number): void {
  const t = w.tryout!;
  // 枠がいっぱいなら、いちばん力の落ちる選手を外す
  const roster = rosterOf(w, teamId);
  if (roster.length >= ROSTER_LIMIT) {
    const out = roster.filter((x) => !x.deal && !x.foreign && x.mainPos !== 'C' && !lockedReason(w, x) && x.age >= 24).sort((a, b) => Number(isRecentPick(a)) - Number(isRecentPick(b)) || overall(a) - overall(b))[0];
    if (out) { noteEarlyCut(w, out, teamId); out.teamId = null; out.retired = true; }
  }
  p.salary = freeWish(w, p);
  p.teamId = teamId;
  p.contract = 'roster';
  p.level = 'farm';
  setDeal(w, p, Math.min(2, rng.int(...AI_FA_YEARS.find(([age]) => p.age <= age)![1])));
  t.pool = t.pool.filter((x) => x !== p.id);
  (t.taken ??= {})[teamId] = (t.taken[teamId] ?? 0) + 1;
  noteMove(w, p, teamId, returneeOf(w, p.id) ? '海外リーグから復帰' : '自由契約から入団');
  noteReturn(w, p, teamId);
  ensureNumbers(w);
  const short = w.teams.find((x) => x.id === teamId)!.shortName;
  (t.log ??= []).push(`${fullName(p)}が${short}と契約しました`);
}

/**
 * 自球団の条件に選手が納得したとき、ほかの球団と比べて行き先を決める。
 * mine は自球団の条件への満足度。手を挙げた他球団と、決まった球団を返す
 */
export function settleFree(w: World, rng: Rng, p: Player, mine: number): { bidders: number[]; to: number } {
  const worry = worryOf(w, p);
  const bids = (infoOf(w, p).fans).filter((id) => canTake(w, id, p) && rng.chance(FREE_BID)).map((id) => {
    const t = w.teams.find((x) => x.id === id)!;
    const st = w.season.standings.first[id];
    const pct = st && st.w + st.l > 0 ? winPct(st) : 0.5;
    return { id, s: rng.normal(...FREE_BID_SCORE) + eased((pct - 0.5) * TW.win, worry) + (t.homePref === p.birthPref ? TW.homeBig : 0) + friendScore(w, p, id) + (teamNeed(w, id, tradeGroup(p)) - 1) * FREE_BID_NEED + (returneeOf(w, p.id)?.from === id ? RETURN_HOME : 0) };
  }).sort((a, b) => b.s - a.s);
  const best = bids[0];
  if (best && best.s > mine) {
    take(w, rng, p, best.id);
    return { bidders: bids.map((x) => x.id), to: best.id };
  }
  return { bidders: bids.map((x) => x.id), to: w.userTeamId };
}

/** 1週間ごと：関心を選び直し、自球団と交渉中でない選手の一部が、他球団と契約する */
export function weeklyFree(w: World, rng: Rng, rate = FREE_WEEKLY): void {
  if (!w.tryout) return;
  refreshInterest(w, rng);
  for (const p of freePlayers(w)) {
    if (w.talks?.[p.id]?.status === 'waiting' || !rng.chance(rate)) continue;
    const to = infoOf(w, p).fans.find((id) => canTake(w, id, p));
    if (to == null) continue;
    take(w, rng, p, to);
    if (w.offseason?.date) noteMarket(w, { kind: 'free', playerId: p.id, name: fullName(p), date: w.offseason.date, bidders: [to], to, mine: false });
  }
}
