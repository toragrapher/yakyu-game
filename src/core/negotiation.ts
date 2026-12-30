// 助っ人・FAとの契約交渉：相手の希望、希望の見え方、条件の提示と回答
import { DEAL_MAX_YEARS } from '../config/deal';
import { AI_FA_YEARS } from '../config/deal';
import { FA_MAX_SIGN, FA_MIN_RATIO } from '../config/fa';
import { FOREIGN_BONUS_RATE, SIGNING_DEADLINE } from '../config/foreign';
import { ROSTER_LIMIT } from '../config/league';
import {
  COUNTER, FA_BONUS_RATE, FA_WISH, FOREIGN_WISH, GIVE_UP, KNOW, KNOW_HIGH, KNOW_MID, MAX_TRIES, PRIORITY_LABEL, REPLY_DAYS, REPLY_NOISE, TERM_WEIGHTS as TW, WISH_WIDTH, type Priority,
} from '../config/negotiation';
import { OFF_CALENDAR, OFF_MARKET_END } from '../config/calendar';
import { phaseDate } from './calendar';
import { setDeal, trustLoss } from './deal';
import { termView } from './multiYear';
import { INCENTIVE_MAX } from '../config/relations';
import { incentiveWorth, setIncentive } from './incentive';
import { todayOf } from './draft';
import { compensation, settleFa } from './fa';
import { WARY_SALARY, WARY_SCORE } from '../config/newClub';
import { wariness } from './newClub';
import { RETURN_HOME } from '../config/overseas';
import { noteReturn, returneeOf } from './overseas';
import { eased, freeIkuseiChance, freeWish, interest, isOwnCut, noteMarket, settleFree, worryOf } from './freeAgents';
import { signTryout } from './tryout';
import { MIN_SALARY_IKUSEI, MIN_SALARY_ROSTER } from '../config/budget';
import { FREE_PROMISE, FREE_UNPOPULAR, FREE_WORRY, FREE_YEARS } from '../config/freeAgents';
import { facilityLevel } from './facilities';
import { availableFunds, pay } from './finance';
import { joinForeign, marketClosed } from './foreign';
import { friendScore } from './honors';
import { fullName } from './labels';
import { moneyLabel } from './money';
import { Rng } from './rng';
import { roomProblem } from './room';
import { addDays } from './season/dates';
import { winPct } from './season/standings';
import type { ReplyMark, Talk, Terms, World } from './season/types';
import { rosterOf } from './transfer';
import type { Player } from './types';

export type TalkKind = 'foreign' | 'fa' | 'free' | 'stay';
export interface Wish extends Terms { priority: Priority }

const team = (w: World) => w.teams.find((t) => t.id === w.userTeamId)!;
const round10 = (v: number) => Math.round(v / 10) * 10;

/** 交渉の相手（いなければ null）。stay は契約更改での引き留め */
export function target(w: World, id: number): { p: Player; kind: TalkKind } | null {
  const f = w.foreign?.candidates.find((x) => x.id === id);
  if (f) return { p: f, kind: 'foreign' };
  const off = w.offseason;
  const p = w.players.find((x) => x.id === id);
  if (!p || !off) return null;
  if (off.phase === 'fa' && off.fa?.phase === 'bid' && off.fa.list.some((x) => x.playerId === id && x.status === 'open')) return { p, kind: 'fa' };
  if (off.phase === 'roster' && w.tryout?.pool.includes(id) && p.teamId == null && !p.retired && !isOwnCut(w, p)) return { p, kind: 'free' };
  if (off.phase === 'contracts' && off.contracts[id]) return { p, kind: 'stay' };
  return null;
}

/** その選手だけの、いつも同じ乱数（見るたびに希望が変わらないように） */
const ownRng = (w: World, id: number, salt: number) => new Rng((w.seed ^ Math.imul(id, 2654435761) ^ Math.imul(w.season.year + (w.offseason ? 1 : 0), 40503) ^ salt) >>> 0);

/** 契約金：年俸に合わせて自動で決まる（助っ人は20%、FAは10%。契約更改と自由契約の選手にはない） */
export const autoBonus = (kind: TalkKind, salary: number): number => Math.round((salary * (kind === 'foreign' ? FOREIGN_BONUS_RATE : kind === 'fa' ? FA_BONUS_RATE : 0)) / 100) * 100;
/** 前は契約金の希望に使っていた乱数を1つ進める（進行中のセーブで、相手の希望が変わらないように） */
const skipOne = (rng: Rng, v: number) => { rng.next(); return v; };

/** その選手が感じる、新しい球団への不安（0〜1）。自球団にいた選手は感じない */
export function waryOf(w: World, id: number): number {
  const kind = target(w, id)?.kind;
  return !kind || kind === 'stay' || returneeOf(w, id)?.from === w.userTeamId || (kind === 'fa' && w.offseason?.faInfo?.[id]?.from === w.userTeamId) ? 0 : wariness(w);
}

/** 相手の本当の希望 */
export function wishOf(w: World, id: number): Wish {
  const { p, kind } = target(w, id)!;
  const rng = ownRng(w, id, 0x51e5);
  // 新しい球団には、高めの額を求める
  const more = 1 + WARY_SALARY * waryOf(w, id);
  const between = ([a, b]: [number, number]) => a + rng.next() * (b - a);
  if (kind === 'foreign') {
    const salary = round10(p.salary * between(FOREIGN_WISH.salary) * more);
    return { salary, years: rng.weighted(FOREIGN_WISH.years), bonus: skipOne(rng, autoBonus('foreign', salary)), firstTeam: rng.chance(FOREIGN_WISH.promise), priority: rng.weighted(FOREIGN_WISH.priority) };
  }
  if (kind === 'free') {
    const priority = ({ money: 'money', ambitious: 'win', local: 'home' } as Partial<Record<string, Priority>>)[p.personality] ?? 'play';
    const [years, firstTeam] = [rng.weighted(FREE_YEARS.map((x) => [x[0], x[1]] as const)), rng.chance(FREE_PROMISE)];
    // オフの後半になっても所属が決まらなければ、複数年と一軍確約はあきらめる
    const giveUp = worryOf(w, p) >= FREE_WORRY.giveUp;
    return { salary: round10(freeWish(w, p) * more), years: giveUp ? 1 : years, bonus: 0, firstTeam: firstTeam && !giveUp, priority };
  }
  const base = kind === 'fa' ? w.offseason!.fa!.list.find((x) => x.playerId === id)!.wish : w.offseason!.contracts[id].wish;
  const salary = round10(base * between(FA_WISH.salary) * more);
  const some = rng.int(...AI_FA_YEARS.find(([age]) => p.age <= age)![1]);
  // 単年契約を強く望む選手は、1年で動く
  const years = termView(w, p) === 'short' ? 1 : some;
  const byPersonality: Partial<Record<string, Priority>> = { money: 'money', ambitious: 'win', local: 'home' };
  return { salary, years, bonus: skipOne(rng, autoBonus(kind, salary)), firstTeam: rng.chance(FA_WISH.promise), priority: byPersonality[p.personality] ?? rng.weighted(FA_WISH.priority) };
}

/** 相手の希望をどれだけ知っているか（0〜1） */
export function knowledge(w: World, kind: TalkKind): number {
  // 施設は2段階ごとに1つ分（Lv9で、海外スカウト4人分ほどになる）
  const data = (facilityLevel(w, 'data') - 1) / 2;
  const k = kind === 'foreign' ? (w.club?.scouts?.overseas ?? 0) * KNOW.overseasScout + data * KNOW.dataForeign : ((facilityLevel(w, 'scout') - 1) / 2) * KNOW.scoutRoom + data * KNOW.dataFa;
  // 自球団の選手と、自由契約の選手（代理人が希望を公にしている）は、初めからかなりわかる
  return Math.min(1, kind === 'stay' ? Math.max(KNOW.own, k) : kind === 'free' ? Math.max(KNOW.free, k) : k);
}

export interface WishView {
  salary: [number, number];
  /** わからないものは null */
  years: number | null;
  priority: Priority | null;
  firstTeam: boolean | null;
  /** 見込みがわかるか */
  outlook: boolean;
}

/** 自球団からFAになった選手か（希望は、契約更改のときから知っている） */
const ownFa = (w: World, id: number) => w.offseason?.phase === 'fa' && w.offseason.faInfo?.[id]?.from === w.userTeamId;

/** 画面に出す、相手の希望（本当の希望を必ず幅に含む） */
export function wishView(w: World, id: number): WishView {
  const wish = wishOf(w, id);
  const k = ownFa(w, id) ? Math.max(KNOW.own, knowledge(w, 'fa')) : knowledge(w, target(w, id)!.kind);
  const width = WISH_WIDTH[0] + (WISH_WIDTH[1] - WISH_WIDTH[0]) * k;
  const rng = ownRng(w, id, 0x7a31);
  const range = (v: number): [number, number] => {
    const at = rng.next();
    return [Math.floor((v * (1 - 2 * width * at)) / 100) * 100, Math.ceil((v * (1 + 2 * width * (1 - at))) / 100) * 100];
  };
  const salary = range(wish.salary);
  // 支配下の下限より低い額は、希望の幅にも出さない
  if (target(w, id)!.kind !== 'foreign') salary[0] = Math.max(MIN_SALARY_ROSTER, salary[0]);
  const mid = k >= KNOW_MID;
  const high = k >= KNOW_HIGH;
  return { salary, years: mid ? wish.years : null, priority: mid ? wish.priority : null, firstTeam: high ? wish.firstTeam : null, outlook: high };
}

/** 条件への満足度を、項目ごとに出す（合計が0以上なら合意できる） */
function parts(w: World, id: number, t: Terms): Record<'salary' | 'years' | 'promise' | 'win' | 'home' | 'friend' | 'trust' | 'wary' | 'love', number> {
  const { p, kind } = target(w, id)!;
  const wish = wishOf(w, id);
  const is = (x: Priority) => wish.priority === x;
  const gap = t.years - wish.years;
  const st = w.season.standings.first[w.userTeamId];
  const pct = st && st.w + st.l > 0 ? winPct(st) : 0.5;
  const worry = kind === 'free' ? worryOf(w, p) : 0;
  return {
    salary: ((t.salary + incentiveWorth(t.incentive)) / wish.salary - 1) * (is('money') ? TW.salaryMoney : TW.salary),
    years: gap > 0 && (kind === 'fa' || kind === 'stay') && termView(w, p) === 'short' ? -TW.shortOnly : (gap < 0 ? gap * TW.yearShort : Math.min(1, gap) * TW.yearLong) * (is('stability') ? TW.stability : 1),
    promise: (wish.firstTeam && !t.firstTeam ? -TW.promise : !wish.firstTeam && t.firstTeam ? TW.promiseExtra : 0) * (is('play') ? TW.play : 1),
    win: eased((pct - 0.5) * (is('win') ? TW.winBig : TW.win), worry),
    home: eased(team(w).homePref === p.birthPref ? (is('home') ? TW.homeBig : TW.home) : is('home') ? -TW.homeBig / 2 : 0, worry),
    friend: friendScore(w, p, w.userTeamId),
    trust: -trustLoss(w, todayOf(w)),
    wary: eased(-WARY_SCORE * waryOf(w, id), worry),
    // 自球団からFAになった選手：今の球団への愛着
    love: ownFa(w, id) ? TW.stayBase + (p.attachment - 50) * TW.stayLove : 0,
  };
}
const sum = (x: Record<string, number>) => Object.values(x).reduce((a, b) => a + b, 0);

/** 満足度（合計）。terms だけなら、球団の強さ・地元・選手どうしの交流を除いた、条件だけの分 */
export const satisfaction = (w: World, id: number, t: Terms) => sum(parts(w, id, t));
export function termsOnly(w: World, id: number, t: Terms): number {
  const { win, home, friend, love, ...rest } = parts(w, id, t);
  void love;
  void win;
  void home;
  void friend;
  return sum(rest);
}

/** 今の条件での見込み（知識が高いときだけ画面に出す） */
export function outlook(w: World, id: number, t: Terms): '高い' | '五分' | '低い' {
  const s = satisfaction(w, id, t);
  return s >= REPLY_NOISE ? '高い' : s >= -REPLY_NOISE * 1.5 ? '五分' : '低い';
}

// ---------- 条件の提示 ----------

/** 交渉の期限（この日までに回答がなければ成立しない） */
export function talkDeadline(w: World, kind: TalkKind): string {
  const off = w.offseason;
  if (!off) return `${w.season.year}-${SIGNING_DEADLINE}`;
  return kind === 'fa' ? phaseDate(off, OFF_CALENDAR.fa.to) : phaseDate(off, OFF_MARKET_END);
}

export const talkOf = (w: World, id: number): Talk | undefined => w.talks?.[id];
export const waitingTalks = (w: World): Talk[] => Object.values(w.talks ?? {}).filter((t) => t.status === 'waiting');

/** 合意したときに必要なお金（使える資金から先に引いておく） */
export function holdFor(w: World, id: number, t: Terms): number {
  const { p, kind } = target(w, id)!;
  const extra = t.incentive?.amount ?? 0;
  if (kind === 'foreign') return t.salary + t.bonus + extra;
  if (kind === 'free') return (t.ikusei ? MIN_SALARY_IKUSEI : t.salary) + (t.ikusei ? 0 : t.bonus + extra);
  const info = w.offseason!.faInfo![id];
  return t.salary + t.bonus + extra + (info.from === w.userTeamId ? -p.salary : compensation(info)[0]);
}

/** 他球団のFA選手と、今年あと何人交渉できるか（決まりの人数だけで見る。except は数えない選手） */
export function faTurnsLeft(w: World, except?: number): number {
  const info = w.offseason?.faInfo ?? {};
  const got = (w.offseason?.fa?.list ?? []).filter((y) => y.to === w.userTeamId && info[y.playerId]?.from !== w.userTeamId).length;
  const open = waitingTalks(w).filter((y) => y.kind === 'fa' && y.playerId !== except && info[y.playerId]?.from !== w.userTeamId).length;
  return Math.max(0, FA_MAX_SIGN - got - open);
}

/** 条件として成り立つか */
export function termsProblem(w: World, id: number, t: Terms): string | null {
  const x = target(w, id);
  if (!x) return 'もう交渉できない選手です';
  if (!Number.isFinite(t.salary) || t.salary <= 0) return '年俸を入れてください';
  if (t.years < 1 || t.years > DEAL_MAX_YEARS) return `契約は1〜${DEAL_MAX_YEARS}年です`;
  if (t.incentive && !(t.incentive.amount > 0)) return '出来高の金額を入れてください';
  if (t.incentive && t.incentive.amount > t.salary * INCENTIVE_MAX) return '出来高は、年俸の額までです';
  if (x.kind === 'foreign') {
    const why = marketClosed(w);
    if (why) return why;
  }
  // 出せるオファーは、支配下の空きの数まで（回答待ちの分も数える）
  if (x.kind !== 'stay' && !t.ikusei && !ownFa(w, id)) {
    const full = roomProblem(w);
    if (full) return full;
  }
  if (x.kind === 'free' && !t.ikusei && t.salary < MIN_SALARY_ROSTER) return `支配下の年俸は、${moneyLabel(MIN_SALARY_ROSTER)}以上です`;
  if (x.kind === 'fa') {
    const info = w.offseason!.faInfo!;
    const fa = w.offseason!.fa!;
    if (info[id].from !== w.userTeamId) {
      if (faTurnsLeft(w, id) <= 0) return `他球団の選手と交渉できるのは、1年に${FA_MAX_SIGN}人までです`;
    }
    const wish = fa.list.find((y) => y.playerId === id)!.wish;
    if (t.salary + incentiveWorth(t.incentive) < wish * FA_MIN_RATIO) return '条件が低すぎて、話を聞いてもらえません';
  }
  return null;
}

/** 条件を出す。回答は5〜9日後 */
export function sendOffer(w: World, rng: Rng, id: number, t: Terms): string | null {
  const x = target(w, id);
  const old = w.talks?.[id];
  if (old?.status === 'waiting') return 'この選手は、もう回答待ちです';
  if (old?.status === 'over') return 'この選手との交渉は終わっています';
  const why = termsProblem(w, id, t);
  if (why || !x || x.kind === 'stay') return why ?? 'この選手には、契約更改の画面で条件を出します';
  // 契約金は、出す側では決めず、年俸に合わせる
  t = { ...t, bonus: t.ikusei ? 0 : autoBonus(x.kind, t.salary) };
  const today = todayOf(w);
  const limit = talkDeadline(w, x.kind);
  if (addDays(today, REPLY_DAYS[0]) > limit) return `回答に${REPLY_DAYS[0]}日以上かかるので、期限（${Number(limit.slice(5, 7))}月${Number(limit.slice(8))}日）に間に合いません`;
  const hold = holdFor(w, id, t);
  if (hold > availableFunds(w)) return x.kind === 'fa' ? '使える資金が足りません（年俸・契約金・補償金の分が必要です）' : '使える資金が足りません（年俸と契約金の分が必要です）';
  const due = addDays(today, rng.int(REPLY_DAYS[0], REPLY_DAYS[1]));
  (w.talks ??= {})[id] = { playerId: id, name: fullName(x.p), kind: x.kind, terms: { ...t }, sent: today, due: due > limit ? limit : due, tries: (old?.tries ?? 0) + 1, status: 'waiting', message: '', hold };
  return null;
}

/** 回答の前に、条件を取り下げる（出した回数には数えない） */
export function withdrawOffer(w: World, id: number): void {
  const t = w.talks?.[id];
  if (t?.status !== 'waiting') return;
  if (t.tries <= 1) delete w.talks![id];
  else {
    t.tries--;
    t.status = 'counter';
    t.message = '条件を取り下げました。';
  }
}

/** 「条件しだい」のとき、いちばん足りないものを伝える */
function complaint(w: World, id: number, t: Terms): string {
  const x = parts(w, id, t);
  const worst = (Object.entries(x) as [keyof typeof x, number][]).filter(([k]) => k !== 'friend' && (k !== 'win' && k !== 'home' && k !== 'wary' && k !== 'love' || x[k] < -0.04)).sort((a, b) => a[1] - b[1])[0];
  const text: Record<keyof typeof x, string> = {
    salary: 'もう少し高い年俸を望んでいます', years: t.years > wishOf(w, id).years ? '単年契約を強く望んでいます' : 'もっと長い契約を望んでいます', love: '新しい環境に移りたい気持ちがあるようです（ほかの条件を良くすれば、考え直すかもしれません）', promise: '一軍での出番の約束を望んでいます',
    win: '勝てるチームでプレーしたいと考えています（ほかの条件を良くすれば、考え直すかもしれません）', friend: '親しい選手のいる球団を望んでいます', home: '地元に近い球団を望んでいます（ほかの条件を良くすれば、考え直すかもしれません）', wary: '新しい球団なので、不安があるようです（年俸など、ほかの条件を良くすれば、考え直すかもしれません）', trust: '前に約束を破ったことを気にしています（ほかの条件を良くすれば、考え直すかもしれません）',
  };
  return text[worst[0]];
}

const MARK_LABEL = { salary: '年俸', years: '年数', promise: '一軍での出番', win: 'チームの強さ', home: '本拠地', friend: '選手どうしの交流', trust: '球団への信用', wary: '新球団への不安', love: '今の球団への愛着' } as const;
/** 出した条件ごとの反応。条件以外（強さ・本拠地・信用）は、結果に響いたときだけ出す */
export function replyMarks(w: World, id: number, t: Terms): ReplyMark[] {
  if (t.ikusei) return [];
  const x = parts(w, id, t);
  return (Object.keys(MARK_LABEL) as (keyof typeof x)[]).filter((k) => (k === 'salary' || k === 'years' ? true : Math.abs(x[k]) >= (k === 'promise' ? 0.005 : k === 'friend' ? 0.025 : 0.04)))
    .map((k) => ({ label: MARK_LABEL[k], mark: x[k] >= 0.03 ? '◎' : x[k] >= -0.02 ? '○' : x[k] >= -0.12 ? '△' : '×' }));
}

/** 自球団の交渉の結果を、発表に回す */
const announce = (w: World, t: Talk, bidders: number[], to: number | null) =>
  noteMarket(w, { kind: t.kind, playerId: t.playerId, name: t.name, date: t.due, bidders, to, mine: true, message: t.message, terms: t.terms, marks: t.marks, status: t.status, tries: t.tries });

/** 結果を記録して、お知らせに出す */
function close(w: World, t: Talk, status: Talk['status'], message: string, date: string): void {
  t.status = status;
  t.message = message;
  t.hold = 0;
  t.closed = date;
  w.season.news.unshift({ date, text: `【交渉】${t.name}：${message}` });
}

/** 合意：入団させて、契約金を払う */
function sign(w: World, t: Talk, p: Player, date: string): void {
  t.to = w.userTeamId;
  if (t.kind === 'foreign') joinForeign(w, p, w.userTeamId);
  if (t.kind === 'free') { signTryout(w, p.id, t.terms.ikusei ? 'ikusei' : 'roster', true); noteReturn(w, p, w.userTeamId); }
  if (t.terms.ikusei) return close(w, t, 'signed', '育成契約で合意しました', date);
  p.salary = t.terms.salary;
  setDeal(w, p, t.terms.years, t.terms.firstTeam);
  setIncentive(w, p, t.terms.incentive, t.terms.years);
  if (t.terms.bonus) pay(w, `契約金（${t.name}）`, -t.terms.bonus);
  const promise = t.terms.firstTeam ? '・一軍確約' : '';
  close(w, t, 'signed', `合意しました（年俸${moneyLabel(t.terms.salary)}・${t.terms.years}年${promise}）`, date);
}

/** その日までに来ている回答を処理する（毎日呼んでよい） */
export function processTalks(w: World, rng: Rng, date: string): void {
  for (const t of waitingTalks(w).filter((x) => x.due <= date).sort((a, b) => a.due.localeCompare(b.due))) {
    const x = target(w, t.playerId);
    if (!x) {
      const to = w.players.find((p) => p.id === t.playerId)?.teamId ?? null;
      const club = w.teams.find((y) => y.id === to);
      if (club) t.to = club.id;
      close(w, t, 'over', club ? `回答を待つ間に、${club.name}と契約しました` : 'ほかの球団に決まりました', t.due);
      if (t.kind !== 'fa') announce(w, t, [w.userTeamId, ...(club ? [club.id] : [])], to);
      continue;
    }
    if (x.kind === 'free') {
      answerFree(w, rng, t, x.p);
      continue;
    }
    // FAは settleFa が発表する。それ以外の返事は、ここで発表に出す
    const told = (to: number | null) => { if (!(x.kind === 'fa' && to != null)) announce(w, t, [w.userTeamId], to); };
    t.marks = replyMarks(w, t.playerId, t.terms);
    const s = satisfaction(w, t.playerId, t.terms) + rng.normal(0, REPLY_NOISE);
    if (s >= 0) {
      if (x.kind === 'foreign' && !w.offseason && rosterOf(w, w.userTeamId).length >= ROSTER_LIMIT) {
        close(w, t, 'over', `合意しましたが、支配下が${ROSTER_LIMIT}人いっぱいで登録できませんでした`, t.due);
        told(null);
        continue;
      }
      if (x.kind === 'fa') {
        // ほかの球団の条件と比べて、行き先を決める
        const to = settleFa(w, rng, t.playerId, 1 + termsOnly(w, t.playerId, t.terms), t.terms.salary);
        if (to !== w.userTeamId) {
          if (to != null) t.to = to;
          close(w, t, 'over', to == null ? '合意できませんでした' : `${w.teams.find((y) => y.id === to)!.name}を選びました`, t.due);
          continue;
        }
      }
      sign(w, t, x.p, t.due);
      told(w.userTeamId);
      continue;
    } else if (s < GIVE_UP) close(w, t, 'over', '条件がかけ離れているとして、交渉を打ち切られました', t.due);
    else if (t.tries >= MAX_TRIES) close(w, t, 'over', `${MAX_TRIES}回の話し合いでまとまらず、交渉が終わりました`, t.due);
    else {
      const more = complaint(w, t.playerId, t.terms);
      close(w, t, 'counter', s >= COUNTER ? `条件しだいです。${more}` : `今の条件では難しいとのことです。${more}`, t.due);
    }
    told(null);
  }
}

/** 自由契約の選手の返事：納得すれば、手を挙げた他球団と比べて行き先を決める */
function answerFree(w: World, rng: Rng, t: Talk, p: Player): void {
  t.marks = replyMarks(w, p.id, t.terms);
  const ok = t.terms.ikusei
    ? (rng.chance(freeIkuseiChance(w, p)) ? 0 : -1)
    : satisfaction(w, p.id, t.terms) + (interest(w, p) ? 0 : FREE_UNPOPULAR) + (returneeOf(w, p.id)?.from === w.userTeamId ? RETURN_HOME : 0) + rng.normal(0, REPLY_NOISE);
  let bidders: number[] = [];
  let to: number | null = null;
  if (ok >= 0) {
    ({ bidders, to } = settleFree(w, rng, p, ok));
    if (to === w.userTeamId) sign(w, t, p, t.due);
    else { if (to != null) t.to = to; close(w, t, 'over', `${w.teams.find((y) => y.id === to)!.name}を選びました`, t.due); }
  } else if (t.tries >= MAX_TRIES) close(w, t, 'over', `${MAX_TRIES}回の話し合いでまとまらず、交渉が終わりました`, t.due);
  else if (t.terms.ikusei) close(w, t, 'counter', '支配下での契約を望んでいます', t.due);
  else close(w, t, 'counter', `${ok < GIVE_UP ? '今の条件では難しいとのことです。' : '条件しだいです。'}${complaint(w, p.id, t.terms)}`, t.due);
  announce(w, t, [w.userTeamId, ...bidders], to);
}

/** まとめて条件を出す：希望額（わかっている幅の真ん中）から cut の割合だけ下げる。出せた人数と、出せなかった理由を返す */
export function sendBulk(w: World, rng: Rng, ids: number[], cut: number, ikusei = false, wishYears = false): { sent: number; errors: string[] } {
  let sent = 0;
  const errors: string[] = [];
  for (const id of ids) {
    const x = target(w, id);
    if (!x) continue;
    const why = sendOffer(w, rng, id, bulkTerms(w, id, cut, ikusei, wishYears));
    if (why) errors.push(`${fullName(x.p)}：${why}`);
    else sent++;
  }
  return { sent, errors };
}
/** まとめて出すときの条件（1年契約か、wishYears なら相手の希望の年数。確約はなし）。自球団からFAになった選手には、本人の希望額を元にする */
export function bulkTerms(w: World, id: number, cut: number, ikusei = false, wishYears = false): Terms {
  const wish = wishOf(w, id);
  const [lo, hi] = ownFa(w, id) ? [wish.salary, wish.salary] : wishView(w, id).salary;
  return ikusei ? { salary: MIN_SALARY_IKUSEI, years: 1, bonus: 0, firstTeam: false, ikusei: true }
    : { salary: Math.max(MIN_SALARY_ROSTER, round10(((lo + hi) / 2) * (1 - cut))), years: wishYears ? wish.years : 1, bonus: 0, firstTeam: false };
}

/** 待っている回答をすべて打ち切る（段階を終えるとき） */
export function dropTalks(w: World, date: string): void {
  for (const t of waitingTalks(w)) close(w, t, 'over', '期限までに合意できず、交渉が終わりました', date);
}

export const priorityText = (p: Priority) => PRIORITY_LABEL[p];
