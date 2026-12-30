// 選手の一覧の並べ替え。将来性は画面と同じランクで比べる（細かい差がわからないように、同じランクなら若い順）
import { wearOf } from './wear';
import type { AbilityKey } from '../config/camp';
import { compareSeen } from './candidateSort';
import type { ScoutReport } from './draft';
import { usage } from './offseason/contract';
import { perfFactor } from './offseason/growth';
import { overall, potentialOverall, rankOf } from './ratings';
import { salaryFor } from './salary';
import type { World } from './season/types';
import type { Player } from './types';

export type Cmp<T> = (a: T, b: T) => number;
const RANKS = 'GFEDCBAS';
const rank = (v: number) => RANKS.indexOf(rankOf(v));
const POS_ORDER = ['P:SP', 'P:RP', 'P:CL', 'C', '1B', '2B', '3B', 'SS', 'OF'];
const posNo = (p: Player) => POS_ORDER.indexOf(p.mainPos === 'P' ? `P:${p.role ?? 'RP'}` : p.mainPos);
/** 大きい順 */
const desc = (f: (p: Player) => number): Cmp<Player> => (a, b) => f(b) - f(a);
const asc = (f: (p: Player) => number): Cmp<Player> => (a, b) => f(a) - f(b);
/** 前の条件が同じなら、次の条件で比べる */
export const then = <T>(...list: Cmp<T>[]): Cmp<T> => (a, b) => { for (const f of list) { const d = f(a, b); if (d) return d; } return 0; };

/** 今年の一軍での活躍（出ていない選手は、いちばん下） */
const form = (w: World, p: Player): number => { const s = w.season.stats.first[p.id]; return s && (s.bat.pa > 0 || s.pitch.outs > 0) ? perfFactor(w, p) + usage(w, p) * 0.1 : 0; };
/** 能力のランク。投手と野手で項目が違うので、持っていない選手は下 */
const ability = (p: Player, k: AbilityKey): number => { const v = (p.pitch ?? p.bat) as unknown as Record<string, number>; return v[k] ?? -1; };

/** 自球団の選手（本当の力がわかっている） */
export const ownSort = (w: World) => ({
  strong: then(desc(overall), asc((p) => p.age)),
  weak: then(asc(overall), desc((p) => p.age)),
  pot: then(desc((p) => rank(potentialOverall(p))), asc((p) => p.age), desc(overall)),
  lowPot: then(asc((p) => rank(potentialOverall(p))), desc((p) => p.age), asc(overall)),
  /** 今のランクと将来性のランクの差が大きい順 */
  room: then(desc((p) => rank(potentialOverall(p)) - rank(overall(p))), asc((p) => p.age), desc(overall)),
  young: then(asc((p) => p.age), desc(overall)),
  old: then(desc((p) => p.age), asc(overall)),
  pay: then(desc((p) => p.salary), desc(overall)),
  /** 力から見た相場より、年俸が高い順 */
  heavy: then(desc((p) => p.salary - salaryFor(p)), asc(overall)),
  form: then(desc((p) => form(w, p)), desc(overall)),
  idle: then(asc((p) => usage(w, p)), asc(overall)),
  pos: then(asc(posNo), desc(overall)),
  tired: then(desc((p) => p.fatigue), desc(overall)),
  wear: then(desc(wearOf), desc(overall)),
  hot: then(desc((p) => p.condition), desc(overall)),
  ability: (k: AbilityKey) => then(desc((p) => ability(p, k)), desc(overall)),
});

/** 力が幅でしかわからない選手 */
export interface SeenRow { p: Player; rep: ScoutReport; }
const seen = (r: SeenRow, k: AbilityKey): number => { const x = r.rep.abilities.find((a) => a.key === k)?.range; return x ? (rank(x[0]) + rank(x[1])) * 1000 + x[0] + x[1] : -1; };
export const seenSort = {
  now: ((a, b) => compareSeen(a.rep, b.rep)) as Cmp<SeenRow>,
  pot: ((a, b) => compareSeen(a.rep, b.rep, ['pot', 'now'])) as Cmp<SeenRow>,
  young: ((a, b) => a.p.age - b.p.age) as Cmp<SeenRow>,
  pos: ((a, b) => posNo(a.p) - posNo(b.p)) as Cmp<SeenRow>,
  pay: ((a, b) => b.p.salary - a.p.salary) as Cmp<SeenRow>,
  cheap: ((a, b) => a.p.salary - b.p.salary) as Cmp<SeenRow>,
  ability: (k: AbilityKey): Cmp<SeenRow> => (a, b) => seen(b, k) - seen(a, k),
};
