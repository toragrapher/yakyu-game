// トレードの見込み：相手が応じる割合と、どちらに有利か。候補を球団をまたいで探すときの絞り込みもここで行う。
// 相手の選手の本当の力は使わず、画面に見えている能力の幅だけから見積もる（隠れた力がわからないように）
import {
  BALANCE_WORDS, FORECAST_FUNDS_OK, FORECAST_HOPE, FORECAST_TRIALS, NEED_NOTE, STAR_OVERALL, TRADE_ACCEPT, TRADE_CASH_SHARE, TRADE_CASH_STEP, TRADE_CORE_ACCEPT, TRADE_MAX_CASH, TRADE_MAX_PLAYERS, TRADE_POINTS_PER_OKU,
} from '../config/trade';
import { compareSeen } from './candidateSort';
import { nextYear } from './deal';
import type { ScoutReport } from './draft';
import { fullName } from './labels';
import { overall, potentialOverall, rankOf } from './ratings';
import { Rng } from './rng';
import type { World } from './season/types';
import {
  askValue, cashValue, corePlayers, outValue, rivalReport, teamNeed, tooHurt, tooThin, tradeBlocked, tradeClosedWith, TRADE_GROUP_LABEL, tradeGroup, tradeProblem, tradeValue, valueAt, type TradeGroup, type TradePlan,
} from './trade';
import { rosterOf } from './transfer';
import type { Player, Rank } from './types';

/** 幅の中の位置の試し方（いつも同じ。能力4つの平均なので、真ん中に寄る） */
const TRIALS: readonly (readonly [number, number])[][] = (() => {
  const rng = new Rng(20271227);
  const mean = () => (rng.next() + rng.next() + rng.next() + rng.next()) / 4;
  return Array.from({ length: FORECAST_TRIALS }, () => Array.from({ length: TRADE_MAX_PLAYERS }, () => [mean(), mean()] as const));
})();
const at = ([lo, hi]: readonly [number, number], u: number) => lo + (hi - lo) * u;

export interface TradeForecast {
  /** 相手が応じる見込み（0〜1） */
  chance: number;
  /** そのうち、選手と金銭の釣り合いだけで見た割合（相手の資金の都合を除く） */
  terms: number;
  /** 見えている情報だけで、断られるとわかる理由 */
  block: string | null;
  /** 自球団がもらう価値の割合（0.5が対等）。低い見積もり・真ん中・高い見積もり */
  share: [number, number, number];
  /** 判断の助けになる一言 */
  notes: string[];
}

/** 何度も見積もるときに、同じ計算をくり返さないための入れ物（画面を描くたびに作る） */
export class Forecaster {
  private reports = new Map<number, ScoutReport>();
  private needs = new Map<string, number>();
  private cores = new Map<number, Set<number>>();
  private readonly year: number;
  constructor(private readonly w: World) { this.year = nextYear(w); }

  report(p: Player): ScoutReport {
    let r = this.reports.get(p.id);
    if (!r) this.reports.set(p.id, (r = rivalReport(this.w, p)));
    return r;
  }
  need(teamId: number, g: TradeGroup): number {
    const k = `${teamId}${g}`;
    let n = this.needs.get(k);
    if (n == null) this.needs.set(k, (n = teamNeed(this.w, teamId, g)));
    return n;
  }
  private core(teamId: number): Set<number> {
    let c = this.cores.get(teamId);
    if (!c) this.cores.set(teamId, (c = new Set(corePlayers(this.w, teamId).map((p) => p.id))));
    return c;
  }
  /** 見えている幅の中の、ある位置だった場合の価値 */
  private seen(p: Player, now: number, pot: number): number {
    const r = this.report(p);
    const a = at(r.now, now);
    return valueAt(p, a, Math.max(a, at(r.pot, pot)), this.year);
  }

  /** 見込みを出す（選手がそろっていなければ null） */
  look(plan: TradePlan): TradeForecast | null {
    const { w } = this;
    const find = (id: number) => w.players.find((p) => p.id === id);
    const give = plan.give.map(find).filter((p): p is Player => !!p);
    const get = plan.get.map(find).filter((p): p is Player => !!p);
    if (!get.length || (!give.length && !plan.sale)) return null;
    const cash = (plan.cash / 10000) * TRADE_POINTS_PER_OKU;

    // 相手が応じるか：相手の見る価値の比が、求める比に届くか
    const players = give.reduce((s, p) => s + askValue(p, this.need(plan.teamId, tradeGroup(p)), this.year), 0);
    const star = get.find((p) => this.core(plan.teamId).has(p.id));
    const want = star ? TRADE_CORE_ACCEPT : TRADE_ACCEPT;
    // 大型選手かどうかも、見えている幅の真ん中で考える
    const big = !!star || get.some((p) => mid(this.report(p).now) >= STAR_OVERALL);
    let ok = 0;
    let capped = 0;
    const shares: number[] = [];
    const mine = give.map((p) => tradeValue(p, this.year));
    for (const trial of TRIALS) {
      const theirs = get.map((p, i) => this.seen(p, ...trial[i % TRADE_MAX_PLAYERS]));
      const outgo = theirs.reduce((s, v) => s + outValue(v), 0);
      const counted = cashValue(plan.cash, outgo, big);
      if ((players + counted) / outgo >= want) ok++;
      if (counted < cash) capped++;
      // 損得：重荷になる選手（価値がマイナス）は、反対側に足す
      const plus = (list: number[]) => list.reduce((s, v) => s + Math.max(0, v), 0);
      const minus = (list: number[]) => list.reduce((s, v) => s + Math.max(0, -v), 0);
      const got = plus(theirs) + minus(mine) + Math.max(0, -cash);
      const paid = plus(mine) + minus(theirs) + Math.max(0, cash);
      shares.push(got + paid > 0 ? got / (got + paid) : 0.5);
    }
    shares.sort((a, b) => a - b);
    const q = (x: number) => shares[Math.min(shares.length - 1, Math.floor(shares.length * x))];

    const hurt = give.find(tooHurt);
    const thin = tooThin(w, plan.teamId, get, give);
    const block = plan.sale ? null
      : tradeClosedWith(w, plan.teamId) ? '今は話を聞いてもらえません'
        : hurt ? `${fullName(hurt)}は離脱が長く、受け入れてもらえません` : thin ? `相手の${thin}の人数が足りなくなります` : null;

    // 相手の年俸の負担が増えると、資金の足りない球団には断られる。球団ごとの資金は見せない決まりなので、どの球団にも同じ割合をかける
    const pay = (list: Player[]) => list.reduce((s, p) => s + p.salary, 0);
    const burden = plan.sale ? 0 : pay(give) - pay(get) - plan.cash;
    const terms = ok / TRIALS.length;

    const notes: string[] = [];
    if (!plan.sale) {
      if (capped > TRIALS.length / 2) notes.push(`金銭は、もらう選手の価値の${Math.round(TRADE_CASH_SHARE * 100)}%ほどまでしか見てもらえません。残りは、出す選手で釣り合わせる必要があります`);
      if (star) notes.push(`${fullName(star)}は相手の中心選手なので、高い見返りを求められます`);
      for (const g of new Set(give.map(tradeGroup))) {
        const n = this.need(plan.teamId, g);
        if (n >= NEED_NOTE.want) notes.push(`${TRADE_GROUP_LABEL[g]}は相手の補強ポイントなので、高く見てもらえます`);
        else if (n < NEED_NOTE.enough) notes.push(`相手の${TRADE_GROUP_LABEL[g]}は足りているので、低く見られます`);
      }
      if (burden > 0) {
        const more = Math.ceil((plan.cash + burden) / TRADE_CASH_STEP) * TRADE_CASH_STEP;
        notes.push(`相手の年俸の負担が増えるので、資金の足りない球団には断られます${more > 0 && more <= TRADE_MAX_CASH ? `（こちらが${more.toLocaleString()}万円払えば、その心配はなくなります）` : ''}`);
      }
    }
    return { chance: block ? 0 : terms * (burden > 0 ? FORECAST_FUNDS_OK : 1), terms, block, share: [q(0.1), q(0.5), q(0.9)], notes };
  }
}

export const balanceWord = (share: number): string => BALANCE_WORDS.find(([max]) => share <= max)![1];
/** 見込みの言葉（細かすぎる数字は出さず、1割きざみ） */
export function chanceText(c: number): string {
  return c >= 0.95 ? 'ほぼ確実' : c < 0.05 ? 'ほぼない' : `約${Math.max(10, Math.min(90, Math.round(c * 10) * 10))}%`;
}

// ---------- 候補を探す ----------

export type TradeSort = 'now' | 'pot' | 'chance' | 'gain' | 'young' | 'cheap';
export interface TradeSearch {
  /** 球団（null なら全球団） */
  team: number | null;
  name: string;
  group: TradeGroup | 'all';
  /** 年齢・年俸（万円）の上限、今の力・将来性の下のランク（null なら問わない） */
  maxAge: number | null;
  maxSalary: number | null;
  minNow: Rank | null;
  minPot: Rank | null;
  kind: 'all' | 'japan' | 'foreign';
  /** 一軍の選手だけ */
  first: boolean;
  /** 今の「出す選手」と金銭で、見込みのある選手だけ */
  hope: boolean;
  sort: TradeSort;
}
export const emptySearch = (): TradeSearch => ({ team: null, name: '', group: 'all', maxAge: null, maxSalary: null, minNow: null, minPot: null, kind: 'all', first: false, hope: false, sort: 'now' });

const RANKS = 'GFEDCBAS';
const mid = ([a, b]: readonly [number, number]) => (a + b) / 2;
const plain = (s: string) => s.replace(/[\s　・]/g, '');

/** look は、見込みで絞り込み・並べ替えをしたときだけ入る（全球団の分を毎回計算すると重いため） */
export interface TradeHit { p: Player; look?: TradeForecast | null; }
/**
 * 条件に合う選手。mine なら自球団の「出す選手」、そうでなければ他球団の「もらう選手」。
 * 他球団の選手は、見えている幅の真ん中のランクで絞り、画面のランクの幅で並べる
 */
export function searchTrade(w: World, f: TradeSearch, mine: boolean, fc: Forecaster, planWith: (p: Player) => TradePlan | null): TradeHit[] {
  const name = plain(f.name);
  const teams = mine ? [w.userTeamId] : f.team != null ? [f.team] : w.teams.filter((t) => t.id !== w.userTeamId).map((t) => t.id);
  const seen = (p: Player) => (mine ? { now: [overall(p), overall(p)] as const, pot: [potentialOverall(p), potentialOverall(p)] as const } : fc.report(p));
  const reach = (v: number, min: Rank | null) => !min || RANKS.indexOf(rankOf(v)) >= RANKS.indexOf(min);
  const list = teams.flatMap((id) => rosterOf(w, id)).filter((p) =>
    (f.group === 'all' || tradeGroup(p) === f.group)
    && (!name || plain(fullName(p)).includes(name))
    && (f.maxAge == null || p.age <= f.maxAge)
    && (f.maxSalary == null || p.salary <= f.maxSalary)
    && (f.kind === 'all' || (f.kind === 'foreign') === !!p.foreign)
    && (!f.first || p.level === 'first')
    && reach(mid(seen(p).now), f.minNow) && reach(mid(seen(p).pot), f.minPot));
  let hits: TradeHit[] = f.hope || f.sort === 'chance' || f.sort === 'gain' ? list.map((p) => { const plan = tradeBlocked(w, p) ? null : planWith(p); return { p, look: plan ? fc.look(plan) : null }; }) : list.map((p) => ({ p }));
  // 見込みがあっても、自球団の人数や資金の都合で打診できないものは外す
  if (f.hope) hits = hits.filter((x) => (x.look?.chance ?? 0) >= FORECAST_HOPE && !tradeProblem(w, planWith(x.p)!));
  const base = (a: TradeHit, b: TradeHit) => (mine ? overall(b.p) - overall(a.p) : compareSeen(fc.report(a.p), fc.report(b.p)));
  const gain = (x: TradeHit) => (x.look && x.look.chance >= 0.05 ? x.look.share[1] : -1);
  const by: Record<TradeSort, (a: TradeHit, b: TradeHit) => number> = {
    now: () => 0,
    pot: (a, b) => (mine ? RANKS.indexOf(rankOf(potentialOverall(b.p))) - RANKS.indexOf(rankOf(potentialOverall(a.p))) : compareSeen(fc.report(a.p), fc.report(b.p), ['pot', 'now'])),
    chance: (a, b) => (b.look?.chance ?? -1) - (a.look?.chance ?? -1),
    // 成立しないものは下へ。残りは、自球団がもらう価値の割合が高い順
    gain: (a, b) => gain(b) - gain(a),
    young: (a, b) => a.p.age - b.p.age,
    cheap: (a, b) => a.p.salary - b.p.salary,
  };
  return hits.sort((a, b) => by[f.sort](a, b) || base(a, b));
}
