// FA：権利の日数、宣言、入札、移籍と補償（人的補償・プロテクト）
import {
  FA_AI_BID, FA_AI_BIDDERS, FA_AI_WANTS_PLAYER, FA_COMPENSATION, FA_DAYS_PER_YEAR, FA_DECLARE, FA_DECLARE_BY_PERSONALITY, FA_HOME_BID, FA_MAX_SIGN, FA_MIN_OVERALL,
  FA_MIN_RATIO, FA_PROTECT, FA_RANK_A, FA_RANK_B, FA_SCORE, FA_STAY_BY_PERSONALITY, FA_STAY_MAX, FA_STAY_PER_ATTACHMENT, FA_YEARS_AGAIN, FA_YEARS_HIGH_SCHOOL, FA_YEARS_OTHERS,
} from '../config/fa';
import { POLICIES } from '../config/aiClub';
import { clubPay } from './clubs';
import { availableFunds, pay } from './finance';
import { fullName } from './labels';
import { overall } from './ratings';
import { Rng } from './rng';
import type { FaInfo, FaState, World } from './season/types';
import { teamNeed, tradeGroup, tradeState, tradeValue } from './trade';
import { rosterOf, transferPlayers } from './transfer';
import type { Player } from './types';

const need = (p: Player) => (p.career === 'highSchool' ? FA_YEARS_HIGH_SCHOOL : FA_YEARS_OTHERS) * FA_DAYS_PER_YEAR;
export const hasFaRight = (p: Player) => !p.foreign && p.contract === 'roster' && (p.faDays ?? 0) >= need(p);
/** 権利を得るまでの、あと何年ぶんか（画面用。小数1桁） */
export const faYearsLeft = (p: Player) => Math.max(0, Math.ceil(((need(p) - (p.faDays ?? 0)) / FA_DAYS_PER_YEAR) * 10) / 10);

/** 日数の記録がない選手（最初からいる選手・古いセーブ）は、在籍年数と力から見積もる */
function estimate(p: Player): number {
  const years = Math.max(0, p.proYears - (p.career === 'highSchool' ? 3 : 1)) * Math.max(0, Math.min(1, (overall(p) - 52) / 16));
  const days = Math.round(years * FA_DAYS_PER_YEAR);
  // もう権利のある年数の選手は、前に行使したか残留したと考え、これから数年に分けて権利を得る
  return days >= need(p) ? need(p) - (p.id % FA_YEARS_AGAIN) * FA_DAYS_PER_YEAR : days;
}

/** 年度を締めるとき：今年の一軍登録日数を足す（1年の上限まで） */
export function addFaDays(w: World): void {
  for (const p of w.players) {
    if (p.retired || p.teamId == null || p.foreign) continue;
    if (p.faDays == null) p.faDays = estimate(p);
    p.faDays += Math.min(FA_DAYS_PER_YEAR, Math.max(0, p.firstTeamDays - (p.faMark ?? 0)));
    p.faMark = p.firstTeamDays;
  }
}

/** FA権を持つ選手の、今の年俸と補償のランクを記録する（年俸を更新する前に呼ぶ） */
export function recordFaInfo(w: World, skip: Set<number>): Record<number, FaInfo> {
  const out: Record<number, FaInfo> = {};
  for (const t of w.teams) {
    const sorted = rosterOf(w, t.id).filter((p) => !p.foreign).sort((a, b) => b.salary - a.salary);
    sorted.forEach((p, i) => {
      if (skip.has(p.id) || !hasFaRight(p)) return;
      out[p.id] = { from: t.id, salary: p.salary, rank: i < FA_RANK_A ? 'A' : i < FA_RANK_B ? 'B' : 'C', again: (p.faCount ?? 0) > 0 };
    });
  }
  return out;
}

/** 引き留めの提示に応じる確率の上限（FA権を持つ選手は、希望どおりでも他球団の評価を聞きたがることがある） */
export function stayLimit(p: Player): number {
  return Math.max(0.15, Math.min(0.95, FA_STAY_MAX + (FA_STAY_BY_PERSONALITY[p.personality] ?? 0) + (p.attachment - 50) * FA_STAY_PER_ATTACHMENT));
}

/** 補償の金額（万円）：[金銭だけ, 選手＋金銭] */
export function compensation(info: FaInfo): [number, number] {
  const c = (info.again ? FA_COMPENSATION.again : FA_COMPENSATION.first)[info.rank];
  return [Math.round((info.salary * c[0]) / 10) * 10, Math.round((info.salary * c[1]) / 10) * 10];
}

const pById = (w: World, id: number) => w.players.find((p) => p.id === id)!;
const userIn = (w: World) => w.teams.some((t) => t.id === w.userTeamId);

/** FA市場を開く：自球団から宣言した選手と、AI球団の宣言する選手 */
export function openFa(w: World, rng: Rng, declared: number[]): void {
  const off = w.offseason!;
  const info = off.faInfo ?? {};
  const list: FaState['list'] = declared.map((id) => ({ playerId: id, wish: off.contracts[id].wish, status: 'open', to: null, salary: null }));
  for (const [key, x] of Object.entries(info)) {
    const p = pById(w, Number(key));
    if (!p || x.from === w.userTeamId || p.retired || p.teamId !== x.from || overall(p) < FA_MIN_OVERALL) continue;
    if (rng.chance(FA_DECLARE + (FA_DECLARE_BY_PERSONALITY[p.personality] ?? 0))) list.push({ playerId: p.id, wish: p.salary, status: 'open', to: null, salary: null });
  }
  list.sort((a, b) => overall(pById(w, b.playerId)) - overall(pById(w, a.playerId)));
  off.fa = { phase: 'bid', list, offers: {}, due: [], log: [] };
}

/** 獲得するときに必要なお金：年俸と、払うかもしれない補償金の多いほう */
export function faCost(w: World, playerId: number, amount: number): number {
  const info = w.offseason!.faInfo![playerId];
  return amount + (info.from === w.userTeamId ? 0 : compensation(info)[0]);
}

/** 自球団が条件を出す（0 なら取り消し） */
export function setFaOffer(w: World, playerId: number, amount: number): string | null {
  const fa = w.offseason?.fa;
  const x = fa?.list.find((y) => y.playerId === playerId);
  if (!fa || fa.phase !== 'bid' || !x) return '今は交渉できません';
  if (amount <= 0) {
    delete fa.offers[playerId];
    return null;
  }
  const others = Object.entries(fa.offers).filter(([id]) => Number(id) !== playerId);
  const info = w.offseason!.faInfo!;
  const outside = [...others.map(([id]) => Number(id)), playerId].filter((id) => info[id].from !== w.userTeamId);
  if (outside.length > FA_MAX_SIGN) return `他球団の選手に条件を出せるのは、1年に${FA_MAX_SIGN}人までです`;
  if (amount < x.wish * FA_MIN_RATIO) return `希望額の${FA_MIN_RATIO * 100}%より低い条件では、話を聞いてもらえません`;
  // 自球団から宣言した選手の年俸は、市場にいる間も年俸総額に入っているので、増える分だけを見る
  const total = [...others.map(([id, a]) => [Number(id), a] as const), [playerId, amount] as const]
    .reduce((s, [id, a]) => s + faCost(w, id, a) - (info[id].from === w.userTeamId ? pById(w, id).salary : 0), 0);
  if (total > availableFunds(w)) return '使える資金が足りません（年俸と補償金の分が必要です）';
  fa.offers[playerId] = Math.round(amount / 10) * 10;
  return null;
}

/** 選手から見た、その球団の点数 */
function score(w: World, rng: Rng, p: Player, info: FaInfo, teamId: number, ratio: number): number {
  const t = w.teams.find((x) => x.id === teamId)!;
  let s = p.personality === 'money' ? 1 + (ratio - 1) * FA_SCORE.moneyWeight : ratio;
  if (teamId === info.from) s += p.personality === 'loyal' ? FA_SCORE.homeLoyal : FA_SCORE.home;
  if (t.homePref === p.birthPref) s += p.personality === 'local' ? FA_SCORE.localLover : FA_SCORE.local;
  const st = w.season.standings.first[teamId];
  const pct = st && st.w + st.l > 0 ? st.w / (st.w + st.l) : 0.5;
  s += (pct - 0.5) * 2 * (p.personality === 'ambitious' ? FA_SCORE.winnerAmbitious : FA_SCORE.winner);
  return s + rng.normal(0, FA_SCORE.noise);
}

/** 人的補償の対象にならない選手（助っ人・育成・この冬に入った新人・FAで動いた選手） */
function compPool(w: World, teamId: number): Player[] {
  const rookies = new Set((w.draft?.picks ?? []).map((x) => x.playerId));
  const fa = new Set(w.offseason?.fa?.list.map((x) => x.playerId) ?? []);
  return rosterOf(w, teamId).filter((p) => !p.foreign && !rookies.has(p.id) && !fa.has(p.id));
}

/** 自動のプロテクト：価値の高い順に28人 */
export const autoProtect = (w: World, teamId: number) => compPool(w, teamId).sort((a, b) => tradeValue(b) - tradeValue(a)).slice(0, FA_PROTECT).map((p) => p.id);
/** プロテクトの対象（自球団の画面用） */
export const protectCandidates = (w: World) => compPool(w, w.userTeamId).sort((a, b) => tradeValue(b) - tradeValue(a));

/** プロテクトの外の選手 */
export function unprotected(w: World, teamId: number): Player[] {
  const fa = w.offseason!.fa!;
  const keep = new Set(teamId === w.userTeamId ? (fa.protect ?? []) : autoProtect(w, teamId));
  return compPool(w, teamId).filter((p) => !keep.has(p.id)).sort((a, b) => tradeValue(b) - tradeValue(a));
}

const dateOf = (w: World) => w.season.postseason?.date ?? '';
function move(w: World, p: Player, to: number): void {
  transferPlayers(w, [{ player: p, to }], dateOf(w));
  tradeState(w).moved.push(p.id);
}

/** 回答を受ける：全員の行き先を決める */
export function resolveFa(w: World, rng: Rng): void {
  const off = w.offseason!;
  const fa = off.fa!;
  if (fa.phase !== 'bid') return;
  const short = (id: number) => w.teams.find((t) => t.id === id)!.shortName;
  const signed: Record<number, number> = {};
  for (const x of fa.list) {
    const p = pById(w, x.playerId);
    const info = off.faInfo![p.id];
    const bids: { teamId: number; amount: number }[] = [];
    if (fa.offers[p.id]) bids.push({ teamId: w.userTeamId, amount: fa.offers[p.id] });
    // 元の球団：今の年俸からの上がる分を払えれば、残留の条件を出す
    const homeBid = x.wish * (FA_HOME_BID[0] + rng.next() * (FA_HOME_BID[1] - FA_HOME_BID[0]));
    if (info.from !== w.userTeamId && availableFunds(w, info.from) >= homeBid - p.salary) bids.push({ teamId: info.from, amount: homeBid });
    const want = w.teams
      .filter((t) => t.id !== w.userTeamId && t.id !== info.from && (signed[t.id] ?? 0) < FA_MAX_SIGN && availableFunds(w, t.id) >= faCost(w, p.id, x.wish * FA_AI_BID[1]))
      .map((t) => ({ t, v: teamNeed(w, t.id, tradeGroup(p)) + (w.clubs?.[t.id] ? POLICIES[w.clubs[t.id].policy].fa : 0) + rng.normal(0, 0.1) }))
      .sort((a, b) => b.v - a.v)
      .slice(0, rng.int(info.from === w.userTeamId ? 1 : 0, FA_AI_BIDDERS));
    for (const { t } of want) bids.push({ teamId: t.id, amount: x.wish * (FA_AI_BID[0] + rng.next() * (FA_AI_BID[1] - FA_AI_BID[0])) });
    const best = bids.filter((b) => b.amount >= x.wish * FA_MIN_RATIO).map((b) => ({ ...b, s: score(w, rng, p, info, b.teamId, b.amount / x.wish) })).sort((a, b) => b.s - a.s)[0];
    p.faDays = (p.faDays ?? 0) >= need(p) ? need(p) - FA_YEARS_AGAIN * FA_DAYS_PER_YEAR : p.faDays;
    p.faCount = (p.faCount ?? 0) + 1;
    x.status = 'signed';
    if (!best) {
      // どこからも条件が出なかった選手は自由契約（合同トライアウトの候補になる）
      p.teamId = null;
      p.retired = true;
      (off.cutIds ??= []).push(p.id);
      fa.log.push(`${fullName(p)}は所属先が決まらず、自由契約になりました`);
      continue;
    }
    x.to = best.teamId;
    x.salary = Math.round(best.amount / 10) * 10;
    p.salary = x.salary;
    if (best.teamId === info.from) {
      fa.log.push(`${fullName(p)}は${short(info.from)}に残留しました`);
      continue;
    }
    signed[best.teamId] = (signed[best.teamId] ?? 0) + 1;
    move(w, p, best.teamId);
    fa.log.push(`${fullName(p)}が${short(info.from)}から${short(best.teamId)}へ移籍しました`);
    if (info.from === w.userTeamId || best.teamId === w.userTeamId) w.season.news.unshift({ date: dateOf(w), text: `【FA】${fullName(p)}が${short(info.from)}から${short(best.teamId)}へ移籍しました` });
    if (info.rank !== 'C') fa.due.push({ playerId: p.id, from: info.from, to: best.teamId });
  }
  // AI球団どうしの補償は自動
  fa.due = fa.due.filter((d) => {
    if (d.from === w.userTeamId || d.to === w.userTeamId) return true;
    takeCompensation(w, d, aiCompChoice(w, d.to));
    return false;
  });
  fa.phase = fa.due.length ? 'comp' : 'done';
  if (fa.due.some((d) => d.to === w.userTeamId)) fa.protect = autoProtect(w, w.userTeamId);
}

/** AI球団が人的補償で選ぶ選手（よい選手がいなければ金銭だけ） */
function aiCompChoice(w: World, to: number): number | null {
  const best = unprotected(w, to)[0];
  return best && tradeValue(best) >= FA_AI_WANTS_PLAYER ? best.id : null;
}

/** 補償を行う（playerId が null なら金銭だけ） */
function takeCompensation(w: World, d: { playerId: number; from: number; to: number }, playerId: number | null): void {
  const off = w.offseason!;
  const [moneyOnly, withPlayer] = compensation(off.faInfo![d.playerId]);
  const money = playerId == null ? moneyOnly : withPlayer;
  const star = fullName(pById(w, d.playerId));
  if (d.from === w.userTeamId) pay(w, `FAの補償金（${star}）`, money);
  if (d.to === w.userTeamId) pay(w, `FAの補償金（${star}）`, -money);
  clubPay(w, d.from, 'market', money);
  clubPay(w, d.to, 'market', -money);
  if (playerId != null) {
    const p = pById(w, playerId);
    move(w, p, d.from);
    off.fa!.log.push(`${star}の人的補償で、${fullName(p)}が${w.teams.find((t) => t.id === d.from)!.shortName}へ移籍しました`);
    if (d.from === w.userTeamId || d.to === w.userTeamId) w.season.news.unshift({ date: dateOf(w), text: `【FA】${star}の人的補償で、${fullName(p)}が移籍しました` });
  }
}

const finishDue = (fa: FaState, d: FaState['due'][number]) => {
  fa.due = fa.due.filter((x) => x !== d);
  if (!fa.due.length) fa.phase = 'done';
};

/** 自球団から出た選手の補償を受け取る（playerId が null なら金銭だけ） */
export function receiveCompensation(w: World, faPlayerId: number, playerId: number | null): string | null {
  const fa = w.offseason!.fa!;
  const d = fa.due.find((x) => x.playerId === faPlayerId && x.from === w.userTeamId);
  if (!d) return '補償は終わっています';
  if (playerId != null && !unprotected(w, d.to).some((p) => p.id === playerId)) return 'プロテクトされている選手です';
  takeCompensation(w, d, playerId);
  finishDue(fa, d);
  return null;
}

/** プロテクトを切り替える（自球団） */
export function toggleProtect(w: World, id: number): string | null {
  const fa = w.offseason!.fa!;
  const cur = (fa.protect ??= []);
  if (cur.includes(id)) cur.splice(cur.indexOf(id), 1);
  else if (cur.length >= FA_PROTECT) return `プロテクトは${FA_PROTECT}人までです`;
  else cur.push(id);
  return null;
}

/** プロテクトを決めて、相手球団の補償の選択を受ける */
export function submitProtect(w: World): string | null {
  const fa = w.offseason!.fa!;
  const max = Math.min(FA_PROTECT, protectCandidates(w).length);
  if ((fa.protect?.length ?? 0) < max) return `プロテクトする選手を${max}人選んでください（今${fa.protect?.length ?? 0}人）`;
  for (const d of fa.due.filter((x) => x.to === w.userTeamId)) {
    takeCompensation(w, d, aiCompChoice(w, d.to));
    finishDue(fa, d);
  }
  return null;
}

/** FAの段階を終えられるか */
export function faPending(w: World): string | null {
  const fa = w.offseason?.fa;
  if (!fa || fa.phase === 'done' || !userIn(w)) return null;
  return fa.phase === 'bid' ? 'まだ、選手の回答を受けていません' : 'FAの補償が残っています';
}
