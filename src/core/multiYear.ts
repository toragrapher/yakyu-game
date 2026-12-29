// 契約更改での複数年契約：選手の考え（単年を強く希望するか）、年数に応じて求める年俸、おすすめ、他球団の契約
import { AI_FA_YEARS } from '../config/deal';
import { FA_DAYS_PER_YEAR } from '../config/fa';
import { MULTI_YEAR } from '../config/multiYear';
import { worthKeeping } from './aiClub';
import { faNeed, hasFaRight } from './fa';
import { availableFunds } from './finance';
import { overall } from './ratings';
import { Rng } from './rng';
import { salaryFor } from './salary';
import { maxRaise, usage } from './offseason/contract';
import type { World } from './season/types';
import type { Player } from './types';

export type TermView = 'short' | 'normal' | 'long';
export const VIEW_LABEL: Record<TermView, string> = { short: '単年契約を強く希望', normal: '長さにはこだわらない', long: '長い契約に前向き' };

/** 契約の長さへの考え：愛着と性格で決まり、選手ごとに少し違う（見るたびに変わらない） */
export function termView(w: World, p: Player): TermView {
  const M = MULTI_YEAR;
  const own = new Rng((w.seed ^ Math.imul(p.id, 2654435761) ^ 0x1d3b) >>> 0).next() * 2 - 1;
  const v = (p.attachment - 50) / 50 + (M.byPersonality[p.personality] ?? 0) + own * M.noise;
  return v <= M.short ? 'short' : v >= M.long ? 'long' : 'normal';
}

/** 来年1年を一軍で過ごすと、FA権を得る選手か */
export const faNext = (p: Player): boolean => !p.foreign && p.contract === 'roster' && !hasFaRight(p) && (p.faDays ?? 0) + FA_DAYS_PER_YEAR >= faNeed(p);
/** これから years 年のうちに FA権を得るか */
const crossesFa = (p: Player, years: number) => !p.foreign && (p.faDays ?? 0) + FA_DAYS_PER_YEAR * (years - 1) >= faNeed(p);

/**
 * years 年契約で求める年俸が、1年契約の希望額の何倍か。
 * 伸び盛りの選手は、先の昇給の分まで求める（年齢ごとのふつうの伸びで見積もり、将来性は使わない）
 */
export function yearFactor(w: World, p: Player, years: number, wish: number): number {
  if (years <= 1) return 1;
  const M = MULTI_YEAR;
  const view = termView(w, p);
  const u = usage(w, p);
  let ov = overall(p);
  let s = wish;
  let total = wish;
  for (let k = 1; k < years; k++) {
    ov += M.growth.find(([age]) => p.age + k <= age)![1];
    const market = salaryFor({ ...p, proYears: p.proYears + k }, ov);
    s = Math.max(s * M.floor, Math.min(market, s * (1 + (maxRaise(s) - 1) * u)));
    total += s;
  }
  const f = Math.max(M.floor, total / years / wish);
  return f * (crossesFa(p, years) ? M.giveUpFa[view] : 1) * (view === 'long' ? M.longDiscount : 1);
}

/** 複数年を受けてもよいと思う割合（単年を望む選手は、条件がよくてもほぼ受けない） */
export const viewChance = (w: World, p: Player, years: number): number => (years <= 1 ? 1 : MULTI_YEAR.accept[termView(w, p)]);

/** 勧める年数と年俸の目安 */
export function suggestTerms(w: World, p: Player, wish: number): { years: number; salary: number } {
  const years = Math.max(2, AI_FA_YEARS.find(([age]) => p.age <= age)![1][1]);
  return { years, salary: Math.round((wish * yearFactor(w, p, years, wish)) / 10) * 10 };
}
/** 来年FA権を得る選手のうち、複数年契約を勧める選手か（力があり、単年を強く望んでいない） */
export const recommended = (w: World, p: Player): boolean => faNext(p) && worthKeeping(p) && termView(w, p) !== 'short';

/** 今の複数年契約が来年で切れて、そのときFA権を持つ選手（延長を提案できる）。year はこれから始まる年 */
export const extendable = (p: Player, year: number): boolean => !p.foreign && !!p.deal && p.deal.until === year && (hasFaRight(p) || faNext(p));

/** 他球団：来年FA権を得る主力と、契約が来年で切れる主力に、複数年契約を持ちかける（決まりは自球団と同じ） */
export function aiMultiYear(w: World, rng: Rng, p: Player, wish: number, year: number): boolean {
  if (!(faNext(p) || extendable(p, year)) || !worthKeeping(p)) return false;
  const years = Math.max(2, rng.int(...AI_FA_YEARS.find(([age]) => p.age <= age)![1]));
  const salary = Math.round((wish * yearFactor(w, p, years, wish)) / 10) * 10;
  if (!rng.chance(MULTI_YEAR.aiOffer * MULTI_YEAR.aiAccept[termView(w, p)]) || (salary > p.salary && salary - p.salary > availableFunds(w, p.teamId!))) return false;
  p.salary = salary;
  // 年度を締めている途中なので、始まる年を直接渡す
  p.deal = { until: year + years - 1 };
  return true;
}
