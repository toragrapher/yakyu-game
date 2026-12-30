// 故障：試合の後に起きるかどうかを決め、一軍の代わりの選手を入れる
import { SUB_LOAD } from '../config/ops';
import {
  INJURY_AGE_FROM, INJURY_DROP_ABILITIES, INJURY_FATIGUE, INJURY_KINDS, INJURY_OFFSEASON_DAYS, INJURY_PER_AGE, INJURY_PER_GAME, INJURY_PER_PITCH, INJURY_TURF,
} from '../config/injury';
import { healFactor, injuryFactor } from './facilities';
import { abilitiesOf } from './abilities';
import { describeChange } from './abilityNews';
import { fullName } from './labels';
import { isPriority } from './priority';
import { overall } from './ratings';
import { Rng } from './rng';
import { bringBack, fillForeign, noteForeignGap } from './season/roster';
import type { World } from './season/types';
import { pickReplacement } from './transfer';
import type { GameResult } from './sim/types';
import type { Player } from './types';
import { wearFactor } from './wear';

/** 故障の判定用の乱数（試合の乱数とは分ける） */
function injuryRng(w: World, date: string, homeId: number, level: string): Rng {
  let h = w.seed ^ 0x1b873593;
  for (const c of `${date}:${homeId}:${level}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return new Rng(h >>> 0);
}

/** 故障させる（日数は医療室の効果を含む） */
export function injure(w: World, rng: Rng, p: Player, date: string): void {
  const kind = rng.weighted(INJURY_KINDS.map((k) => [k, k.weight] as const));
  const days = Math.max(3, Math.round(rng.int(kind.days[0], kind.days[1]) * healFactor(w, p.teamId) * wearFactor(p, 'heal')));
  p.injury = { name: rng.pick(p.mainPos === 'P' ? kind.pitch : kind.bat), days };
  const before = { ab: { ...abilitiesOf(p) }, ovr: overall(p) };
  if (kind.drop) {
    const cur = (p.pitch ?? p.bat) as unknown as Record<string, number>;
    for (const k of rng.shuffle(Object.keys(cur)).slice(0, INJURY_DROP_ABILITIES)) cur[k] = Math.max(1, cur[k] - rng.int(1, kind.drop));
  }
  if (p.teamId !== w.userTeamId) return;
  const change = describeChange(p, before);
  if (change?.big) w.season.news.unshift({ date, text: `${change.text}（故障の影響）`, kind: 'down' });
  w.season.news.unshift({ date, text: `【故障】${fullName(p)}が${p.injury.name}で離脱しました（復帰まで約${days}日）` });
}

/** 試合に出た選手が故障するか */
export function rollInjuries(w: World, r: GameResult, date: string, players: Map<number, Player>, level: string): void {
  const rng = injuryRng(w, date, r.homeId, level);
  const turf = w.teams.find((t) => t.id === r.homeId)?.stadium.turf === 'artificial' ? INJURY_TURF : 1;
  const risk = (p: Player) => (1 + (p.fatigue / 100) * INJURY_FATIGUE) * (1 + Math.max(0, p.age - INJURY_AGE_FROM) * INJURY_PER_AGE) * injuryFactor(w, p.teamId) * wearFactor(p, 'injury');
  for (const s of [0, 1] as const) {
    for (const b of r.batting[s]) {
      const p = players.get(b.playerId);
      if (p && !p.injury && p.mainPos !== 'P' && b.pos !== 'PH' && b.pa > 0 && rng.chance(INJURY_PER_GAME * (b.sub ? SUB_LOAD : 1) * risk(p) * turf)) injure(w, rng, p, date);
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
    const was = p.injury.first;
    delete p.injury;
    // 優先して使う選手は、けがで外れたときと同じように、自動で一軍に戻す
    if (!was || p.retired || p.teamId == null || !isPriority(w, p)) continue;
    const r = bringBack(w, p, date);
    if (r.ok && p.teamId === w.userTeamId) w.season.news.unshift({ date, text: `優先して使う${fullName(p)}を一軍に登録し直しました${r.down ? `（${fullName(r.down)}は二軍へ）` : ''}` });
  }
}

/** オフシーズンの間の回復 */
export function healOffseason(w: World): void {
  for (const p of w.players) if (p.injury && (p.injury.days -= INJURY_OFFSEASON_DAYS) <= 0) delete p.injury;
}

/** 一軍の故障者を二軍に回し、同じ役割の元気な選手を一軍に上げる */
export function coverInjuries(w: World, teamId: number, date: string): void {
  const ids = w.season.firstTeam[teamId];
  if (!ids) return;
  const byId = new Map(w.players.filter((p) => p.teamId === teamId && !p.retired).map((p) => [p.id, p]));
  const hurt = ids.map((id) => byId.get(id)).filter((p): p is Player => !!p?.injury);
  for (const down of hurt) {
    const up = pickReplacement(w, teamId, down, date);
    if (!up) continue;
    ids.splice(ids.indexOf(down.id), 1, up.id);
    down.level = 'farm';
    down.injury!.first = true;
    if (down.foreign) noteForeignGap(w, teamId);
    up.level = 'first';
    if (teamId === w.userTeamId) w.season.news.unshift({ date, text: `${fullName(down)}の離脱で、${fullName(up)}を一軍に登録しました` });
  }
  // 助っ人が抜けたら、枠の都合で二軍にいた助っ人を見直す
  if (hurt.some((p) => p.foreign)) reviewForeign(w, teamId, date);
}

/** 助っ人の枠を見直し、自球団の分は知らせる */
export function reviewForeign(w: World, teamId: number, date: string): void {
  for (const m of fillForeign(w, teamId, date)) if (teamId === w.userTeamId) w.season.news.unshift({ date, text: `助っ人の枠が空いたので、${fullName(m.up)}を一軍に登録し、${fullName(m.down)}を二軍に落としました` });
}
