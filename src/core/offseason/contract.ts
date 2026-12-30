// 契約更改：希望額、提示、合意・決裂
import { MAX_SALARY, MIN_SALARY_IKUSEI, MIN_SALARY_ROSTER } from '../../config/budget';
import { FA_WISH_PREMIUM } from '../../config/fa';
import { BARGAIN, CONTRACT } from '../../config/contract';
import { STAY_PER_YEAR, STAY_PROMISE } from '../../config/negotiation';
import { stayLimit } from '../fa';
import { MULTI_YEAR } from '../../config/multiYear';
import { incentiveWorth } from '../incentive';
import { viewChance, yearFactor } from '../multiYear';
import { termsOnly } from '../negotiation';
import { bargain } from '../bargain';
import type { Rng } from '../rng';
import { salaryFor } from '../salary';
import { seasonScale } from '../season/scale';
import { era, holdPoints, ops } from '../season/stats';
import type { ContractTalk, Terms, World } from '../season/types';
import type { Player } from '../types';

const round10 = (v: number) => Math.round(v / 10) * 10;
const mix = ([a, b]: [number, number], t: number) => a + (b - a) * t;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** その年の成績による倍率（打者は OPS、投手は防御率とセーブ・ホールド） */
function performance(w: World, p: Player): number {
  const s = w.season.stats.first[p.id];
  if (!s) return CONTRACT.noPlayFactor;
  if (p.mainPos === 'P') {
    const ip = s.pitch.outs / 3;
    if (ip < CONTRACT.minIp) return CONTRACT.noPlayFactor;
    const base = 1 + (3.6 - era(s.pitch)) * CONTRACT.eraWeight;
    const relief = (s.pitch.sv + holdPoints(s.pitch) * 0.5) * CONTRACT.reliefWeight;
    return clamp(base + relief, CONTRACT.perfMin, CONTRACT.perfMax);
  }
  if (s.bat.pa < CONTRACT.minPa) return CONTRACT.noPlayFactor;
  return clamp(1 + (ops(s.bat) - 0.7) * CONTRACT.opsWeight, CONTRACT.perfMin, CONTRACT.perfMax);
}

/** その年の一軍の出番の割合（0＝出ていない、1＝主力） */
export function usage(w: World, p: Player): number {
  const s = w.season.stats.first[p.id];
  if (!s) return 0;
  const few = seasonScale(w);
  if (p.mainPos === 'P') {
    const ip = s.pitch.outs / 3;
    return clamp((p.role === 'SP' ? ip / CONTRACT.fullIpStarter : Math.max(ip / CONTRACT.fullIpReliever, s.pitch.g / CONTRACT.fullGamesReliever)) * few, 0, 1);
  }
  return clamp(Math.max(s.bat.pa / CONTRACT.fullPa, s.bat.g / CONTRACT.fullGames) * few, 0, 1);
}

/** 1年で上がる幅の上限（倍）：今の年俸が高い選手ほど小さい */
export function maxRaise(salary: number): number {
  const t = CONTRACT.wishMaxRatio;
  const i = t.findIndex(([v]) => salary <= v);
  if (i <= 0) return i < 0 ? t[t.length - 1][1] : t[0][1];
  const [a, x] = t[i - 1];
  const [b, y] = t[i];
  return x + ((y - x) * Math.log(salary / a)) / Math.log(b / a);
}

/** 希望額（万円）：能力と在籍年数の相場 × その年の成績 × 交渉力。今の年俸から大きく離れない。一軍の出番が少ないほど昇給の幅は小さく、出ていなければ今の年俸まで */
export function computeWish(w: World, p: Player, faRight = false): number {
  if (p.contract === 'ikusei') return MIN_SALARY_IKUSEI;
  const u = usage(w, p);
  const power = bargain(p);
  const market = salaryFor(p) * performance(w, p) * mix(BARGAIN.market, power) * (faRight ? FA_WISH_PREMIUM : 1);
  const lo = p.salary * CONTRACT.wishMinRatio;
  const hi = p.salary * (1 + (maxRaise(p.salary) - 1) * mix(BARGAIN.raise, power) * u) + CONTRACT.wishMaxAdd * u;
  return round10(clamp(market, Math.max(MIN_SALARY_ROSTER, lo), Math.min(MAX_SALARY, hi)));
}

/** 契約更改の途中のセーブ：まだ合意していない選手の希望額を、今の決め方で計算し直す（上がることはない） */
export function refreshWishes(w: World): void {
  const off = w.offseason;
  if (off?.phase !== 'contracts') return;
  for (const c of Object.values(off.contracts)) {
    const p = c.status === 'pending' ? w.players.find((x) => x.id === c.playerId) : undefined;
    if (p) c.wish = Math.min(c.wish, computeWish(w, p, !!off.faInfo?.[p.id]));
  }
}

/** 減額の下限（NPBの減額制限：1億円以下は25%、1億円超は40%まで） */
export function minOffer(current: number): number {
  const rate = current > CONTRACT.bigSalary ? CONTRACT.bigCutLimit : CONTRACT.cutLimit;
  return Math.max(MIN_SALARY_ROSTER, round10(current * (1 - rate)));
}

/** 合意する確率。played は一軍の出番の割合（少ないほど強く出ない）。交渉力の強い選手ほど、安い提示を受けない */
export function acceptChance(p: Player, offer: number, wish: number, played = 1): number {
  const ratio = offer / wish;
  if (ratio >= 1) return 1;
  const power = bargain(p);
  // 実績のある選手は、出番が少ない年でも簡単には折れない
  const use = Math.max(played, power * BARGAIN.playFloor);
  const below = CONTRACT.refuseBelowNoPlay + (mix(CONTRACT.refuseBelow, power) - CONTRACT.refuseBelowNoPlay) * use;
  let c = (ratio - below) / (1 - below) + CONTRACT.noPlayBonus * (1 - use);
  if (p.personality === 'money') c -= CONTRACT.moneyPenalty;
  if (p.personality === 'loyal') c += CONTRACT.loyalBonus;
  c += (p.attachment - 50) * CONTRACT.attachmentWeight;
  return clamp(c, 0, 1);
}

/** 提示する。結果を返す（合意・保留・決裂して退団） */
export function offer(w: World, rng: Rng, talk: ContractTalk, amount: number, faRight = false, extra?: Omit<Terms, 'salary'>): 'agreed' | 'refused' | 'left' {
  const p = w.players.find((x) => x.id === talk.playerId)!;
  const option = talk.status === 'option';
  if (talk.status !== 'pending' && !option) return talk.status === 'agreed' ? 'agreed' : 'left';
  const amt = Math.max(minOffer(talk.current), round10(amount));
  // FA権を持つ選手は、希望どおりの額でも他球団の評価を聞きたがることがある
  // 複数年・契約金・一軍確約を付けると、年俸の見え方も、残ってもよいと思う確率も上がる
  const played = usage(w, p);
  // それ以外の選手の複数年契約は、年数に応じて求める額と比べる
  const value = !extra ? amt : faRight ? talk.wish * (1 + termsOnly(w, p.id, { ...extra, salary: amt }))
    : ((amt + incentiveWorth(extra.incentive)) / yearFactor(w, p, extra.years, talk.wish)) * (1 + (extra.firstTeam ? mix(MULTI_YEAR.promise, 1 - played) : 0));
  let limit = faRight ? Math.min(0.97, stayLimit(p) + (extra ? (extra.years - 1) * STAY_PER_YEAR + (extra.firstTeam ? STAY_PROMISE : 0) : 0)) : 1;
  if (faRight && limit < 0.97) limit += (0.97 - limit) * CONTRACT.noPlayStay * (1 - played);
  if (rng.chance(Math.min(acceptChance(p, value, talk.wish, played), limit) * (extra && !faRight ? viewChance(w, p, extra.years) : 1))) {
    talk.status = 'agreed';
    talk.salary = amt;
    p.salary = amt;
    // 希望より多くもらえれば愛着が上がる
    if (amt >= talk.wish) p.attachment = Math.min(100, p.attachment + CONTRACT.attachmentUp);
    return 'agreed';
  }
  if (option) {
    // 延長の提案を断られても、今の契約はそのまま続く
    talk.status = 'agreed';
    talk.salary = talk.current;
    talk.kept = true;
    return 'refused';
  }
  talk.refused++;
  p.attachment = Math.max(0, p.attachment - CONTRACT.attachmentDown);
  if (talk.refused >= CONTRACT.maxRefusals) {
    talk.status = 'left';
    // FA権があれば退団ではなくFA宣言（この後のFA市場で行き先が決まる）
    if (faRight) return 'left';
    p.teamId = null;
    p.retired = true;
    return 'left';
  }
  return 'refused';
}
