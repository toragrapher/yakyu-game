// 順位表に出す、残り試合数と優勝マジック（1位が決まるまでに必要な勝ち数）
import type { StandingRow } from './standings';
import type { World } from './types';

export interface RaceInfo {
  /** 残り試合数 */
  left: number;
  /** マジック（点灯していなければ null。0なら1位が決まった） */
  magic: number | null;
}

/** 勝率、並べば勝ち数の順（順位表と同じ）。1＝aが上、0＝並ぶ、-1＝bが上 */
const compare = (aw: number, al: number, bw: number, bl: number): number =>
  Math.sign(aw * (bw + bl) - bw * (aw + al)) || Math.sign(aw - bw);

const key = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
/** 残り試合数と、直接対決の残り（一軍と二軍は同じ日程で試合をする） */
function remaining(w: World, rows: StandingRow[]): { left: Map<number, number>; meet: Map<string, number> } {
  const left = new Map(rows.map((r) => [r.teamId, 0]));
  const meet = new Map<string, number>();
  for (const d of w.season.schedule.days.slice(w.season.dayIndex)) for (const g of d.games) {
    for (const id of [g.awayId, g.homeId]) if (left.has(id)) left.set(id, left.get(id)! + 1);
    meet.set(key(g.awayId, g.homeId), (meet.get(key(g.awayId, g.homeId)) ?? 0) + 1);
  }
  return { left, meet };
}

/** 残りを全部勝っても、もう追いつけない球団の一覧（球団ID → 上に決まっている球団） */
export function surelyAbove(w: World, rows: StandingRow[]): Map<number, number[]> {
  const { left } = remaining(w, rows);
  const above = (a: StandingRow, i: number, b: StandingRow, j: number) => {
    const [ra, rb] = [left.get(a.teamId)!, left.get(b.teamId)!];
    return !ra && !rb ? i < j : compare(a.w, a.l + ra, b.w + rb, b.l) > 0;
  };
  return new Map(rows.map((b, j) => [b.teamId, rows.filter((a, i) => i !== j && above(a, i, b, j)).map((a) => a.teamId)]));
}

/**
 * 1位を争う球団（渡した順位表の行）ごとの、残り試合数とマジック。
 * 点灯するのは、ほかの全球団の自力優勝（残りを全部勝てば、ほかの結果に関係なく1位になれること）が消えて、その球団だけに残ったとき。
 * 数は「相手が残りを全部勝っても上回れる、いちばん少ない勝ち数」を相手ごとに出した、最大の値。0なら1位が決まった
 */
export function raceInfo(w: World, rows: StandingRow[]): Map<number, RaceInfo> {
  const { left, meet } = remaining(w, rows);
  const rest = (r: StandingRow) => left.get(r.teamId)!;
  const between = (a: StandingRow, b: StandingRow) => meet.get(key(a.teamId, b.teamId)) ?? 0;
  /** 自力優勝があるか：i番目が残りを全部勝てば、ほかのどの球団が残りを全部勝っても下回らない（同率で並べるうちは、まだ消えていない） */
  const own = (a: StandingRow, i: number) => rows.every((b, j) => {
    if (i === j) return true;
    // どちらも全試合を終えていれば、得失点差まで比べた順位表の順
    if (!rest(a) && !rest(b)) return i < j;
    const direct = between(a, b);
    return compare(a.w + rest(a), a.l, b.w + rest(b) - direct, b.l + direct) >= 0;
  });
  const alive = rows.map(own);
  const only = alive.filter(Boolean).length === 1 ? alive.indexOf(true) : -1;
  /** a が b を確実に上回るのに必要な勝ち数 */
  const against = (a: StandingRow, b: StandingRow): number => {
    if (!rest(a) && !rest(b)) return 0;
    for (let k = 0; k < rest(a); k++) if (compare(a.w + k, a.l + rest(a) - k, b.w + rest(b), b.l) > 0) return k;
    return rest(a);
  };
  return new Map(rows.map((a, i) => [a.teamId, { left: rest(a), magic: i !== only ? null : Math.max(0, ...rows.filter((_, j) => j !== i).map((b) => against(a, b))) }]));
}
