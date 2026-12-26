// 選手からの相談：出番・先発・契約・移籍の希望。返事を選び、約束は守れたかを後で判定する
import {
  CONTRACT_ASK, PERSUADE, PLAY_GAP, PLAY_PROMISE, REQUEST_ATTACHMENT as RA, REQUEST_EXPIRE, REQUEST_LAST, REQUEST_MONTHLY, START_PROMISE, TRADE_ATTACHMENT,
} from '../config/relations';
import { SIGNING_DEADLINE } from '../config/foreign';
import { todayOf } from './draft';
import { fullName } from './labels';
import { usage } from './offseason/contract';
import { perfFactor } from './offseason/growth';
import { overall } from './ratings';
import type { Rng } from './rng';
import { salaryFor } from './salary';
import { addDays, dateLabel, daysBetween } from './season/dates';
import { rotationOf } from './season/gameTeam';
import { rankOfTeam } from './season/standings';
import type { PlayerRequest, RequestKind, World } from './season/types';
import { roleFit } from './sim/lineup';
import { tradeGroup } from './trade';
import type { Player } from './types';

const clamp = (v: number) => Math.max(0, Math.min(100, v));
const mine = (w: World) => w.players.filter((p) => p.teamId === w.userTeamId && !p.retired);
const pById = (w: World, id: number) => w.players.find((p) => p.id === id);
const move = (p: Player, d: number) => { p.attachment = clamp(p.attachment + d); };

export const REQUEST_TITLE: Record<RequestKind, string> = { play: '出番がほしい', start: '先発で投げたい', contract: '年俸を見直してほしい', trade: '移籍を考えている' };
const WORDS: Record<RequestKind, string> = {
  play: '力は一軍の選手に負けていないつもりです。一軍の試合で使ってもらえませんか',
  start: '先発で勝負したいんです。ローテーションに入れてもらえませんか',
  contract: '今年の働きに対して、今の年俸は見合っていないと思います。来年は考えてもらえますか',
  trade: 'このままでいいのか悩んでいます。ほかの球団で挑戦することも考えています',
};

/** 今の成績の控え（約束を判定するときに、差を見る） */
const markOf = (w: World, p: Player) => { const s = w.season.stats.first[p.id]; return { days: p.firstTeamDays, pa: s?.bat.pa ?? 0, outs: s?.pitch.outs ?? 0, starts: s?.pitch.gs ?? 0 }; };

/** 話のある選手と、その重み */
function candidates(w: World, date: string): { p: Player; kind: RequestKind; weight: number }[] {
  const out: { p: Player; kind: RequestKind; weight: number }[] = [];
  const team = mine(w);
  const busy = new Set((w.requests ?? []).filter((r) => r.status === 'open' || r.status === 'promised').map((r) => r.playerId));
  const recent = new Set((w.requests ?? []).filter((r) => daysBetween(r.date, date) < 90).map((r) => r.playerId));
  const first = team.filter((p) => p.level === 'first');
  const early = date.slice(5) <= REQUEST_LAST;
  const rot = new Set(rotationOf(w, w.userTeamId, 'first', first).map((p) => p.id));
  const share = Math.max(0.1, w.season.dayIndex / Math.max(1, w.season.schedule.days.length));
  for (const p of team) {
    if (busy.has(p.id) || recent.has(p.id) || p.injury || p.contract !== 'roster' || p.retiring || p.proYears < 1) continue;
    const is = (x: Player['personality'], v: number) => (p.personality === x ? v : 1);
    const calm = is('mypace', 0.4);
    const used = Math.min(1, usage(w, p) / share);
    if (early && !p.pitch && used < 0.35 || early && p.pitch && p.role !== 'SP' && p.level === 'farm') {
      const same = first.filter((x) => tradeGroup(x) === tradeGroup(p) && x.id !== p.id).map(overall);
      if (same.length && overall(p) >= Math.min(...same) - PLAY_GAP) out.push({ p, kind: 'play', weight: 1 * calm * is('ambitious', 1.8) });
    }
    if (early && p.pitch && !rot.has(p.id) && roleFit(p, 'SP') >= 60 && overall(p) >= Math.min(...first.filter((x) => rot.has(x.id)).map(overall), 99) - PLAY_GAP) out.push({ p, kind: 'start', weight: (p.role === 'SP' ? 1 : 0.3) * calm * is('ambitious', 1.5) });
    if (date.slice(5) >= '06-01' && !p.deal && p.proYears >= 2 && used >= CONTRACT_ASK.usage && perfFactor(w, p) > 1.03 && p.salary < salaryFor(p) * CONTRACT_ASK.ratio) out.push({ p, kind: 'contract', weight: 0.8 * calm * is('money', 2.2) });
    if (p.attachment <= TRADE_ATTACHMENT && !w.trade?.moved.includes(p.id)) out.push({ p, kind: 'trade', weight: 0.7 * calm * is('loyal', 0.3) * is('ambitious', rankOfTeam(w, 'first', w.userTeamId) >= 4 ? 2 : 1) * (used < 0.4 ? 1.5 : 0.7) });
  }
  return out;
}

/** 月が替わったとき：相談が1件来ることがある（まだ返事をしていない相談があれば来ない） */
export function monthlyRequest(w: World, rng: Rng, date: string): void {
  if (!w.teams.some((t) => t.id === w.userTeamId) || !w.finance) return;
  if ((w.requests ?? []).some((r) => r.status === 'open') || !rng.chance(REQUEST_MONTHLY)) return;
  const list = candidates(w, date);
  if (!list.length) return;
  const x = rng.weighted(list.map((c) => [c, c.weight] as const));
  const r: PlayerRequest = { id: ((w.requests ?? []).at(-1)?.id ?? 0) + 1, playerId: x.p.id, name: fullName(x.p), kind: x.kind, date, status: 'open', words: WORDS[x.kind] };
  (w.requests ??= []).push(r);
  w.season.news.unshift({ date, text: `【相談】${r.name}から相談が来ています：${REQUEST_TITLE[x.kind]}` });
}

export type RequestAnswer = 'promise' | 'wait' | 'refuse' | 'persuade';
/** 返事の選択肢 */
export const answersOf = (r: PlayerRequest): { key: RequestAnswer; label: string }[] => (r.kind === 'trade'
  ? [{ key: 'persuade', label: '残ってほしいと説得する' }, { key: 'promise', label: '移籍先を探すと約束する' }, { key: 'refuse', label: '認めない' }]
  : [{ key: 'promise', label: r.kind === 'contract' ? '年度末に希望額を払うと約束する' : r.kind === 'start' ? '先発で使うと約束する' : '一軍で使うと約束する' }, { key: 'wait', label: '今は約束できないと伝える' }, { key: 'refuse', label: 'きっぱり断る' }]);

/** 移籍の約束の期限：7月31日まで。過ぎていれば、オフの1月31日まで */
const tradeDue = (w: World, today: string) => (today <= `${w.season.year}-${SIGNING_DEADLINE}` ? `${w.season.year}-${SIGNING_DEADLINE}` : `${w.season.year + 1}-01-31`);

/** 約束の中身の説明 */
export function promiseText(w: World, r: PlayerRequest, due = r.due): string {
  const until = due ? dateLabel(due) : '';
  if (r.kind === 'play') { const p = pById(w, r.playerId); return `${until}までに、一軍に${PLAY_PROMISE.firstDays}日以上置き、${p?.pitch ? `${PLAY_PROMISE.outs / 3}回` : `${PLAY_PROMISE.pa}打席`}以上使う`; }
  if (r.kind === 'start') return `${until}までに、${START_PROMISE.starts}回以上先発させる`;
  if (r.kind === 'contract') return '今年の契約更改で、希望額以上で契約する';
  return `${until}までに、トレードで移籍させる`;
}
/** 約束したときの期限（契約の約束は、契約更改のとき） */
export const promiseDue = (w: World, r: PlayerRequest, today = todayOf(w)): string | undefined =>
  r.kind === 'play' ? addDays(today, PLAY_PROMISE.days) : r.kind === 'start' ? addDays(today, START_PROMISE.days) : r.kind === 'trade' ? tradeDue(w, today) : undefined;

/** 約束の進み具合 */
export function promiseProgress(w: World, r: PlayerRequest): string {
  const p = pById(w, r.playerId);
  if (!p || !r.mark) return '';
  const n = markOf(w, p);
  if (r.kind === 'play') return `一軍 ${n.days - r.mark.days}/${PLAY_PROMISE.firstDays}日・${p.pitch ? `${Math.floor((n.outs - r.mark.outs) / 3)}/${PLAY_PROMISE.outs / 3}回` : `${n.pa - r.mark.pa}/${PLAY_PROMISE.pa}打席`}`;
  if (r.kind === 'start') return `先発 ${n.starts - r.mark.starts}/${START_PROMISE.starts}回`;
  return '';
}
function kept(w: World, r: PlayerRequest): boolean {
  const p = pById(w, r.playerId);
  if (r.kind === 'trade') return !p || p.teamId !== w.userTeamId;
  if (!p || !r.mark) return false;
  const n = markOf(w, p);
  if (r.kind === 'start') return n.starts - r.mark.starts >= START_PROMISE.starts;
  return n.days - r.mark.days >= PLAY_PROMISE.firstDays && (p.pitch ? n.outs - r.mark.outs >= PLAY_PROMISE.outs : n.pa - r.mark.pa >= PLAY_PROMISE.pa);
}

/** 返事をする。選手の反応を返す */
export function answerRequest(w: World, rng: Rng, id: number, a: RequestAnswer): string {
  const r = (w.requests ?? []).find((x) => x.id === id && x.status === 'open');
  const p = r && pById(w, r.playerId);
  if (!r || !p) return 'この相談は終わっています';
  const today = todayOf(w);
  if (a === 'promise') {
    r.status = 'promised';
    r.due = promiseDue(w, r, today);
    r.mark = markOf(w, p);
    move(p, RA.promise);
    return `${r.name}「ありがとうございます。信じて待っています」`;
  }
  if (a === 'persuade') {
    const ok = rng.chance(Math.max(0.05, Math.min(0.9, PERSUADE.base + p.attachment * PERSUADE.perAttachment + (p.personality === 'loyal' ? PERSUADE.loyal : p.personality === 'ambitious' ? PERSUADE.ambitious : 0))));
    r.status = ok ? 'done' : 'refused';
    move(p, ok ? RA.persuaded : RA.failed);
    return ok ? `${r.name}「そこまで言ってもらえるなら、もう一度ここで頑張ります」` : `${r.name}「お気持ちはうれしいですが、まだ迷っています」`;
  }
  r.status = 'refused';
  move(p, a === 'wait' ? RA.wait : RA.refuse);
  if (a === 'refuse') p.condition = Math.max(1, p.condition - 1);
  return a === 'wait' ? `${r.name}「わかりました。結果で示します」` : `${r.name}「……そうですか」（調子が少し下がりました）`;
}

function settle(w: World, r: PlayerRequest, ok: boolean, date: string): void {
  r.status = ok ? 'done' : 'broken';
  const p = pById(w, r.playerId);
  if (p && p.teamId === w.userTeamId) {
    move(p, ok ? RA.kept : RA.broken);
    p.condition = Math.max(1, Math.min(5, p.condition + (ok ? 1 : -1)));
  }
  if (!ok) (w.broken ??= []).push(date);
  w.season.news.unshift({ date, text: ok ? `【相談】${r.name}との約束（${REQUEST_TITLE[r.kind]}）を果たしました` : `【相談】${r.name}との約束（${REQUEST_TITLE[r.kind]}）を守れませんでした。愛着と、ほかの選手からの信用が下がります` });
}

/** 毎日：返事のない相談と、約束の期限を片付ける */
export function processRequests(w: World, date: string): void {
  for (const r of w.requests ?? []) {
    const p = pById(w, r.playerId);
    const gone = !p || p.retired || p.teamId !== w.userTeamId;
    if (r.status === 'open') {
      if (gone) r.status = 'done';
      else if (daysBetween(r.date, date) >= REQUEST_EXPIRE) {
        r.status = 'refused';
        move(p!, RA.ignore);
        w.season.news.unshift({ date, text: `【相談】${r.name}の相談に返事をしなかったため、愛着が下がりました` });
      }
    } else if (r.status === 'promised') {
      if (r.kind === 'trade' ? gone : false) settle(w, r, true, date);
      else if (gone) r.status = 'done';
      // 果たせたら、期限を待たずに終える。けがで出られない間は、期限を延ばす
      else if (r.kind !== 'contract' && r.kind !== 'trade' && kept(w, r)) settle(w, r, true, date);
      else if (r.due && date > r.due) {
        if (p!.injury && r.kind !== 'trade') r.due = addDays(date, 14);
        else settle(w, r, kept(w, r), date);
      }
    }
  }
}

/** レギュラーシーズンが終わったとき：出番と先発の約束は、ここまでの分で判定する（けが人は見送り） */
export function closeSeasonRequests(w: World, date: string): void {
  for (const r of w.requests ?? []) {
    if (r.status === 'open') r.status = 'done';
    else if (r.status === 'promised' && (r.kind === 'play' || r.kind === 'start')) {
      const p = pById(w, r.playerId);
      if (!p || p.injury || p.teamId !== w.userTeamId) r.status = 'done';
      else settle(w, r, kept(w, r), date);
    }
  }
}

/** 契約更改を終えるとき：年俸の約束を判定する */
export function closeContractRequests(w: World, date: string): void {
  for (const r of w.requests ?? []) {
    if (r.kind !== 'contract' || r.status !== 'promised') continue;
    const c = w.offseason?.contracts[r.playerId];
    const p = pById(w, r.playerId);
    // 契約更改の対象でなくなっていれば（引退など）、なかったことにする
    if (!c || !p || p.retired && c.status !== 'left') r.status = 'done';
    else settle(w, r, c.status === 'agreed' && c.salary != null && c.salary >= c.wish, date);
  }
}

/** 新しい年：残った移籍の約束を判定し、終わった相談を片付ける */
export function openingRequests(w: World, date: string): void {
  for (const r of w.requests ?? []) if (r.status === 'promised') { if (r.kind === 'trade') settle(w, r, kept(w, r), date); else r.status = 'done'; }
  // 同じ選手が続けて来ないように、前の年の分だけ残す
  w.requests = (w.requests ?? []).filter((r) => Number(r.date.slice(0, 4)) >= w.season.year - 1 && r.status !== 'open');
}

export const openRequests = (w: World): PlayerRequest[] => (w.requests ?? []).filter((r) => r.status === 'open' && pById(w, r.playerId)?.teamId === w.userTeamId);
export const promises = (w: World): PlayerRequest[] => (w.requests ?? []).filter((r) => r.status === 'promised');
