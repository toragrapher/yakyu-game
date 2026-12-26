// 育成選手の支配下登録：シーズン中は7月31日まで（現実の制度と同じ）。オフはドラフトの後ならいつでも
import { MIN_SALARY_ROSTER } from '../config/budget';
import { IKUSEI_PROMOTE } from '../config/contract';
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

/** 今は支配下に上げられない理由（時期だけを見る） */
export function promoteClosed(w: World): string | null {
  if (w.offseason) return w.offseason.phase === 'draft' ? 'ドラフト会議が終わってから行えます' : w.offseason.phase === 'contracts' ? '契約更改が終わってから行えます' : null;
  if (w.season.finished || w.season.postseason) return 'シーズンが終わったので、年度を締めてから行えます';
  return todayOf(w).slice(5) > SIGNING_DEADLINE ? '今年の支配下登録の期限（7月31日）を過ぎました。次は年度を締めてから行えます' : null;
}
/** その選手を上げられない理由 */
export function promoteProblem(w: World, p: Player): string | null {
  if (p.contract !== 'ikusei' || p.teamId == null || p.retired) return '育成選手ではありません';
  return promoteClosed(w) ?? (rosterOf(w, p.teamId).length >= ROSTER_LIMIT ? `支配下は${ROSTER_LIMIT}人までです。枠を空けてから上げてください` : null);
}

function register(w: World, p: Player): void {
  p.contract = 'roster';
  p.salary = Math.max(p.salary, MIN_SALARY_ROSTER);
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
