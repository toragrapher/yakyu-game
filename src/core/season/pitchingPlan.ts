// 一軍の先発・勝ちパターン・抑えの顔ぶれ。手で決めた枠と人数を守り、空いた枠（故障・降格・移籍）は自動で埋める
import { ROTATION_MIN, ROTATION_SIZE, SETUP_MIN, SETUP_SIZE } from '../../config/league';
import { PRIORITY_PLAY } from '../../config/priority';
import { prioritySet } from '../priority';
import { pitcherOverall } from '../ratings';
import { roleDrop } from '../sim/lineup';
import type { PitcherRole, Player } from '../types';
import type { World } from './types';

/** 手で決めた枠（いない選手の枠は空きとして埋める）。並んだ数が人数になる（先発は5〜6人、セットアッパーは1〜2人） */
export interface PitchingSetting { rotation: (number | null)[] | null; setup: (number | null)[] | null; closer: number | null; }
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
/** その球団が決めている先発の人数（決めていなければ6人） */
export const rotationSize = (set?: Pick<PitchingSetting, 'rotation'> | null): number => (set?.rotation ? clamp(set.rotation.length, ROTATION_MIN, ROTATION_SIZE) : ROTATION_SIZE);
export interface PitchingPlan { rotation: Player[]; setup: Player[]; closer: Player | null; }

/** avoid は、手で外したばかりの選手（ほかにいないときだけ使う） */
export function pitchingPlan(w: World, teamId: number, players: Player[], set?: PitchingSetting | null, avoid?: Set<number>): PitchingPlan {
  const pitchers = players.filter((p) => p.pitch);
  const byId = new Map(pitchers.map((p) => [p.id, p]));
  const pri = prioritySet(w, teamId);
  const used = new Set<number>();
  const keep = (id: number | null | undefined) => {
    const p = id != null && !used.has(id) ? byId.get(id) : undefined;
    if (p) used.add(p.id);
    return p ?? null;
  };
  const rotation = Array.from({ length: rotationSize(set) }, (_, i) => keep(set?.rotation?.[i]));
  let closer = keep(set?.closer);
  const setup = Array.from({ length: set?.setup ? clamp(set.setup.length, SETUP_MIN, SETUP_SIZE) : SETUP_SIZE }, (_, i) => keep(set?.setup?.[i]));

  /** 残りの投手から、いちばんよい1人（tier が小さいほど先。同じなら力の順） */
  const take = (role: PitcherRole, tier: (p: Player) => number | null) => {
    const value = (p: Player) => pitcherOverall(p.pitch!, role === 'SP' ? 'SP' : p.role ?? 'RP') - roleDrop(p, role) + (pri.has(p.id) ? PRIORITY_PLAY : 0);
    const best = pitchers
      .filter((p) => !used.has(p.id) && tier(p) != null)
      .map((p) => ({ p, t: tier(p)! + (avoid?.has(p.id) ? 10 : 0), v: value(p) }))
      .sort((a, b) => a.t - b.t || b.v - a.v)[0]?.p ?? null;
    if (best) used.add(best.id);
    return best;
  };
  const fill = (list: (Player | null)[], role: PitcherRole, tier: (p: Player) => number | null) => { for (let i = 0; i < list.length; i++) list[i] ??= take(role, tier); };
  /** 本職でない投手まで使うのは、先発が最低の人数になるまで */
  const fillStarters = () => { for (let i = 0; i < rotation.length; i++) if (!rotation[i] && rotation.filter((p) => p).length < ROTATION_MIN) rotation[i] = take('SP', anyStarter); };
  const anyStarter = (p: Player) => (p.role === 'SP' ? 0 : p.role === 'CL' ? 2 : 1);

  // 本職の先発 → 抑え → 勝ちパターン → 先発の残り（体力のある中継ぎ）の順に埋める
  fill(rotation, 'SP', (p) => (p.role === 'SP' && !avoid?.has(p.id) ? 0 : null));
  // 投手がとても少ないときは、先発を先にそろえる
  if (pitchers.length < ROTATION_SIZE + SETUP_SIZE + 2) fillStarters();
  closer ??= take('CL', (p) => (p.role === 'CL' ? 0 : p.role === 'SP' ? 2 : 1));
  fill(setup, 'RP', (p) => (p.role === 'SP' ? 1 : 0));
  fillStarters();
  const some = (list: (Player | null)[]) => list.filter((p): p is Player => !!p);
  return { rotation: some(rotation), setup: some(setup), closer };
}
