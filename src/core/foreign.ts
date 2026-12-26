// 助っ人外国人：候補の用意、能力の報告、獲得（自球団・AI球団）
import {
  AI_FOREIGN_EARLY, AI_FOREIGN_KEEP, AI_FOREIGN_MIDSEASON, AI_FOREIGN_NEED, AI_FOREIGN_OVERPAID, AI_FOREIGN_PRICE, AI_FOREIGN_NOISE, AI_FOREIGN_TARGET, FOREIGN_AGE, FOREIGN_BONUS_RATE, FOREIGN_CAP_SD, FOREIGN_CAP_SHIFT, FOREIGN_EVAL_NOISE,
  FOREIGN_POOL, FOREIGN_POSITIONS, FOREIGN_WIDTH, SIGNING_DEADLINE,
} from '../config/foreign';
import { ROSTER_LIMIT } from '../config/league';
import { scoutReport, todayOf, type ScoutReport } from './draft';
import { clubPay } from './clubs';
import { dataWidthFactor } from './facilities';
import { availableFunds, pay, registerJoin } from './finance';
import { generatePlayer } from './generate/player';
import { fullName } from './labels';
import { NameRegistry } from './names';
import { overall } from './ratings';
import type { Rng } from './rng';
import { foreignSalary } from './salary';
import { regionWidth } from './scouts';
import { teamNeed, tradeGroup } from './trade';
import { aiTrimRoster, rosterOf } from './transfer';
import type { ScoutInfo, World } from './season/types';
import type { MainPos, PitcherRole, Player } from './types';

export const foreignCount = (w: World, teamId: number) => rosterOf(w, teamId).filter((p) => p.foreign).length;

/** 助っ人を1人作る（teamId が null なら候補） */
export function makeForeigner(rng: Rng, names: NameRegistry, id: number, teamId: number | null, spec?: { pos: MainPos; role?: PitcherRole }): Player {
  const s = spec ?? rng.weighted(FOREIGN_POSITIONS);
  return generatePlayer(rng, names, id, { ...s, teamId, foreign: true, age: rng.int(FOREIGN_AGE[0], FOREIGN_AGE[1]), capShift: FOREIGN_CAP_SHIFT + rng.normal(0, FOREIGN_CAP_SD) });
}

/** 候補を作り直す（毎年、年度を締めたとき） */
export function refreshForeignPool(w: World, rng: Rng): void {
  const names = new NameRegistry(w.usedNames);
  const candidates: Player[] = [];
  const scout: Record<number, ScoutInfo> = {};
  for (let i = 0; i < FOREIGN_POOL; i++) {
    const p = makeForeigner(rng, names, w.nextPlayerId++, null);
    // 評価は実力とずれることがあり、年俸はその評価で決まる
    p.salary = foreignSalary(overall(p) + rng.normal(0, FOREIGN_EVAL_NOISE));
    const keys = p.pitch ? ['velocity', 'control', 'breaking', 'stamina'] : ['contact', 'power', 'speed', 'defense'];
    scout[p.id] = { visits: 0, offsets: Object.fromEntries(keys.flatMap((k) => [[k, rng.next()], [`cap:${k}`, rng.next()]])) };
    candidates.push(p);
  }
  w.usedNames = names.toArray();
  w.foreign = { candidates, scout };
}

/** 能力の報告（海外のスカウトとデータ分析室で、幅が狭まる） */
export function foreignReport(w: World, p: Player): ScoutReport {
  return scoutReport({ scout: w.foreign?.scout ?? {} }, p, FOREIGN_WIDTH * regionWidth(w, 'overseas') * dataWidthFactor(w));
}

export const foreignBonus = (p: Player) => Math.round((p.salary * FOREIGN_BONUS_RATE) / 100) * 100;

/** 補強（助っ人・トレード）ができる時期か。できないときは理由 */
export function marketClosed(w: World): string | null {
  if (w.offseason) return w.offseason.phase === 'roster' ? null : 'ストーブリーグの「戦力の整理」のときに行えます';
  if (w.season.postseason || w.season.finished) return 'シーズンが終わったので、次はストーブリーグの「戦力の整理」のときに行えます';
  return todayOf(w).slice(5) > SIGNING_DEADLINE ? '今年の期限（7月31日）を過ぎました。次はストーブリーグに行えます' : null;
}

/** 入団させる（契約金は呼ぶ側で払う） */
function join(w: World, p: Player, teamId: number): void {
  p.teamId = teamId;
  p.level = 'farm';
  w.players.push(p);
  registerJoin(w, p.id, teamId);
  w.foreign!.candidates = w.foreign!.candidates.filter((x) => x.id !== p.id);
}

/** 自球団が獲得する */
export function signForeigner(w: World, id: number): string | null {
  const why = marketClosed(w);
  if (why) return why;
  const p = w.foreign?.candidates.find((x) => x.id === id);
  if (!p) return '候補にいない選手です';
  if (rosterOf(w, w.userTeamId).length >= ROSTER_LIMIT) return `支配下は${ROSTER_LIMIT}人までです`;
  const bonus = foreignBonus(p);
  if (availableFunds(w) < bonus + p.salary) return '使える資金が足りません（契約金と年俸の分が必要です）';
  join(w, p, w.userTeamId);
  pay(w, `契約金（${fullName(p)}）`, -bonus);
  w.season.news.unshift({ date: todayOf(w), text: `${fullName(p)}（${p.birthPref}）を獲得しました` });
  return null;
}

/** 他球団が助っ人を1人獲る：契約金と年俸を払える中から、足りないポジションを重く見て選ぶ */
function aiSign(w: World, rng: Rng, teamId: number): boolean {
  const have = rosterOf(w, teamId).filter((p) => p.foreign);
  const pitchers = have.filter((p) => p.pitch).length;
  const funds = availableFunds(w, teamId);
  // 投手と野手が片寄らないようにする（一軍の外国人枠を使い切れるように）
  const pool = (w.foreign?.candidates ?? []).filter((p) => p.salary + foreignBonus(p) <= funds && (p.pitch ? pitchers < 3 : have.length - pitchers < 3));
  if (!pool.length) return false;
  const noise = AI_FOREIGN_NOISE * dataWidthFactor(w, teamId);
  const best = pool.map((p) => {
    const seen = overall(p) + rng.normal(0, noise);
    return { p, seen, v: seen + (teamNeed(w, teamId, tradeGroup(p)) - 1) * AI_FOREIGN_NEED - p.salary / AI_FOREIGN_PRICE };
  }).filter((x) => x.seen >= AI_FOREIGN_KEEP).sort((a, b) => b.v - a.v)[0];
  if (!best) return false;
  join(w, best.p, teamId);
  clubPay(w, teamId, 'market', -foreignBonus(best.p));
  // 枠を超えたら、総合のいちばん低い選手を外す
  aiTrimRoster(w, teamId);
  return true;
}

/** 他球団の補強（ストーブリーグ）：目標の人数まで。early なら自球団と並行して動く分（1枠ごとに決まった確率で先に獲る） */
export function aiForeignOffseason(w: World, rng: Rng, early = false): void {
  for (const t of rng.shuffle(w.teams.filter((x) => x.id !== w.userTeamId))) {
    for (let i = foreignCount(w, t.id); i < AI_FOREIGN_TARGET; i++) if ((!early || rng.chance(AI_FOREIGN_EARLY)) && !aiSign(w, rng, t.id)) break;
  }
}

/** AI球団のシーズン中の補強（月に1回）。期限を過ぎたら候補を片付ける */
export function aiForeignMonthly(w: World, rng: Rng, date: string): void {
  if (!w.foreign) return;
  if (date.slice(5) > SIGNING_DEADLINE) return void (w.foreign = undefined);
  for (const t of w.teams) if (t.id !== w.userTeamId && foreignCount(w, t.id) < AI_FOREIGN_TARGET && rng.chance(AI_FOREIGN_MIDSEASON)) aiSign(w, rng, t.id);
}

/** 他球団が手放す助っ人か（総合が低いか、力に対して年俸が高すぎる） */
export const aiDropsForeigner = (p: Player) => !!p.foreign && (overall(p) < AI_FOREIGN_KEEP || p.salary > foreignSalary(overall(p)) * AI_FOREIGN_OVERPAID);
