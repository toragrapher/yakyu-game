// 複数年契約と一軍確約：契約の残り、途中で手放すときの支払い、確約を破ったときの代償
import { PROMISE_ATTACHMENT, PROMISE_FINE, PROMISE_TRUST } from '../config/deal';
import { pay } from './finance';
import { fullName } from './labels';
import { moneyLabel } from './money';
import type { World } from './season/types';
import type { Player } from './types';

/** これから始まる（または今の）シーズンの年 */
export const nextYear = (w: World) => (w.offseason ? w.offseason.year + 1 : w.season.year);

/** 契約の残り年数（これから始まる年、または今の年を含む）。複数年契約でなければ0 */
export const dealLeft = (w: World, p: Player) => (p.deal ? Math.max(0, p.deal.until - nextYear(w) + 1) : 0);

/** 契約を結ぶ。years は、これから始まる年（シーズン中なら今の年）を1年目と数える */
export function setDeal(w: World, p: Player, years: number, firstTeam = false): void {
  if (years > 1 || firstTeam) p.deal = { until: nextYear(w) + years - 1, ...(firstTeam ? { firstTeam: true } : {}) };
  else delete p.deal;
}

/** 契約の途中で自由契約にするときに払う額（残りの年の年俸） */
export const buyout = (w: World, p: Player) => p.salary * dealLeft(w, p);

/** 画面に出す契約の説明（例：「2029年まで・一軍確約」）。1年契約で確約もなければ空 */
export function dealLabel(w: World, p: Player): string {
  if (!p.deal || dealLeft(w, p) === 0) return '';
  return [dealLeft(w, p) > 1 ? `${p.deal.until}年まで` : '今季まで', p.deal.firstTeam ? '一軍確約' : ''].filter(Boolean).join('・');
}

/** 一軍に置く約束をしていて、出られる状態の選手か */
export const promised = (p: Player) => !!p.deal?.firstTeam && !p.injury;

/** 確約を破って二軍に落とした（自球団だけ）。違約金を払い、愛着と、ほかの選手からの信用が下がる */
export function breakPromise(w: World, p: Player, date: string): void {
  if (p.teamId !== w.userTeamId || !promised(p)) return;
  const fine = Math.round((p.salary * PROMISE_FINE) / 10) * 10;
  pay(w, `一軍確約の違約金（${fullName(p)}）`, -fine);
  p.attachment = Math.max(0, p.attachment - PROMISE_ATTACHMENT);
  (w.broken ??= []).push(date);
  w.season.news.unshift({ date, text: `【契約】${fullName(p)}との一軍確約を破り、違約金${moneyLabel(fine)}を払いました。ほかの選手との交渉でも、信用が下がります` });
}

/** 信用の低下（この1年に破った回数から）。交渉の満足度から引く */
export function trustLoss(w: World, today: string): number {
  const from = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;
  return (w.broken ?? []).filter((d) => d > from).length * PROMISE_TRUST;
}
