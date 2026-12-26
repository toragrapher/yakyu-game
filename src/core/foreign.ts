// 助っ人外国人：候補の用意、能力の報告、獲得（自球団・AI球団）
import {
  AI_FOREIGN_KEEP, AI_FOREIGN_MIDSEASON, AI_FOREIGN_NEED, AI_FOREIGN_OVERPAID, AI_FOREIGN_PRICE, AI_FOREIGN_NOISE, AI_FOREIGN_TARGET, FOREIGN_AGE, FOREIGN_BONUS_RATE, FOREIGN_CAP_SD, FOREIGN_CAP_SHIFT, FOREIGN_EVAL_NOISE,
  FOREIGN_POOL, FOREIGN_POSITIONS, FOREIGN_WIDTH, SIGNING_DEADLINE,
} from '../config/foreign';
import { OFF_MARKET_END } from '../config/calendar';
import { AI_FOREIGN_TWO_YEARS } from '../config/deal';
import { AI_FOREIGN_WEEKLY } from '../config/negotiation';
import { phaseDate } from './calendar';
import { setDeal } from './deal';
import { daysBetween } from './season/dates';
import { scoutReport, todayOf, type ScoutReport } from './draft';
import { clubPay } from './clubs';
import { dataWidthFactor } from './facilities';
import { noteTransfer } from './awakening';
import { noteMove } from './career';
import { availableFunds, registerJoin } from './finance';
import { ensureNumbers } from './numbers';
import { generatePlayer } from './generate/player';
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
  const off = w.offseason;
  if (off) return off.phase === 'camp' ? '今年の1月31日の期限を過ぎました。次は開幕してから行えます' : off.phase === 'draft' ? 'ドラフト会議が終わってから行えます' : null;
  if (w.season.postseason || w.season.finished) return 'シーズンが終わったので、次は年度を締めてから（1月31日まで）行えます';
  return todayOf(w).slice(5) > SIGNING_DEADLINE ? '今年の期限（7月31日）を過ぎました。次は年度を締めてから行えます' : null;
}

/** 今の期限までの残り日数（閉まっていれば null） */
export function daysToDeadline(w: World): number | null {
  if (marketClosed(w)) return null;
  const off = w.offseason;
  return daysBetween(todayOf(w), off ? phaseDate(off, OFF_MARKET_END) : `${w.season.year}-${SIGNING_DEADLINE}`);
}

/** 入団させる（契約金は呼ぶ側で払う） */
export function joinForeign(w: World, p: Player, teamId: number): void {
  p.teamId = teamId;
  p.level = 'farm';
  w.players.push(p);
  noteMove(w, p, teamId, '入団');
  noteTransfer(p, todayOf(w), false);
  ensureNumbers(w);
  registerJoin(w, p.id, teamId);
  w.foreign!.candidates = w.foreign!.candidates.filter((x) => x.id !== p.id);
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
  joinForeign(w, best.p, teamId);
  setDeal(w, best.p, rng.chance(AI_FOREIGN_TWO_YEARS) ? 2 : 1);
  clubPay(w, teamId, 'market', -foreignBonus(best.p));
  // 枠を超えたら、総合のいちばん低い選手を外す
  aiTrimRoster(w, teamId);
  return true;
}

/** 他球団の補強（オフの1週間ごと）：空いている枠を、少しずつ埋める */
export function aiForeignWeekly(w: World, rng: Rng): void {
  if (!w.foreign) return;
  for (const t of rng.shuffle(w.teams.filter((x) => x.id !== w.userTeamId))) {
    for (let i = foreignCount(w, t.id); i < AI_FOREIGN_TARGET; i++) if (rng.chance(AI_FOREIGN_WEEKLY) && !aiSign(w, rng, t.id)) break;
  }
}

/** 他球団の補強（オフの最後）：目標の人数まで */
export function aiForeignOffseason(w: World, rng: Rng): void {
  for (const t of rng.shuffle(w.teams.filter((x) => x.id !== w.userTeamId))) {
    for (let i = foreignCount(w, t.id); i < AI_FOREIGN_TARGET; i++) if (!aiSign(w, rng, t.id)) break;
  }
}

/** AI球団のシーズン中の補強（月に1回）。期限を過ぎたら候補を片付ける */
export function aiForeignMonthly(w: World, rng: Rng, date: string): void {
  if (!w.foreign) return;
  if (date.slice(5) > SIGNING_DEADLINE) return void (w.foreign = undefined);
  for (const t of w.teams) if (t.id !== w.userTeamId && foreignCount(w, t.id) < AI_FOREIGN_TARGET && rng.chance(AI_FOREIGN_MIDSEASON)) aiSign(w, rng, t.id);
}

/** 他球団が手放す助っ人か（総合が低いか、力に対して年俸が高すぎる） */
export const aiDropsForeigner = (p: Player) => !!p.foreign && !p.deal && (overall(p) < AI_FOREIGN_KEEP || p.salary > foreignSalary(overall(p)) * AI_FOREIGN_OVERPAID);
