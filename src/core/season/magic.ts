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

/**
 * 1位を争う球団（リーグか地区の順位表の行）ごとの、残り試合数とマジック。
 * マジックは「相手が残りを全部勝っても上回れる、いちばん少ない勝ち数」を相手ごとに出した、最大の値。
 * 直接対決に全部負けても、ほかを全部勝てば上回れる（＝どの相手も自力では追い越せない）ときだけ点灯する。
 */
export function raceInfo(w: World, rows: StandingRow[]): Map<number, RaceInfo> {
  const s = w.season;
  const left = new Map(rows.map((r) => [r.teamId, 0]));
  const meet = new Map<string, number>();
  const key = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
  // 一軍と二軍は同じ日程で試合をする
  for (const d of s.schedule.days.slice(s.dayIndex)) for (const g of d.games) {
    for (const id of [g.awayId, g.homeId]) if (left.has(id)) left.set(id, left.get(id)! + 1);
    meet.set(key(g.awayId, g.homeId), (meet.get(key(g.awayId, g.homeId)) ?? 0) + 1);
  }
  /** a が b を確実に上回るのに必要な勝ち数（点灯していなければ null） */
  const against = (a: StandingRow, i: number, b: StandingRow, j: number): number | null => {
    const ra = left.get(a.teamId)!;
    const rb = left.get(b.teamId)!;
    // どちらも全試合を終えていれば、得失点差まで比べた順位表の順
    if (!ra && !rb) return i < j ? 0 : null;
    const max = ra - (meet.get(key(a.teamId, b.teamId)) ?? 0);
    for (let k = 0; k <= max; k++) if (compare(a.w + k, a.l + ra - k, b.w + rb, b.l) > 0) return k;
    return null;
  };
  return new Map(rows.map((a, i) => {
    let magic: number | null = 0;
    rows.forEach((b, j) => {
      if (i === j || magic === null) return;
      const m = against(a, i, b, j);
      magic = m === null ? null : Math.max(magic, m);
    });
    return [a.teamId, { left: left.get(a.teamId)!, magic }];
  }));
}
