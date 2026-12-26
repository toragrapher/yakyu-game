// 故障：試合の後に起きるかどうかを決め、一軍の代わりの選手を入れる
import {
  INJURY_AGE_FROM, INJURY_DROP_ABILITIES, INJURY_FATIGUE, INJURY_KINDS, INJURY_OFFSEASON_DAYS, INJURY_PER_AGE, INJURY_PER_GAME, INJURY_PER_PITCH, INJURY_TURF,
} from '../config/injury';
import { FOREIGN_FIRST_TEAM_LIMIT } from '../config/league';
import { healFactor, injuryFactor } from './facilities';
import { fullName } from './labels';
import { Rng } from './rng';
import { foreignOnFirst, rosterValue } from './season/roster';
import type { World } from './season/types';
import type { GameResult } from './sim/types';
import type { Player } from './types';

/** 故障の判定用の乱数（試合の乱数とは分ける） */
function injuryRng(w: World, date: string, homeId: number, level: string): Rng {
  let h = w.seed ^ 0x1b873593;
  for (const c of `${date}:${homeId}:${level}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return new Rng(h >>> 0);
}

/** 故障させる（日数は医療室の効果を含む） */
export function injure(w: World, rng: Rng, p: Player, date: string): void {
  const kind = rng.weighted(INJURY_KINDS.map((k) => [k, k.weight] as const));
  const days = Math.max(3, Math.round(rng.int(kind.days[0], kind.days[1]) * healFactor(w, p.teamId)));
  p.injury = { name: rng.pick(p.mainPos === 'P' ? kind.pitch : kind.bat), days };
  if (kind.drop) {
    const cur = (p.pitch ?? p.bat) as unknown as Record<string, number>;
    for (const k of rng.shuffle(Object.keys(cur)).slice(0, INJURY_DROP_ABILITIES)) cur[k] = Math.max(1, cur[k] - rng.int(1, kind.drop));
  }
  if (p.teamId === w.userTeamId) w.season.news.unshift({ date, text: `【故障】${fullName(p)}が${p.injury.name}で離脱しました（復帰まで約${days}日）` });
}

/** 試合に出た選手が故障するか */
export function rollInjuries(w: World, r: GameResult, date: string, players: Map<number, Player>, level: string): void {
  const rng = injuryRng(w, date, r.homeId, level);
  const turf = w.teams.find((t) => t.id === r.homeId)?.stadium.turf === 'artificial' ? INJURY_TURF : 1;
  const risk = (p: Player) => (1 + (p.fatigue / 100) * INJURY_FATIGUE) * (1 + Math.max(0, p.age - INJURY_AGE_FROM) * INJURY_PER_AGE) * injuryFactor(w, p.teamId);
  for (const s of [0, 1] as const) {
    for (const b of r.batting[s]) {
      const p = players.get(b.playerId);
      if (p && !p.injury && p.mainPos !== 'P' && b.pos !== 'PH' && b.pa > 0 && rng.chance(INJURY_PER_GAME * risk(p) * turf)) injure(w, rng, p, date);
    }
    for (const x of r.pitching[s]) {
      const p = players.get(x.playerId);
      if (p && !p.injury && rng.chance(INJURY_PER_PITCH * x.pitches * risk(p))) injure(w, rng, p, date);
    }
  }
}

/** 日がたって回復する */
export function healInjuries(w: World, days: number, date: string): void {
  for (const p of w.players) {
    if (!p.injury) continue;
    p.injury.days -= days;
    if (p.injury.days > 0) continue;
    if (p.teamId === w.userTeamId && !p.retired) w.season.news.unshift({ date, text: `${fullName(p)}が${p.injury.name}から復帰しました` });
    delete p.injury;
  }
}

/** オフシーズンの間の回復 */
export function healOffseason(w: World): void {
  for (const p of w.players) if (p.injury && (p.injury.days -= INJURY_OFFSEASON_DAYS) <= 0) delete p.injury;
}

const groupOf = (p: Player) => (p.mainPos === 'P' ? (p.role === 'SP' ? 'SP' : 'RP') : p.mainPos === 'C' ? 'C' : 'F');

/** 一軍の故障者を二軍に回し、同じ役割の元気な選手を一軍に上げる */
export function coverInjuries(w: World, teamId: number, date: string): void {
  const ids = w.season.firstTeam[teamId];
  if (!ids) return;
  const byId = new Map(w.players.filter((p) => p.teamId === teamId && !p.retired).map((p) => [p.id, p]));
  const hurt = ids.map((id) => byId.get(id)).filter((p): p is Player => !!p?.injury);
  for (const down of hurt) {
    const free = [...byId.values()].filter((p) => !ids.includes(p.id) && p.contract === 'roster' && !p.injury && (p.mainPos === 'P') === (down.mainPos === 'P')
      && (!p.foreign || down.foreign || foreignOnFirst(w, teamId) < FOREIGN_FIRST_TEAM_LIMIT));
    const same = free.filter((p) => groupOf(p) === groupOf(down));
    // 捕手の代わりは捕手だけ。ほかは同じ役割を優先し、いなければ近い役割から選ぶ
    const cands = same.length ? same : down.mainPos === 'C' ? [] : free;
    // 二軍に落としてから日の浅い選手は、ほかにいないときだけ上げる
    const ready = cands.filter((p) => !(w.season.recallAfter[p.id] && date < w.season.recallAfter[p.id]));
    const up = (ready.length ? ready : cands).sort((a, b) => rosterValue(w, b) - rosterValue(w, a))[0];
    if (!up) continue;
    ids.splice(ids.indexOf(down.id), 1, up.id);
    down.level = 'farm';
    up.level = 'first';
    if (teamId === w.userTeamId) w.season.news.unshift({ date, text: `${fullName(down)}の離脱で、${fullName(up)}を一軍に登録しました` });
  }
}
