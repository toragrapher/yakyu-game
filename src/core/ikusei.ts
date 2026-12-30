// 育成選手の支配下登録：シーズン中は7月31日まで（現実の制度と同じ）。オフはドラフトの後ならいつでも
import { pendingJoins } from './room';
import { MIN_SALARY_ROSTER } from '../config/budget';
import { IKUSEI_PROMOTE } from '../config/contract';
import { IKUSEI_YEARS } from '../config/growth';
import { SIGNING_DEADLINE } from '../config/foreign';
import { ROSTER_LIMIT } from '../config/league';
import { noteMove } from './career';
import { todayOf } from './draft';
import { fullName } from './labels';
import { ensureNumbers } from './numbers';
import { rosterValue } from './season/roster';
import type { World } from './season/types';
import { rosterOf } from './transfer';
import type { Player } from './types';

/** 育成契約を始める（これから始まる年、シーズン中なら今の年を1年目と数える） */
export function startIkusei(w: World, p: Player): void {
  p.contract = 'ikusei';
  p.ikuseiFrom = w.offseason ? w.offseason.year + 1 : w.season.finished ? w.season.year + 1 : w.season.year;
}
/** 支配下の選手にする */
export function toRoster(p: Player): void {
  p.contract = 'roster';
  p.salary = Math.max(p.salary, MIN_SALARY_ROSTER);
  delete p.ikuseiFrom;
}
/** 育成契約で終えたシーズンの数（始まりの記録がない選手は、プロの年数で数える） */
export function ikuseiYears(w: World, p: Player): number {
  if (p.contract !== 'ikusei') return 0;
  const last = w.offseason ? w.offseason.year : w.season.finished ? w.season.year : w.season.year - 1;
  return p.ikuseiFrom == null ? p.proYears : Math.max(0, last - p.ikuseiFrom + 1);
}
/** 育成の期限（3年）を終えて、支配下にするか自由契約にするかを決める選手か */
export const ikuseiDue = (w: World, p: Player): boolean => ikuseiYears(w, p) >= IKUSEI_YEARS;
export const dueIkusei = (w: World, teamId: number): Player[] => w.players.filter((p) => p.teamId === teamId && !p.retired && p.contract === 'ikusei' && ikuseiDue(w, p));

/** 自球団の育成の期限を知らせる：開幕と7月は今年が最後の選手、年度を締めたときは期限を終えた選手 */
export function noteIkuseiLimit(w: World, date: string): void {
  const list = w.offseason ? dueIkusei(w, w.userTeamId) : w.players.filter((p) => p.teamId === w.userTeamId && !p.retired && p.contract === 'ikusei' && ikuseiYears(w, p) === IKUSEI_YEARS - 1);
  if (!list.length) return;
  const names = list.map(fullName).join('、');
  w.season.news.unshift({ date, text: w.offseason ? `【育成】${names}が、育成契約の${IKUSEI_YEARS}年を終えました。戦力の整理を終えるまでに、支配下にするか自由契約にするかを決めてください`
    : `【育成】${names}は、今年が育成契約の最後の年です（支配下に上げられるのは7月31日まで。その後は、シーズンが終わってから決めます）` });
}

/** 今は支配下に上げられない理由（時期だけを見る） */
export function promoteClosed(w: World): string | null {
  if (w.offseason) return w.offseason.phase === 'draft' ? 'ドラフト会議が終わってから行えます' : w.offseason.phase === 'contracts' ? '契約更改が終わってから行えます' : null;
  if (w.season.finished || w.season.postseason) return 'シーズンが終わったので、年度を締めてから行えます';
  return todayOf(w).slice(5) > SIGNING_DEADLINE ? '今年の支配下登録の期限（7月31日）を過ぎました。次は年度を締めてから行えます' : null;
}
/** その選手を上げられない理由 */
export function promoteProblem(w: World, p: Player): string | null {
  if (p.contract !== 'ikusei' || p.teamId == null || p.retired) return '育成選手ではありません';
  const wait = p.teamId === w.userTeamId ? pendingJoins(w) : 0;
  return promoteClosed(w) ?? (rosterOf(w, p.teamId).length + wait >= ROSTER_LIMIT ? `支配下は${ROSTER_LIMIT}人までです${wait ? `（回答待ち${wait}人を含む）` : ''}。枠を空けてから上げてください` : null);
}

function register(w: World, p: Player): void {
  toRoster(p);
  p.attachment = Math.min(100, p.attachment + IKUSEI_PROMOTE.attachment);
  noteMove(w, p, p.teamId!, '育成から支配下へ');
}

/** 自球団の育成選手を支配下に上げる（背番号も2桁に変わる） */
export function promoteIkusei(w: World, id: number): string | null {
  const p = w.players.find((x) => x.id === id);
  if (!p || p.teamId !== w.userTeamId) return '自球団の選手ではありません';
  const why = promoteProblem(w, p);
  if (why) return why;
  register(w, p);
  if (w.offseason) (w.offseason.promoted ??= []).push(p.id);
  ensureNumbers(w);
  w.season.news.unshift({ date: todayOf(w), text: `【支配下】${fullName(p)}を育成から支配下に登録しました（背番号${p.no}）` });
  return null;
}

/** 他球団（月に1回、期限まで）：一軍の同じ役割の選手に力が近づいた育成選手を、枠があれば上げる */
export function aiPromote(w: World, date: string): void {
  if (date.slice(5) > SIGNING_DEADLINE) return;
  const role = (p: Player) => (p.mainPos === 'P' ? (p.role === 'SP' ? 'SP' : 'RP') : 'F');
  let up = false;
  for (const t of w.teams) {
    if (t.id === w.userTeamId) continue;
    const team = w.players.filter((p) => p.teamId === t.id && !p.retired);
    const best = team.filter((p) => p.contract === 'ikusei' && !p.injury).sort((a, b) => rosterValue(w, b) - rosterValue(w, a))[0];
    if (!best || rosterOf(w, t.id).length >= ROSTER_LIMIT) continue;
    const first = team.filter((p) => p.level === 'first' && role(p) === role(best)).map((p) => rosterValue(w, p));
    if (!first.length || rosterValue(w, best) < Math.min(...first) - IKUSEI_PROMOTE.gap) continue;
    register(w, best);
    up = true;
    w.season.news.unshift({ date, text: `【支配下】${t.shortName}の${fullName(best)}が、育成から支配下に登録されました` });
  }
  if (up) ensureNumbers(w);
}
