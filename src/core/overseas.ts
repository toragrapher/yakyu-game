// 海外リーグへの挑戦と復帰。海外にいる選手は w.overseas に置き、日本の選手の一覧（w.players）からは外す
import {
  ABROAD_AGE, ABROAD_ALLOWED, ABROAD_ATTACHMENT, ABROAD_BY_PERSONALITY, ABROAD_COUNT, ABROAD_FA_YEARS, ABROAD_FEE, ABROAD_FORM, ABROAD_GAIN, ABROAD_OVERALL, ABROAD_PERSUADE,
  ABROAD_PRO_YEARS, ABROAD_RETIRE, ABROAD_SCALE, RETURN_ATTACHMENT, RETURN_CHANCE, RETURN_DROP, RETURN_FAME, RETURN_WEAK, RETURN_YEARS, REVIVAL,
} from '../config/overseas';
import { FA_DAYS_PER_YEAR } from '../config/fa';
import { PEAK_AGES } from '../config/generate';
import { GROWTH_NOISE, PEAK_SD, STEADY_FACTOR } from '../config/growth';
import { abilitiesOf } from './abilities';
import { declinePerYear } from './ageing';
import { nominateHall, noteMove } from './career';
import { clubPay } from './clubs';
import { noteFans } from './fanLog';
import { pay } from './finance';
import { fullName } from './labels';
import { moneyLabel } from './money';
import { overall } from './ratings';
import { Rng } from './rng';
import { salaryFor } from './salary';
import type { Abroad, AbroadAsk, World } from './season/types';
import type { Player } from './types';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const dateOf = (w: World) => w.offseason?.date ?? `${w.season.year}-11-05`;
const news = (w: World, text: string) => w.season.news.unshift({ date: dateOf(w), text: `【海外】${text}` });
const teamName = (w: World, id: number) => w.teams.find((t) => t.id === id)!.name;

/** 譲渡金（万円、1,000万円単位） */
export function abroadFee(p: Player): number {
  const F = ABROAD_FEE;
  return Math.round(Math.min(F.max, F.base * Math.exp((overall(p) - ABROAD_OVERALL) / F.scale) * (p.age >= F.oldAge ? F.old : 1)) / 1000) * 1000;
}
/** 自分で決めて海外へ行ける選手か（一軍の日数が9年分） */
export const abroadFree = (p: Player): boolean => (p.faDays ?? 0) >= ABROAD_FA_YEARS * FA_DAYS_PER_YEAR;
/** 引き留めがうまくいく確率（海外FAの選手） */
export const persuadeChance = (p: Player): number =>
  clamp(ABROAD_PERSUADE.base + (p.attachment - 50) * ABROAD_PERSUADE.perAttachment + (p.personality === 'loyal' ? ABROAD_PERSUADE.loyal : p.personality === 'ambitious' ? ABROAD_PERSUADE.ambitious : 0), 0.05, 0.9);

const canGo = (p: Player, rookies: Set<number>) => p.teamId != null && !p.retired && !p.foreign && p.contract === 'roster' && !p.retiring && !rookies.has(p.id)
  && p.age >= ABROAD_AGE[0] && p.age <= ABROAD_AGE[1] && p.proYears >= ABROAD_PRO_YEARS && overall(p) >= ABROAD_OVERALL;

/** 日本を離れる：契約を片付け、海外の一覧へ移す */
function leave(w: World, p: Player, fee: number): void {
  const from = p.teamId!;
  const off = w.offseason!;
  noteMove(w, p, from, '海外リーグへ挑戦');
  const q = structuredClone(p);
  for (const k of ['deal', 'incentive', 'injury', 'no', 'noTeam', 'adapt', 'fresh', 'omen', 'abroadWish', 'stay'] as const) delete q[k];
  q.teamId = null;
  q.fatigue = 0;
  (w.overseas ??= []).push({ player: q, from, left: w.season.year, salary: Math.max(p.salary, salaryFor(p)), form: '' });
  // 日本の選手の一覧からは、次の開幕のときに消える
  p.teamId = null;
  p.retired = true;
  delete off.contracts[p.id];
  if (off.faInfo) delete off.faInfo[p.id];
  if (fee) { if (from === w.userTeamId) pay(w, `海外リーグからの譲渡金（${fullName(p)}）`, fee); else clubPay(w, from, 'market', fee); }
  news(w, `${teamName(w, from)}の${fullName(p)}（${p.age}歳）が、海外リーグに挑戦します${fee ? `（譲渡金 ${moneyLabel(fee)}）` : '（海外FA）'}`);
}

/** 年度を締めたとき：この冬に海外を目指す選手を決める。他球団の選手はすぐに行き、自球団の選手は返事を待つ */
export function openOverseas(w: World, rng: Rng): void {
  const off = w.offseason!;
  const rookies = new Set((w.draft?.picks ?? []).map((x) => x.playerId));
  const pool = w.players.filter((p) => canGo(p, rookies));
  const asks: AbroadAsk[] = [];
  const go = (p: Player) => {
    const fee = abroadFree(p) ? 0 : abroadFee(p);
    if (p.teamId === w.userTeamId) asks.push({ playerId: p.id, name: fullName(p), free: !fee, fee, status: 'open' });
    else leave(w, p, fee);
  };
  let n = rng.int(...ABROAD_COUNT);
  // 去年「もう1年待つ」と約束した選手は、力が保たれていれば必ず希望する
  for (const p of pool.filter((x) => x.abroadWish)) { delete p.abroadWish; go(p); n--; pool.splice(pool.indexOf(p), 1); }
  while (n-- > 0 && pool.length) {
    const p = rng.weighted(pool.map((x) => [x, Math.exp((overall(x) - ABROAD_OVERALL) / ABROAD_SCALE) * (ABROAD_BY_PERSONALITY[x.personality] ?? 1)] as const));
    pool.splice(pool.indexOf(p), 1);
    go(p);
  }
  for (const p of w.players) if (p.abroadWish) delete p.abroadWish;
  if (asks.length) off.abroad = asks;
  for (const a of asks) news(w, `${a.name}が、海外リーグへの挑戦を希望しています（「補強」の「契約更改」で返事ができます）`);
}

/** まだ返事をしていない希望（交渉が決裂して、もう自球団にいない選手は除く） */
export const openAsks = (w: World): AbroadAsk[] => (w.offseason?.abroad ?? []).filter((a) => a.status === 'open' && w.players.some((p) => p.id === a.playerId && p.teamId === w.userTeamId && !p.retired) && w.offseason!.contracts[a.playerId]?.status !== 'left');

export type AbroadAnswer = 'allow' | 'wait' | 'refuse' | 'persuade';
/** 返事の選択肢 */
export const abroadAnswers = (a: AbroadAsk): { key: AbroadAnswer; label: string }[] => (a.free
  ? [{ key: 'persuade', label: '残ってほしいと引き留める' }, { key: 'allow', label: '気持ちよく送り出す' }]
  : [{ key: 'allow', label: '挑戦を認める' }, { key: 'wait', label: 'もう1年待ってもらう' }, { key: 'refuse', label: '認めない' }]);

/** 返事をする。結果の言葉を返す */
export function answerAbroad(w: World, playerId: number, key: AbroadAnswer): string {
  const a = openAsks(w).find((x) => x.playerId === playerId);
  const p = w.players.find((x) => x.id === playerId);
  if (!a || !p) return 'この話は終わっています';
  const move = (d: number) => { p.attachment = clamp(p.attachment + d, 0, 100); };
  if (key === 'persuade') {
    const rng = new Rng(0);
    rng.state = w.rngState;
    const ok = rng.chance(persuadeChance(p));
    w.rngState = rng.state;
    if (ok) { a.status = 'stay'; news(w, `${a.name}は、チームに残ることを決めました`); return `${a.name}「もう一度、このチームで優勝を目指します」\n残ることを決めました。`; }
    move(ABROAD_ATTACHMENT.failed);
    a.status = 'gone';
    leave(w, p, 0);
    return `${a.name}「気持ちはうれしいですが、夢をあきらめられません」\n海外リーグに挑戦します。`;
  }
  if (key === 'wait') { a.status = 'wait'; p.abroadWish = true; move(ABROAD_ATTACHMENT.wait); return `${a.name}「わかりました。来年こそお願いします」\n来年も力が保たれていれば、また希望してきます。`; }
  if (key === 'refuse') { a.status = 'stay'; move(ABROAD_ATTACHMENT.refuse); return `${a.name}は残ります。ただ、とても残念がっています。`; }
  a.status = 'gone';
  leave(w, p, a.fee);
  for (const x of w.players) if (x.teamId === w.userTeamId && !x.retired) x.attachment = Math.min(100, x.attachment + ABROAD_ALLOWED.mates);
  const f = w.fans?.[w.userTeamId];
  if (f) { const add = Math.round(f.core * ABROAD_ALLOWED.core); f.core += add; noteFans(w, w.userTeamId, 'care', add, 0); }
  return `${a.name}「背中を押してくれて、ありがとうございます。必ず活躍してきます」${a.fee ? `\n譲渡金 ${moneyLabel(a.fee)}が入りました。` : ''}`;
}

/** 1年分の成長と衰え（growth.ts と同じ決まり。施設やコーチの効果はない） */
function ageOneYear(rng: Rng, p: Player): void {
  const cur = abilitiesOf(p);
  const cap = (p.pitchCap ?? p.batCap) as unknown as Record<string, number>;
  const [from, to] = PEAK_AGES[p.growthType];
  for (const k of Object.keys(cur)) {
    const noise = Math.max(0, 1 + rng.normal(0, GROWTH_NOISE));
    const d = p.age < from ? ABROAD_GAIN * (p.growthType === 'steady' ? STEADY_FACTOR : 1) * noise : p.age <= to ? rng.normal(0, PEAK_SD) : -declinePerYear(p, k) * noise;
    cur[k] = Math.round(clamp(d > 0 ? Math.min(cur[k] + d, Math.max(cur[k], cap[k])) : cur[k] + d, 1, 100));
  }
  p.age++;
  p.proYears++;
}
const chanceAt = (age: number) => RETURN_CHANCE.find(([a]) => age <= a)![1];

/** 年度を締めたとき：海外の選手が1つ年をとり、一部が帰国を決める（自由契約交渉の市場に出る）か、海外で引退する */
export function yearOverseas(w: World, rng: Rng): void {
  const stay: Abroad[] = [];
  for (const a of w.overseas ?? []) {
    const p = a.player;
    if (a.left >= w.season.year) { stay.push(a); continue; }
    ageOneYear(rng, p);
    const ov = overall(p);
    const mine = a.from === w.userTeamId;
    a.form = ABROAD_FORM.find(([min]) => ov >= min)![1];
    const years = w.season.year - a.left;
    const back = years >= RETURN_YEARS && rng.chance(chanceAt(p.age) + (ov < RETURN_WEAK.overall ? RETURN_WEAK.add : 0));
    if (!back) {
      stay.push(a);
      if (mine) news(w, `元${w.teams.find((t) => t.id === a.from)!.shortName}の${fullName(p)}（${p.age}歳）は、${a.form}`);
      continue;
    }
    // 年をとって帰るほど、普通の衰えに加えて力が落ちている。まれに、ほとんど落ちずに帰る
    const revive = rng.chance(REVIVAL.chance);
    const cur = abilitiesOf(p);
    const base = Math.max(0, p.age - RETURN_DROP.from) * RETURN_DROP.perYear * (revive ? REVIVAL.drop : 1);
    for (const k of Object.keys(cur)) cur[k] = Math.max(1, Math.round(cur[k] - base * (RETURN_DROP.spread[0] + rng.next() * (RETURN_DROP.spread[1] - RETURN_DROP.spread[0]))));
    if (revive) p.secondWind = p.age + REVIVAL.years;
    if (overall(p) < ABROAD_RETIRE) {
      news(w, `${fullName(p)}（${p.age}歳）が、海外リーグで引退しました`);
      if (mine && nominateHall(w, p)) news(w, `${fullName(p)}が、名選手の殿堂の候補になりました`);
      continue;
    }
    p.prevOverall = overall(p);
    p.retired = false;
    p.level = 'farm';
    p.condition = 3;
    p.faDays = 0;
    p.faMark = p.firstTeamDays;
    if (!mine) p.attachment = RETURN_ATTACHMENT;
    p.salary = Math.round(clamp(a.salary * RETURN_FAME.perYear ** years, RETURN_FAME.min, RETURN_FAME.max) / 100) * 100;
    (w.offseason!.returnees ??= []).push(a);
    news(w, `海外リーグの${fullName(p)}（${p.age}歳）が、日本への復帰を目指しています（12月の「自由契約交渉」に出ます）`);
  }
  if (w.overseas) w.overseas = stay;
}

/** 市場に出ている、海外から復帰した選手の記録（なければ undefined） */
export const returneeOf = (w: World, id: number): { from: number; left: number } | undefined => w.tryout?.info?.[id]?.abroad;

/** 市場を開くとき：復帰する選手を入れる（合同トライアウトの候補の数には数えない） */
export function joinReturnees(w: World): void {
  for (const a of w.offseason?.returnees ?? []) {
    if (w.players.some((p) => p.id === a.player.id && !p.retired)) continue;
    w.players = w.players.filter((p) => p.id !== a.player.id);
    w.players.push(a.player);
    w.tryout!.pool.push(a.player.id);
    (w.tryout!.info ??= {})[a.player.id] = { last: a.player.salary, fans: [], abroad: { from: a.from, left: a.left } };
  }
}

/** 復帰した選手の行き先が決まったとき */
export function noteReturn(w: World, p: Player, teamId: number): void {
  const r = returneeOf(w, p.id);
  if (!r) return;
  const home = r.from === teamId;
  news(w, `海外リーグから復帰する${fullName(p)}が、${teamName(w, teamId)}${home ? 'に戻ります' : 'に入団します'}`);
  if (teamId !== w.userTeamId) return;
  (w.moments ??= []).push({
    kind: 'abroad', playerId: p.id, date: dateOf(w), title: home ? 'おかえり！' : '海外リーグから復帰', lines: [`${fullName(p)}（${p.age}歳）`, `海外で${w.season.year - r.left}年戦い、${home ? '古巣に戻ってきました' : '新しいユニホームに袖を通します'}`],
    say: `${fullName(p)}「${home ? 'もう一度このチームで、恩返しがしたいです' : '日本でもう一花咲かせます'}」`,
  });
}
/** 市場が閉まるとき：だれも獲らなかった復帰選手は引退する */
export function closeReturnees(w: World): void {
  for (const p of w.players) {
    if (p.teamId != null || p.retired || !returneeOf(w, p.id)) continue;
    news(w, `海外リーグからの復帰を目指した${fullName(p)}（${p.age}歳）は、所属先が決まらず引退しました`);
    if (returneeOf(w, p.id)!.from === w.userTeamId && nominateHall(w, p)) news(w, `${fullName(p)}が、名選手の殿堂の候補になりました`);
  }
}
