// 選手の交代：代打・代走・守備固めで、だれを使えるか、守りの形が崩れないか
import { CONDITION_POINTS, FATIGUE_POINTS, FIT } from '../../config/balance';
import type { FieldPos, Player } from '../types';
import { defenseAt, fitAt } from './lineup';
import type { LineupSlot } from './types';

/** 交代を考えるときに見る、チームの今の形 */
export interface Squad {
  lineup: LineupSlot[];
  bench: readonly Player[];
  /** もう出た控え（戻れない） */
  used: ReadonlySet<number>;
}

/** 今日の打撃の力（調子と疲れを含む） */
export const batValue = (p: Player): number => p.bat.contact * 0.5 + p.bat.power * 0.4 + p.bat.speed * 0.1 + (p.condition - 3) * CONDITION_POINTS - p.fatigue * FATIGUE_POINTS;

/** まだ使える控え */
export const freeBench = (s: Squad): Player[] => s.bench.filter((p) => !s.used.has(p.id));
const canPlay = (p: Player, pos: FieldPos) => fitAt(p, pos) >= FIT.ok;
/** 控えに残っている捕手 */
const catchers = (list: readonly Player[]) => list.filter((p) => p.mainPos === 'C');

/** 使ってもよい控え：最後の捕手は残す */
export function usable(s: Squad): Player[] {
  const free = freeBench(s);
  const last = catchers(free).length <= 1;
  return free.filter((p) => !(last && p.mainPos === 'C'));
}

/** 守る位置（代打・代走で入った選手は、退いた選手の位置を引き継ぐ） */
export const fieldOf = (x: LineupSlot): LineupSlot['pos'] => x.field ?? x.pos;

/**
 * 代打・代走で入った選手のいる枠を、次の守りでだれが守るか決める（本人が守れれば本人、守れなければ控え）。
 * 守れる選手がいなければ null。返すのは [打順, 選手]
 */
export function coverPlan(s: Squad): [number, Player][] | null {
  const open = s.lineup.map((x, i) => ({ x, i })).filter(({ x }) => (x.pos === 'PH' || x.pos === 'PR') && x.field !== 'P' && x.field !== 'DH');
  // 捕手から順に、守れる人の少ない位置を先に決める
  open.sort((a, b) => Number(b.x.field === 'C') - Number(a.x.field === 'C'));
  const taken = new Set<number>();
  const out: [number, Player][] = [];
  for (const { x, i } of open) {
    const pos = x.field as FieldPos;
    if (canPlay(x.player, pos)) { out.push([i, x.player]); continue; }
    const next = freeBench(s).filter((p) => !taken.has(p.id) && canPlay(p, pos)).sort((a, b) => defenseAt(b, pos) - defenseAt(a, pos))[0];
    if (!next) return null;
    taken.add(next.id);
    out.push([i, next]);
  }
  // 捕手の控えが1人もいなくなる形にはしない
  if (taken.size && catchers(freeBench(s)).length > 0 && catchers(freeBench(s).filter((p) => !taken.has(p.id))).length === 0) return null;
  return out;
}

/** その枠に p を入れても（代打・代走）、次の守りが成り立つか */
export function safeToEnter(s: Squad, order: number, p: Player, as: 'PH' | 'PR'): boolean {
  const lineup = s.lineup.map((x, i) => (i === order ? { player: p, pos: as, field: fieldOf(x) } : x));
  return coverPlan({ lineup, bench: s.bench, used: new Set([...s.used, p.id]) }) != null;
}

/** 守備固めの候補：守備が min 以上うわまわる控え。よくなる順に、[打順, 選手, 差] */
export function defenseUpgrades(s: Squad, min: number): [number, Player, number][] {
  const free = usable(s);
  const out: [number, Player, number][] = [];
  s.lineup.forEach((x, i) => {
    if (x.pos === 'DH' || x.pos === 'P' || x.pos === 'PH' || x.pos === 'PR') return;
    const pos = x.pos as FieldPos;
    const now = defenseAt(x.player, pos);
    const best = free.filter((p) => canPlay(p, pos)).map((p) => ({ p, d: defenseAt(p, pos) - now })).sort((a, b) => b.d - a.d)[0];
    if (best && best.d >= min) out.push([i, best.p, best.d]);
  });
  return out.sort((a, b) => b[2] - a[2]);
}
