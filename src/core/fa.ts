// FA：権利の日数、宣言、入札、移籍と補償（人的補償・プロテクト）
import {
  FA_AI_BID, FA_AI_BIDDERS, FA_AI_WANTS_PLAYER, FA_COMPENSATION, FA_DAYS_PER_YEAR, FA_DECLARE, FA_DECLARE_BY_PERSONALITY, FA_HOME_BID, FA_MAX_SIGN, FA_MIN_OVERALL,
  FA_MIN_RATIO, FA_PROTECT, FA_RANK_A, FA_RANK_B, FA_SCORE, FA_STAY_BY_PERSONALITY, FA_STAY_MAX, FA_STAY_PER_ATTACHMENT, FA_YEARS_AGAIN, FA_YEARS_HIGH_SCHOOL, FA_YEARS_OTHERS,
} from '../config/fa';
import { AI_FA_YEARS } from '../config/deal';
import { FA_WEEKLY_SETTLE } from '../config/negotiation';
import { setDeal } from './deal';
import { todayOf } from './draft';
import { POLICIES } from '../config/aiClub';
import { minOffer } from './offseason/contract';
import { worthKeeping } from './aiClub';
import { AI_INCENTIVE } from '../config/relations';
import { incentiveKinds, setIncentive } from './incentive';
import { clubPay } from './clubs';
import { autoBonus } from './negotiation';
import { availableFunds, pay } from './finance';
import { noteMarket } from './freeAgents';
import { friendScore } from './honors';
import { fullName } from './labels';
import { moneyLabel } from './money';
import { overall } from './ratings';
import { Rng } from './rng';
import type { FaInfo, FaState, World } from './season/types';
import { FREE_DEPTH, FREE_FANS_GAIN, FREE_SCOUT_NOISE } from '../config/freeAgents';
import { dataWidthFactor } from './facilities';
import { teamNeed, TOP, tradeGroup, tradeState, tradeValue } from './trade';
import { rosterOf, transferPlayers } from './transfer';
import type { Player } from './types';

/** FA権に必要な日数 */
export const faNeed = (p: Player) => (p.career === 'highSchool' ? FA_YEARS_HIGH_SCHOOL : FA_YEARS_OTHERS) * FA_DAYS_PER_YEAR;
export const hasFaRight = (p: Player) => !p.foreign && p.contract === 'roster' && (p.faDays ?? 0) >= faNeed(p);
/** 権利を得るまでの、あと何年ぶんか（画面用。小数1桁） */
export const faYearsLeft = (p: Player) => Math.max(0, Math.ceil(((faNeed(p) - (p.faDays ?? 0)) / FA_DAYS_PER_YEAR) * 10) / 10);

/** 日数の記録がない選手（最初からいる選手・古いセーブ）は、在籍年数と力から見積もる */
function estimate(p: Player): number {
  const years = Math.max(0, p.proYears - (p.career === 'highSchool' ? 3 : 1)) * Math.max(0, Math.min(1, (overall(p) - 52) / 16));
  const days = Math.round(years * FA_DAYS_PER_YEAR);
  // もう権利のある年数の選手は、前に行使したか残留したと考え、これから数年に分けて権利を得る
  return days >= faNeed(p) ? faNeed(p) - (p.id % FA_YEARS_AGAIN) * FA_DAYS_PER_YEAR : days;
}

/** FA権を持つ全員がFA交渉に出る決まりが、この年の冬から始まっているか（準備の年を1年おく） */
export const allGoToFa = (w: World, year = w.offseason?.year ?? w.season.year): boolean => w.faFrom != null && year >= w.faFrom;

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
      // 複数年契約の途中は、FAを宣言しない
      if (skip.has(p.id) || p.deal || !hasFaRight(p)) return;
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
  const all = allGoToFa(w);
  const list: FaState['list'] = declared.map((id) => ({ playerId: id, wish: off.contracts[id].wish, status: 'open', to: null, salary: null }));
  for (const [key, x] of Object.entries(info)) {
    const p = pById(w, Number(key));
    if (!p || x.from === w.userTeamId || p.retired || p.teamId !== x.from || (!all && overall(p) < FA_MIN_OVERALL)) continue;
    if (all || rng.chance(FA_DECLARE + (FA_DECLARE_BY_PERSONALITY[p.personality] ?? 0))) list.push({ playerId: p.id, wish: p.salary, status: 'open', to: null, salary: null });
  }
  list.sort((a, b) => overall(pById(w, b.playerId)) - overall(pById(w, a.playerId)));
  off.fa = { phase: 'bid', list, due: [], log: [] };
}

/** 獲得するときに必要なお金：年俸と、払うかもしれない補償金の多いほう */
export function faCost(w: World, playerId: number, amount: number): number {
  const info = w.offseason!.faInfo![playerId];
  return amount + (info.from === w.userTeamId ? 0 : compensation(info)[0]);
}

/** 選手から見た、その球団の点数 */
function score(w: World, rng: Rng, p: Player, info: FaInfo, teamId: number, ratio: number): number {
  const t = w.teams.find((x) => x.id === teamId)!;
  let s = p.personality === 'money' ? 1 + (ratio - 1) * FA_SCORE.moneyWeight : ratio;
  if (teamId === info.from) s += p.personality === 'loyal' ? FA_SCORE.homeLoyal : FA_SCORE.home;
  if (t.homePref === p.birthPref) s += p.personality === 'local' ? FA_SCORE.localLover : FA_SCORE.local;
  // 元の球団の選手どうしの交流は、上の「元の球団への思い」に含める
  if (teamId !== info.from) s += friendScore(w, p, teamId);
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

const dateOf = todayOf;
function move(w: World, p: Player, to: number): void {
  transferPlayers(w, [{ player: p, to }], dateOf(w), 'FA');
  tradeState(w).moved.push(p.id);
}

/**
 * 1人の行き先を決める。mine は自球団の条件の良さ（希望どおりで1）、mineSalary はその年俸。
 * 自球団が条件を出していなければ、ほかの球団（元の球団を含む）だけで決まる。決まった球団を返す
 */
export function settleFa(w: World, rng: Rng, playerId: number, mine: number | null = null, mineSalary = 0, final = true): number | null {
  const bidders: number[] = [];
  const to = decideFa(w, rng, playerId, mine, mineSalary, bidders, final);
  // 期間の途中：まだだれも手を挙げていない自球団の選手は、決めずに待つ
  if (to === undefined) return null;
  const from = w.offseason!.faInfo![playerId].from;
  noteMarket(w, { kind: 'fa', playerId, name: fullName(pById(w, playerId)), date: dateOf(w), bidders, to, mine: mine != null || from === w.userTeamId, ...(to == null ? { message: '所属先が決まらず、自由契約になりました' } : to === from ? { message: '残留しました' } : {}) });
  return to;
}

/** その球団の戦力になるか（力を少し見誤る。自由契約の選手への関心と同じ見方） */
function helps(w: World, rng: Rng, teamId: number, p: Player): boolean {
  const g = tradeGroup(p);
  const line = rosterOf(w, teamId).filter((x) => tradeGroup(x) === g).map(overall).sort((a, b) => b - a)[Math.round(TOP[g] * FREE_DEPTH) - 1] ?? 0;
  return overall(p) + rng.normal(0, FREE_SCOUT_NOISE * dataWidthFactor(w, teamId)) - line >= FREE_FANS_GAIN;
}

/** 自球団からFAになって、まだ条件を出していない選手 */
export const unoffered = (w: World): number[] => {
  const off = w.offseason;
  if (off?.phase !== 'fa' || off.fa?.phase !== 'bid') return [];
  return off.fa.list.filter((x) => x.status === 'open' && off.faInfo![x.playerId].from === w.userTeamId && !w.talks?.[x.playerId]).map((x) => x.playerId);
};

/** settleFa の中身（bidders に、条件を出した球団を入れる） */
function decideFa(w: World, rng: Rng, playerId: number, mine: number | null = null, mineSalary = 0, bidders: number[] = [], final = true): number | null | undefined {
  const off = w.offseason!;
  const fa = off.fa!;
  const x = fa.list.find((y) => y.playerId === playerId)!;
  const short = (id: number) => w.teams.find((t) => t.id === id)!.shortName;
  const signed = (id: number) => fa.list.filter((y) => y.to === id && off.faInfo![y.playerId].from !== id).length;
  const p = pById(w, x.playerId);
  const info = off.faInfo![p.id];
  const bids: { teamId: number; amount: number; ratio: number }[] = [];
  const bid = (teamId: number, amount: number) => bids.push({ teamId, amount, ratio: amount / x.wish });
  if (mine != null) bids.push({ teamId: w.userTeamId, amount: mineSalary, ratio: mine });
  // 元の球団：今の年俸からの上がる分を払えれば、残留の条件を出す
  const homeBid = x.wish * (FA_HOME_BID[0] + rng.next() * (FA_HOME_BID[1] - FA_HOME_BID[0]));
  if (info.from !== w.userTeamId && availableFunds(w, info.from) >= homeBid - p.salary) bid(info.from, homeBid);
  // 手を挙げるのは、主力や控えとして役立つと見た球団だけ
  const want = w.teams
    .filter((t) => t.id !== w.userTeamId && t.id !== info.from && signed(t.id) < FA_MAX_SIGN && helps(w, rng, t.id, p) && availableFunds(w, t.id) >= faCost(w, p.id, x.wish * FA_AI_BID[1]))
    .map((t) => ({ t, v: teamNeed(w, t.id, tradeGroup(p)) + (w.clubs?.[t.id] ? POLICIES[w.clubs[t.id].policy].fa : 0) + rng.normal(0, 0.1) }))
    .sort((a, b) => b.v - a.v)
    .slice(0, rng.int(info.from === w.userTeamId ? 1 : 0, FA_AI_BIDDERS));
  for (const { t } of want) bid(t.id, x.wish * (FA_AI_BID[0] + rng.next() * (FA_AI_BID[1] - FA_AI_BID[0])));
  const best = bids.filter((b) => b.ratio >= FA_MIN_RATIO).map((b) => ({ ...b, s: score(w, rng, p, info, b.teamId, b.ratio) })).sort((a, b) => b.s - a.s)[0];
  const talk = w.talks?.[p.id];
  if (!best && info.from === w.userTeamId && mine == null) {
    if (!final) return undefined;
    // ほかに手を挙げる球団がなければ、「条件しだい」と答えていた選手は、最後に出した条件で残る
    if (talk?.status === 'counter' && talk.terms.salary + talk.terms.bonus - p.salary <= availableFunds(w)) {
      const t = talk.terms;
      Object.assign(talk, { status: 'signed', to: w.userTeamId, hold: 0, closed: dateOf(w), message: `ほかに手を挙げる球団がなく、最後の条件で残ることを決めました（年俸${moneyLabel(t.salary)}・${t.years}年）` });
      p.salary = t.salary;
      setDeal(w, p, t.years, t.firstTeam);
      setIncentive(w, p, t.incentive, t.years);
      if (t.bonus) pay(w, `契約金（${fullName(p)}）`, -t.bonus);
      p.faDays = faNeed(p) - FA_YEARS_AGAIN * FA_DAYS_PER_YEAR;
      p.faCount = (p.faCount ?? 0) + 1;
      Object.assign(x, { status: 'signed', to: w.userTeamId, salary: t.salary });
      fa.log.push(`${fullName(p)}は${short(info.from)}に残留しました`);
      w.season.news.unshift({ date: dateOf(w), text: `【交渉】${fullName(p)}：${talk.message}` });
      bidders.push(w.userTeamId);
      return w.userTeamId;
    }
  }
  p.faDays = (p.faDays ?? 0) >= faNeed(p) ? faNeed(p) - FA_YEARS_AGAIN * FA_DAYS_PER_YEAR : p.faDays;
  p.faCount = (p.faCount ?? 0) + 1;
  x.status = 'signed';
  bidders.push(...new Set(bids.map((b) => b.teamId)));
  if (!best && info.from !== w.userTeamId && worthKeeping(p)) {
    // 手を挙げる球団がなくても、力のある選手は、元の球団が年俸を抑えて引き留める
    p.salary = minOffer(p.salary);
    x.to = info.from;
    x.salary = p.salary;
    fa.log.push(`${fullName(p)}は${short(info.from)}に残留しました`);
    return info.from;
  }
  if (!best) {
    // どこからも条件が出なかった選手は自由契約（合同トライアウトの候補になる）
    p.teamId = null;
    p.retired = true;
    (off.cutIds ??= []).push(p.id);
    if (info.from === w.userTeamId) (off.ownCut ??= []).push(p.id);
    fa.log.push(`${fullName(p)}は所属先が決まらず、自由契約になりました`);
    return null;
  }
  x.to = best.teamId;
  x.salary = Math.round(best.amount / 10) * 10;
  p.salary = x.salary;
  // 他球団も複数年契約を結ぶ（自球団の契約は、交渉の側で決めた年数にする）
  if (best.teamId !== w.userTeamId) {
    const years = rng.int(...AI_FA_YEARS.find(([age]) => p.age <= age)![1]);
    setDeal(w, p, years);
    if (best.teamId !== info.from) clubPay(w, best.teamId, 'market', -autoBonus('fa', p.salary));
    // 他球団も、年俸を少し抑えて出来高を付けることがある
    if (rng.chance(AI_INCENTIVE.chance)) {
      p.salary = x.salary = Math.round((p.salary * (1 - AI_INCENTIVE.discount)) / 10) * 10;
      setIncentive(w, p, { kind: rng.pick(incentiveKinds(p).filter((k) => k !== 'title')), amount: Math.round((p.salary * AI_INCENTIVE.rate) / 100) * 100 }, years);
    }
  }
  if (best.teamId === info.from) {
    fa.log.push(`${fullName(p)}は${short(info.from)}に残留しました`);
    return best.teamId;
  }
  move(w, p, best.teamId);
  fa.log.push(`${fullName(p)}が${short(info.from)}から${short(best.teamId)}へ移籍しました`);
  if (info.from === w.userTeamId || best.teamId === w.userTeamId) w.season.news.unshift({ date: dateOf(w), text: `【FA】${fullName(p)}が${short(info.from)}から${short(best.teamId)}へ移籍しました` });
  if (info.rank !== 'C') fa.due.push({ playerId: p.id, from: info.from, to: best.teamId });
  return best.teamId;
}

/** 1週間ごと：自球団と交渉中でない選手の一部が、行き先を決める */
export function weeklyFa(w: World, rng: Rng): void {
  const fa = w.offseason?.fa;
  if (!fa || fa.phase !== 'bid') return;
  for (const x of fa.list) if (x.status === 'open' && w.talks?.[x.playerId]?.status !== 'waiting' && rng.chance(FA_WEEKLY_SETTLE)) settleFa(w, rng, x.playerId, null, 0, false);
}

/** FAの期間の終わり：残っている全員の行き先を決め、補償に進む */
export function resolveFa(w: World, rng: Rng): void {
  const fa = w.offseason!.fa!;
  if (fa.phase !== 'bid') return;
  for (const x of fa.list) if (x.status === 'open') settleFa(w, rng, x.playerId);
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
  return fa.phase === 'bid' ? 'FAの期間が終わっていません' : 'FAの補償が残っています';
}
