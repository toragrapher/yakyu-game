// 一軍・二軍の登録と入れ替え
import { FIRST_TEAM_MIN, FIRST_TEAM_SIZE, FOREIGN_FIRST_TEAM_LIMIT, PITCHER_MIN } from '../../config/league';
import { ROSTER_MOVES } from '../../config/season';
import { promised } from '../deal';
import { isPriority, keepBonus } from '../priority';
import { overall } from '../ratings';
import type { FieldPos, Player } from '../types';
import { addDays } from './dates';
import { rotationSize } from './pitchingPlan';
import { era, ops } from './stats';
import type { World } from './types';

/** 成績も加味した評価（AIの入れ替え判断用） */
export function rosterValue(w: World, p: Player): number {
  let v = overall(p) - p.fatigue * 0.05;
  const first = w.season.stats.first[p.id];
  const farm = w.season.stats.farm[p.id];
  if (p.mainPos === 'P') {
    // 一軍の成績を優先し、なければ二軍の成績（少し割り引く）
    const s = first && first.pitch.outs >= 30 ? { t: first.pitch, k: 1 } : farm ? { t: farm.pitch, k: 0.6 } : null;
    if (s && s.t.outs > 0) {
      const trust = Math.min(1, s.t.outs / 3 / ROSTER_MOVES.fullIp);
      v += (3.6 - era(s.t)) * ROSTER_MOVES.eraWeight * trust * s.k;
    }
  } else {
    const s = first && first.bat.pa >= 50 ? { t: first.bat, k: 1 } : farm ? { t: farm.bat, k: 0.6 } : null;
    if (s && s.t.pa > 0) {
      const trust = Math.min(1, s.t.pa / ROSTER_MOVES.fullPa);
      v += ((ops(s.t) - 0.7) / 0.1) * ROSTER_MOVES.opsWeight * trust * s.k;
    }
  }
  return v;
}

/** 入れ替えの順番に使う評価：優先して使う選手は、落ちにくく、上がりやすい */
export const moveValue = (w: World, p: Player): number => rosterValue(w, p) + keepBonus(w, p);

export function teamPlayers(w: World, teamId: number): Player[] {
  return w.players.filter((p) => p.teamId === teamId && !p.retired);
}

/** 一軍に登録している助っ人の人数 */
export function foreignOnFirst(w: World, teamId: number): number {
  const ids = new Set(w.season.firstTeam[teamId] ?? []);
  return w.players.filter((p) => p.foreign && ids.has(p.id)).length;
}

/** 一軍に登録できるか（できないときは理由を返す） */
export function canPromote(w: World, p: Player, date: string): string | null {
  const ids = w.season.firstTeam[p.teamId!] ?? [];
  if (ids.includes(p.id)) return 'すでに一軍です';
  if (p.contract !== 'roster') return '育成選手は一軍に登録できません';
  if (p.injury) return '故障中の選手は一軍に登録できません';
  if (ids.length >= FIRST_TEAM_SIZE) return `一軍は${FIRST_TEAM_SIZE}人までです`;
  if (p.foreign && foreignOnFirst(w, p.teamId!) >= FOREIGN_FIRST_TEAM_LIMIT) return `一軍の助っ人は${FOREIGN_FIRST_TEAM_LIMIT}人までです`;
  const after = w.season.recallAfter[p.id];
  if (after && date < after) return `${after.slice(5).replace('-', '/')}まで一軍に戻せません`;
  return null;
}

/** 二軍に落とせるか */
export function canDemote(w: World, p: Player): string | null {
  const ids = w.season.firstTeam[p.teamId!] ?? [];
  if (!ids.includes(p.id)) return 'すでに二軍です';
  const regs = ids.map((id) => w.players.find((x) => x.id === id)!);
  if (p.mainPos === 'C' && regs.filter((x) => x.mainPos === 'C').length <= 2) return '一軍の捕手は2人以上必要です';
  if (p.mainPos === 'P' && regs.filter((x) => x.mainPos === 'P').length <= 10) return '一軍の投手は10人以上必要です';
  if (p.mainPos !== 'P' && regs.filter((x) => x.mainPos !== 'P').length <= 10) return '一軍の野手は10人以上必要です';
  return null;
}

export function promote(w: World, p: Player): void {
  w.season.firstTeam[p.teamId!].push(p.id);
  p.level = 'first';
}

export function demote(w: World, p: Player, date: string): void {
  const ids = w.season.firstTeam[p.teamId!];
  ids.splice(ids.indexOf(p.id), 1);
  p.level = 'farm';
  w.season.recallAfter[p.id] = addDays(date, ROSTER_MOVES.recallDays);
  if (p.foreign) noteForeignGap(w, p.teamId!);
}

/** 助っ人が一軍を外れた：枠の都合で二軍にいた助っ人を、上げられるか見直す */
export const noteForeignGap = (w: World, teamId: number): void => { (w.season.foreignGap ??= {})[teamId] = true; };

/** 入れ替えの区分：先発投手・中継ぎ（抑え含む）・野手 */
export function moveGroup(p: Player): 'SP' | 'RP' | 'F' {
  if (p.mainPos !== 'P') return 'F';
  return p.role === 'SP' ? 'SP' : 'RP';
}

/** 今は一軍に上げられない選手か（育成・故障中・落としてから日が浅い） */
export const notReady = (w: World, p: Player, date: string) => p.contract !== 'roster' || !!p.injury || !!(w.season.recallAfter[p.id] && date < w.season.recallAfter[p.id]);

/** 一軍へ上げる選手の代わりに落とす選手：同じ区分で、評価のいちばん低い選手（一軍確約の選手は落とさない。守備位置の人数と助っ人の枠も守る） */
function weakestFor(w: World, teamId: number, up: Player, only: (p: Player) => boolean = () => true): Player | undefined {
  const all = teamPlayers(w, teamId);
  const ids = new Set(w.season.firstTeam[teamId]);
  const first = all.filter((p) => ids.has(p.id));
  const full = !!up.foreign && foreignOnFirst(w, teamId) >= FOREIGN_FIRST_TEAM_LIMIT;
  const okPos = (p: Player) => p.mainPos === 'P' || p.mainPos === up.mainPos || first.filter((x) => x.mainPos === p.mainPos).length > FIRST_TEAM_MIN[p.mainPos as FieldPos];
  return first.filter((p) => moveGroup(p) === moveGroup(up) && !promised(p) && (!full || p.foreign) && okPos(p) && only(p)).sort((a, b) => moveValue(w, a) - moveValue(w, b))[0];
}

/** けがで二軍に回っていた、優先して使う選手が戻ったとき：すぐ一軍に登録し直す。代わりに落とした選手を返す（枠が空いていれば null） */
export function bringBack(w: World, p: Player, date: string): { ok: boolean; down: Player | null } {
  const teamId = p.teamId!;
  const ids = w.season.firstTeam[teamId];
  if (!ids || ids.includes(p.id) || p.contract !== 'roster' || p.injury) return { ok: false, down: null };
  const room = ids.length < FIRST_TEAM_SIZE && (!p.foreign || foreignOnFirst(w, teamId) < FOREIGN_FIRST_TEAM_LIMIT);
  // 優先の選手どうしは、ほかにいないときだけ入れ替える
  const down = room ? null : weakestFor(w, teamId, p, (x) => !isPriority(w, x)) ?? weakestFor(w, teamId, p, (x) => moveValue(w, x) < moveValue(w, p));
  if (!room && !down) return { ok: false, down: null };
  if (down) demote(w, down, date);
  promote(w, p);
  return { ok: true, down: down ?? null };
}

/** 助っ人の枠が空いたとき：二軍の助っ人のほうが力が上なら、同じ区分のいちばん評価の低い日本人選手と入れ替えて上げる */
export function fillForeign(w: World, teamId: number, date: string): { up: Player; down: Player }[] {
  const moves: { up: Player; down: Player }[] = [];
  while (foreignOnFirst(w, teamId) < FOREIGN_FIRST_TEAM_LIMIT) {
    const ids = new Set(w.season.firstTeam[teamId]);
    const pair = teamPlayers(w, teamId).filter((p) => p.foreign && !ids.has(p.id) && !notReady(w, p, date)).sort((a, b) => moveValue(w, b) - moveValue(w, a))
      .map((up) => ({ up, down: weakestFor(w, teamId, up, (x) => !x.foreign) })).find((x) => x.down && moveValue(w, x.up) > moveValue(w, x.down));
    if (!pair) break;
    demote(w, pair.down!, date);
    promote(w, pair.up);
    moves.push(pair as { up: Player; down: Player });
  }
  delete w.season.foreignGap?.[teamId];
  return moves;
}

/** AIの入れ替え：二軍のほうが評価の高い選手がいれば、同じ区分（先発・中継ぎ・野手）で入れ替える */
export function reviewRoster(w: World, teamId: number, date: string): { up: Player; down: Player }[] {
  const all = teamPlayers(w, teamId);
  const ids = new Set(w.season.firstTeam[teamId]);
  const moves: { up: Player; down: Player }[] = [];
  // 本職の足りない守備位置があれば、二軍から上げる（余っている位置の、評価の低い選手と入れ替える）
  for (const [pos, n] of Object.entries(FIRST_TEAM_MIN)) {
    const onFirst = () => all.filter((p) => ids.has(p.id) && p.mainPos !== 'P');
    const count = (x: string) => onFirst().filter((p) => p.mainPos === x).length;
    if (count(pos) >= n || moves.length >= ROSTER_MOVES.maxSwaps) continue;
    const up = all.filter((p) => !ids.has(p.id) && p.mainPos === pos && !notReady(w, p, date)).sort((a, b) => moveValue(w, b) - moveValue(w, a))[0];
    const down = onFirst().filter((p) => count(p.mainPos) > FIRST_TEAM_MIN[p.mainPos as FieldPos] && !promised(p) && (!up?.foreign || p.foreign || foreignOnFirst(w, teamId) < FOREIGN_FIRST_TEAM_LIMIT)).sort((a, b) => moveValue(w, a) - moveValue(w, b))[0];
    if (!up || !down) continue;
    demote(w, down, date);
    promote(w, up);
    ids.delete(down.id);
    ids.add(up.id);
    moves.push({ up, down });
  }
  // 先発・中継ぎの本職が足りなければ、二軍から上げて、余っているほうの評価の低い投手と入れ替える
  const need = { ...PITCHER_MIN, SP: rotationSize(w.season.settings?.[teamId]) };
  for (const [g, other] of [['SP', 'RP'], ['RP', 'SP']] as const) {
    while (moves.length < ROSTER_MOVES.maxSwaps) {
      const onFirst = (x: 'SP' | 'RP') => all.filter((p) => ids.has(p.id) && !p.injury && moveGroup(p) === x);
      if (onFirst(g).length >= need[g] || onFirst(other).length <= need[other]) break;
      const down = onFirst(other).filter((p) => !promised(p)).sort((a, b) => moveValue(w, a) - moveValue(w, b))[0];
      const up = all.filter((p) => !ids.has(p.id) && moveGroup(p) === g && !notReady(w, p, date) && (!p.foreign || down?.foreign || foreignOnFirst(w, teamId) < FOREIGN_FIRST_TEAM_LIMIT)).sort((a, b) => moveValue(w, b) - moveValue(w, a))[0];
      if (!up || !down) break;
      demote(w, down, date);
      promote(w, up);
      ids.delete(down.id);
      ids.add(up.id);
      moves.push({ up, down });
    }
  }
  // 一軍確約のある選手が二軍にいれば（けがから戻ったときなど）、同じ区分の評価の低い選手と入れ替えて上げる
  for (const up of all.filter((p) => promised(p) && !ids.has(p.id) && p.contract === 'roster')) {
    const same = all.filter((p) => ids.has(p.id) && moveGroup(p) === moveGroup(up) && !promised(p) && (!up.foreign || p.foreign || foreignOnFirst(w, teamId) < FOREIGN_FIRST_TEAM_LIMIT));
    const okPos = (p: Player) => p.mainPos === 'P' || p.mainPos === up.mainPos || all.filter((x) => ids.has(x.id) && x.mainPos === p.mainPos).length > FIRST_TEAM_MIN[p.mainPos as FieldPos];
    const down = same.filter(okPos).sort((a, b) => moveValue(w, a) - moveValue(w, b))[0];
    if (!down) continue;
    demote(w, down, date);
    promote(w, up);
    ids.delete(down.id);
    ids.add(up.id);
    moves.push({ up, down });
  }
  // 順位が決まって若手を試している球団は、力の順の入れ替えをしない（youth.ts）
  if (w.season.race?.youth[teamId]) return moves;
  for (const g of ['SP', 'RP', 'F'] as const) {
    const firsts = all.filter((p) => ids.has(p.id) && moveGroup(p) === g && !promised(p)).sort((a, b) => moveValue(w, a) - moveValue(w, b));
    const farms = all
      .filter((p) => !ids.has(p.id) && p.contract === 'roster' && !p.injury && moveGroup(p) === g && !(w.season.recallAfter[p.id] && date < w.season.recallAfter[p.id]))
      .sort((a, b) => moveValue(w, b) - moveValue(w, a));
    let fi = 0;
    group: for (const up of farms) {
      if (moves.length >= ROSTER_MOVES.maxSwaps) break;
      // 落とす相手：評価の低い順
      while (fi < firsts.length) {
        const down = firsts[fi];
        if (moveValue(w, up) <= moveValue(w, down) + ROSTER_MOVES.margin) break group;
        fi++;
        // 守備位置ごとの最低人数を下回る入れ替えはしない（同じ位置どうしならよい）
        const thin = g === 'F' && down.mainPos !== up.mainPos && all.filter((x) => ids.has(x.id) && x.mainPos === down.mainPos).length <= FIRST_TEAM_MIN[down.mainPos as FieldPos];
        if (thin) continue;
        // 助っ人の枠がいっぱいなら、助っ人どうしでしか入れ替えない
        if (up.foreign && !down.foreign && foreignOnFirst(w, teamId) >= FOREIGN_FIRST_TEAM_LIMIT) continue;
        demote(w, down, date);
        promote(w, up);
        ids.delete(down.id);
        ids.add(up.id);
        moves.push({ up, down });
        break;
      }
    }
  }
  return moves;
}
