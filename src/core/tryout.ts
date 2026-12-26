// ストーブリーグの合同トライアウト（毎年、戦力の整理の間）：自由契約の候補から、足りない選手を獲る
// あわせて、開幕に必要な人数（一軍と二軍の試合が組める人数）を確かめる
import { MIN_SALARY_IKUSEI, MIN_SALARY_ROSTER } from '../config/budget';
import { TRYOUT_AGE, TRYOUT_CAP_SHIFT, TRYOUT_MIN_CATCHERS, YEARLY_TRYOUT_POOL } from '../config/founding';
import { ROSTER_TEMPLATE } from '../config/generate';
import { OPENING_MIN, ROSTER_LIMIT } from '../config/league';
import { generatePlayer } from './generate/player';
import { NameRegistry } from './names';
import type { Rng } from './rng';
import { salaryFor } from './salary';
import { availableFunds, canAfford } from './finance';
import { overall, potentialOverall } from './ratings';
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
  return w.players.filter((p) => pool.has(p.id) && p.teamId == null && !p.retired);
}

/** 合同トライアウトで獲った選手 */
export function tryoutSigned(w: World): Player[] {
  if (!w.tryout) return [];
  const signed = new Set(w.tryout.signed);
  return w.players.filter((p) => signed.has(p.id) && p.teamId === w.userTeamId);
}

/** 獲る（支配下か育成か）。できないときは理由 */
export function signTryout(w: World, id: number, contract: 'roster' | 'ikusei'): string | null {
  if (!tryoutOpen(w)) return '今は合同トライアウトの期間ではありません';
  const p = tryoutCandidates(w).find((x) => x.id === id);
  if (!p) return '候補にいない選手です';
  if (contract === 'roster' && mine(w).filter((x) => x.contract === 'roster').length >= ROSTER_LIMIT) return `支配下は${ROSTER_LIMIT}人までです`;
  // 開幕に必要な人数にまだ足りないポジションなら、資金が足りなくても獲れる
  const needed = openingShortfall(w).some((s) => !s.group || s.group === groupOf(p));
  if (contract === 'roster' && !needed && !canAfford(w, Math.max(p.salary, MIN_SALARY_ROSTER))) return '使える資金が足りません（年俸の分が必要です）';
  p.teamId = w.userTeamId;
  p.contract = contract;
  p.level = 'farm';
  p.salary = contract === 'ikusei' ? MIN_SALARY_IKUSEI : Math.max(p.salary, MIN_SALARY_ROSTER);
  w.tryout!.signed.push(id);
  return null;
}

/** 獲ったのを取り消す（戦力の整理を終えるまで） */
export function unsignTryout(w: World, id: number): void {
  if (!tryoutOpen(w)) return;
  const i = w.tryout!.signed.indexOf(id);
  if (i < 0) return;
  w.tryout!.signed.splice(i, 1);
  const p = w.players.find((x) => x.id === id)!;
  p.teamId = null;
}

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
  const value = (p: Player) => Math.max(overall(p), potentialOverall(p) - 8);
  for (let guard = 0; guard < 200; guard++) {
    const short = openingShortfall(w);
    if (!short.length) return;
    const s = short[0];
    const rosterFull = mine(w).filter((x) => x.contract === 'roster').length >= ROSTER_LIMIT;
    const all = tryoutCandidates(w).filter((p) => !s.group || groupOf(p) === s.group);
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

/** 毎年の合同トライアウトを開く：ほかの球団を自由契約になった選手と、足りない分の自由契約の選手 */
export function openYearlyTryout(w: World, rng: Rng): void {
  if (!w.teams.some((t) => t.id === w.userTeamId) || w.tryout) return;
  const cut = new Set(w.offseason?.cutIds ?? []);
  const pool: number[] = [];
  for (const p of w.players) {
    if (!cut.has(p.id) || p.teamId != null) continue;
    p.retired = false;
    p.contract = 'roster';
    p.salary = salaryFor(p);
    pool.push(p.id);
  }
  const names = new NameRegistry(w.usedNames);
  const slots = ROSTER_TEMPLATE.map((t) => [t, t.count] as const);
  while (pool.length < YEARLY_TRYOUT_POOL) {
    const t = rng.weighted(slots);
    const p = generatePlayer(rng, names, w.nextPlayerId++, { pos: t.pos, role: t.role, teamId: null, age: rng.int(TRYOUT_AGE[0], TRYOUT_AGE[1]), capShift: TRYOUT_CAP_SHIFT });
    w.players.push(p);
    pool.push(p.id);
  }
  w.usedNames = names.toArray();
  w.tryout = { pool, signed: [] };
}

/** 合同トライアウトの候補の捕手が少なければ足す（何度呼んでもよい。途中のセーブにも使う） */
export function topUpCatchers(w: World, rng: Rng): void {
  if (!w.tryout) return;
  const names = new NameRegistry(w.usedNames);
  for (let have = tryoutCandidates(w).filter((p) => p.mainPos === 'C').length; have < TRYOUT_MIN_CATCHERS; have++) {
    const p = generatePlayer(rng, names, w.nextPlayerId++, { pos: 'C', teamId: null, age: rng.int(TRYOUT_AGE[0], TRYOUT_AGE[1]), capShift: TRYOUT_CAP_SHIFT });
    w.players.push(p);
    w.tryout.pool.push(p.id);
  }
  w.usedNames = names.toArray();
}

/** 戦力の整理を終えるとき：獲らなかった候補はいなくなる（引退扱い） */
export function closeTryout(w: World): void {
  if (!w.tryout) return;
  for (const p of tryoutCandidates(w)) p.retired = true;
  w.tryout = undefined;
}
