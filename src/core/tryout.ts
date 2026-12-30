// ストーブリーグの合同トライアウト（毎年、戦力の整理の間）：自由契約の候補から、足りない選手を獲る
// あわせて、開幕に必要な人数（一軍と二軍の試合が組める人数）を確かめる
import { offerRoom } from './room';
import { startIkusei, toRoster } from './ikusei';
import { MIN_SALARY_IKUSEI, MIN_SALARY_ROSTER } from '../config/budget';
import { TRYOUT_AGE, TRYOUT_CAP_SHIFT, TRYOUT_MAX_OVERALL, TRYOUT_MIN_CATCHERS, TRYOUT_SALARY_BLUR, YEARLY_TRYOUT_POOL } from '../config/founding';
import { ROSTER_TEMPLATE } from '../config/generate';
import { OPENING_MIN, ROSTER_LIMIT } from '../config/league';
import { generatePlayer } from './generate/player';
import { NameRegistry } from './names';
import type { Rng } from './rng';
import { salaryFor } from './salary';
import { SUGGEST_EXTRA } from '../config/freeAgents';
import { WARY_SALARY } from '../config/newClub';
import { wariness } from './newClub';
import { joinReturnees, returneeOf } from './overseas';
import { OFF_MARKET_END } from '../config/calendar';
import { REPLY_DAYS } from '../config/negotiation';
import { phaseDate } from './calendar';
import { freePlayers, freeWish, isOwnCut } from './freeAgents';
import { addDays } from './season/dates';
import { availableFunds, canAfford } from './finance';
import { overall } from './ratings';
import { rivalReport } from './trade';
import type { World } from './season/types';
import type { Player } from './types';

type Group = 'P' | 'C' | 'F';
const groupOf = (p: Player): Group => (p.mainPos === 'P' ? 'P' : p.mainPos === 'C' ? 'C' : 'F');
export const GROUP_LABEL: Record<Group, string> = { P: '投手', C: '捕手', F: '捕手以外の野手' };

const mine = (w: World) => w.players.filter((p) => p.teamId === w.userTeamId && !p.retired);

/** 合同トライアウトを開いているか（戦力の整理の間だけ） */
export function tryoutOpen(w: World): boolean {
  return !!w.tryout && w.offseason?.phase === 'roster';
}

/** まだ獲っていない候補 */
export function tryoutCandidates(w: World): Player[] {
  if (!w.tryout) return [];
  const pool = new Set(w.tryout.pool);
  return w.players.filter((p) => pool.has(p.id) && p.teamId == null && !p.retired && !isOwnCut(w, p));
}

/** 合同トライアウトで獲った選手 */
export function tryoutSigned(w: World): Player[] {
  if (!w.tryout) return [];
  const signed = new Set(w.tryout.signed);
  return w.players.filter((p) => signed.has(p.id) && p.teamId === w.userTeamId);
}

/** その場で入団させる（支配下か育成か）。交渉がまとまったとき（agreed）と、期限の日の穴埋め・検証ツールで使う。できないときは理由 */
export function signTryout(w: World, id: number, contract: 'roster' | 'ikusei', agreed = false): string | null {
  if (!tryoutOpen(w)) return '今は合同トライアウトの期間ではありません';
  const p = tryoutCandidates(w).find((x) => x.id === id);
  if (!p) return '候補にいない選手です';
  if (!agreed && contract === 'roster' && mine(w).filter((x) => x.contract === 'roster').length >= ROSTER_LIMIT) return `支配下は${ROSTER_LIMIT}人までです`;
  // 開幕に必要な人数にまだ足りないポジションなら、資金が足りなくても獲れる
  const needed = openingShortfall(w).some((s) => !s.group || s.group === groupOf(p));
  if (!agreed && contract === 'roster' && !needed && !canAfford(w, Math.max(p.salary, MIN_SALARY_ROSTER))) return '使える資金が足りません（年俸の分が必要です）';
  p.teamId = w.userTeamId;
  if (contract === 'ikusei') startIkusei(w, p);
  else toRoster(p);
  p.level = 'farm';
  p.salary = contract === 'ikusei' ? MIN_SALARY_IKUSEI : Math.max(p.salary, MIN_SALARY_ROSTER);
  w.tryout!.signed.push(id);
  w.tryout!.pool = w.tryout!.pool.filter((x) => x !== id);
  if (!agreed) delete w.talks?.[id];
  return null;
}

/** 候補の評価：能力は幅でしかわからないので、報告の幅の真ん中で見る（今の力と、少し割り引いた将来性の高い方） */
export function tryoutValue(w: World, p: Player): { now: number; value: number } {
  const r = rivalReport(w, p);
  const now = (r.now[0] + r.now[1]) / 2;
  return { now, value: Math.max(now, (r.pot[0] + r.pot[1]) / 2 - 8) };
}

/** 今年の合同トライアウトで獲ったばかりの選手か（自由契約にするときは、1年分の年俸を払う） */
export const justSigned = (w: World, id: number): boolean => !!w.tryout?.signed.includes(id);

/** 開幕に必要な人数のうち、足りないもの（足りていれば空） */
export function openingShortfall(w: World): { label: string; have: number; need: number; group?: Group; rosterOnly: boolean }[] {
  const ps = mine(w);
  const roster = ps.filter((p) => p.contract === 'roster');
  const out: { label: string; have: number; need: number; group?: Group; rosterOnly: boolean }[] = [];
  const count = (list: Player[], g: Group) => list.filter((p) => groupOf(p) === g).length;
  if (roster.length < OPENING_MIN.roster.total) out.push({ label: '支配下', have: roster.length, need: OPENING_MIN.roster.total, rosterOnly: true });
  for (const g of ['P', 'C', 'F'] as const) {
    const have = count(roster, g);
    if (have < OPENING_MIN.roster[g]) out.push({ label: `支配下の${GROUP_LABEL[g]}`, have, need: OPENING_MIN.roster[g], group: g, rosterOnly: true });
  }
  for (const g of ['P', 'C', 'F'] as const) {
    const have = count(ps, g);
    if (have < OPENING_MIN.all[g]) out.push({ label: `${GROUP_LABEL[g]}（支配下＋育成）`, have, need: OPENING_MIN.all[g], group: g, rosterOnly: false });
  }
  return out;
}

/** 開幕に必要な人数の一覧（画面の表示用：今の人数と必要な人数） */
export function openingCounts(w: World): { label: string; have: number; need: number }[] {
  const ps = mine(w);
  const roster = ps.filter((p) => p.contract === 'roster');
  const c = (list: Player[], g: Group) => list.filter((p) => groupOf(p) === g).length;
  return [
    { label: '支配下', have: roster.length, need: OPENING_MIN.roster.total },
    ...(['P', 'C', 'F'] as const).map((g) => ({ label: GROUP_LABEL[g], have: c(ps, g), need: OPENING_MIN.all[g] })),
  ];
}

/**
 * 選手を入れるお金があるか。使える資金の中なら、いつでもよい。
 * 開幕に必要な人数がそろっていない間は、行き詰まらないように、手元の残高で払えればよい
 */
export function canAffordMember(w: World, cost: number): boolean {
  if (canAfford(w, cost)) return true;
  return openingShortfall(w).length > 0 && (w.finance?.balance ?? 0) >= cost;
}

/** 開幕に必要な人数に足りない分を自動で獲る（評価の高い順。使える資金を超える選手は避け、全員超えるなら年俸の安い順） */
export function autoFillTryout(w: World): void {
  const seen = new Map<number, number>();
  const value = (p: Player) => seen.get(p.id) ?? seen.set(p.id, tryoutValue(w, p).value).get(p.id)!;
  for (let guard = 0; guard < 200; guard++) {
    const short = openingShortfall(w);
    if (!short.length) return;
    const s = short[0];
    const rosterFull = mine(w).filter((x) => x.contract === 'roster').length >= ROSTER_LIMIT;
    const all = tryoutCandidates(w).filter((p) => (!s.group || groupOf(p) === s.group) && !returneeOf(w, p.id));
    if (!all.length) return;
    // 残りの人数で資金を分け、1人に使いすぎない
    const missing = short.reduce((n, x) => Math.max(n, x.need - x.have), 0);
    const limit = Math.max(0, availableFunds(w)) / missing;
    const payable = all.filter((p) => p.salary <= limit);
    const cands = payable.length ? payable.sort((a, b) => value(b) - value(a)) : all.sort((a, b) => a.salary - b.salary);
    // 支配下に空きがあれば支配下で、なければ育成で獲る
    const contract = s.rosterOnly || !rosterFull ? 'roster' : 'ikusei';
    if (signTryout(w, cands[0].id, contract)) return;
  }
}

/** 希望年俸を、相場から上下にずらす（年俸から本当の力を逆算できないようにする） */
export function blurSalary(rng: Rng, p: Player): void {
  const [lo, hi] = TRYOUT_SALARY_BLUR;
  p.salary = Math.max(MIN_SALARY_ROSTER, Math.round((salaryFor(p) * (lo + rng.next() * (hi - lo))) / 10) * 10);
}

/** 自由契約の選手を1人作る（力の高すぎる選手が出たら、作り直す） */
function freeAgent(w: World, rng: Rng, names: NameRegistry, spec: { pos: Player['mainPos']; role?: Player['role'] }): Player {
  for (let i = 0; ; i++) {
    const p = generatePlayer(rng, names, w.nextPlayerId++, { pos: spec.pos, role: spec.role ?? undefined, teamId: null, age: rng.int(TRYOUT_AGE[0], TRYOUT_AGE[1]), capShift: TRYOUT_CAP_SHIFT });
    if (overall(p) <= TRYOUT_MAX_OVERALL || i >= 20) {
      blurSalary(rng, p);
      return p;
    }
  }
}

/** 開幕に必要な人数をそろえる候補を選ぶ（回答待ちの人数も数え、断られる分を見込んで少し多めに）。まとめて条件を出すときの「おまかせ」 */
export function suggestFree(w: World, waiting: number[], ikusei = false): number[] {
  const wait = new Set(waiting);
  const list = tryoutCandidates(w).filter((p) => !wait.has(p.id) && !returneeOf(w, p.id) && w.talks?.[p.id]?.status !== 'over').map((p) => ({ p, v: tryoutValue(w, p).value, price: freeWish(w, p) * (1 + WARY_SALARY * wariness(w)) })).sort((a, b) => b.v - a.v);
  const out: number[] = [];
  const pend = w.players.filter((p) => wait.has(p.id));
  let money = availableFunds(w);
  for (const s of openingShortfall(w).filter((x) => x.group).concat(openingShortfall(w).filter((x) => !x.group))) {
    const fits = (p: Player) => !s.group || groupOf(p) === s.group;
    const have = [...pend, ...out.map((id) => list.find((x) => x.p.id === id)!.p)].filter(fits).length;
    let need = Math.ceil((s.need - s.have) * SUGGEST_EXTRA) - have;
    // 1人に使いすぎないよう、残りの人数で資金を分ける
    for (const x of list) {
      if (need <= 0) break;
      if (out.includes(x.p.id) || !fits(x.p) || x.price > money / Math.max(1, need)) continue;
      out.push(x.p.id);
      money -= x.price;
      need--;
    }
  }
  // 支配下で出せるのは、枠の空きの数まで
  return ikusei ? out : out.slice(0, offerRoom(w));
}

/** 回答が期限に間に合わない日か（足りない人数を、その場で獲れる） */
export const lastCall = (w: World): boolean => tryoutOpen(w) && !!w.offseason?.date && addDays(w.offseason.date, REPLY_DAYS[0]) > phaseDate(w.offseason, OFF_MARKET_END);

/** 期限の日の穴埋め：残った選手をその場で獲る。候補が足りなければ用意する（ここで必ず人数がそろう） */
export function emergencyFill(w: World, rng: Rng): void {
  // 元の年俸ではなく、今の希望額で契約する
  for (const p of tryoutCandidates(w)) p.salary = Math.min(p.salary, Math.round((freeWish(w, p) * (1 + WARY_SALARY * wariness(w))) / 10) * 10);
  autoFillTryout(w);
  for (let i = 0; i < 60 && openingShortfall(w).length; i++) {
    const g = openingShortfall(w)[0].group ?? 'P';
    const names = new NameRegistry(w.usedNames);
    const p = freeAgent(w, rng, names, g === 'P' ? { pos: 'P', role: 'RP' } : { pos: g === 'C' ? 'C' : 'OF' });
    p.salary = MIN_SALARY_ROSTER;
    w.players.push(p);
    w.tryout!.pool.push(p.id);
    w.usedNames = names.toArray();
    autoFillTryout(w);
  }
}

/** 毎年の合同トライアウトを開く：ほかの球団を自由契約になった選手と、足りない分の自由契約の選手 */
export function openYearlyTryout(w: World, rng: Rng): void {
  if (!w.teams.some((t) => t.id === w.userTeamId) || w.tryout) return;
  const own = new Set(w.offseason?.ownCut ?? []);
  const cut = new Set([...(w.offseason?.cutIds ?? []), ...own]);
  const info: NonNullable<NonNullable<World['tryout']>['info']> = {};
  const pool: number[] = [];
  for (const p of w.players) {
    if (!cut.has(p.id) || p.teamId != null) continue;
    p.retired = false;
    p.contract = 'roster';
    delete p.ikuseiFrom;
    info[p.id] = { last: Math.max(MIN_SALARY_ROSTER, p.salary), fans: [], ...(own.has(p.id) ? { own: true } : {}) };
    pool.push(p.id);
  }
  const names = new NameRegistry(w.usedNames);
  const slots = ROSTER_TEMPLATE.map((t) => [t, t.count] as const);
  // 自球団が出した選手は獲り直せないので、候補の数には入れない
  while (pool.filter((id) => !own.has(id)).length < YEARLY_TRYOUT_POOL) {
    const t = rng.weighted(slots);
    const p = freeAgent(w, rng, names, { pos: t.pos, role: t.role });
    w.players.push(p);
    pool.push(p.id);
  }
  w.usedNames = names.toArray();
  w.tryout = { pool, signed: [], info };
  joinReturnees(w);
}

/** 合同トライアウトの候補の捕手が少なければ足す（何度呼んでもよい。途中のセーブにも使う） */
export function topUpCatchers(w: World, rng: Rng): void {
  if (!w.tryout) return;
  const names = new NameRegistry(w.usedNames);
  for (let have = tryoutCandidates(w).filter((p) => p.mainPos === 'C').length; have < TRYOUT_MIN_CATCHERS; have++) {
    const p = freeAgent(w, rng, names, { pos: 'C' });
    w.players.push(p);
    w.tryout.pool.push(p.id);
  }
  w.usedNames = names.toArray();
}

/** 戦力の整理を終えるとき：獲らなかった候補はいなくなる（引退扱い） */
export function closeTryout(w: World): void {
  if (!w.tryout) return;
  for (const p of freePlayers(w)) p.retired = true;
  w.tryout = undefined;
}
