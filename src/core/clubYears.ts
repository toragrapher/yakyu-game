// 今の球団に所属して何年たったか（プロ年数と同じく、年度を締めるたびに1年と数える。途中の入団も、その年を1年目とする）
import type { World } from './season/types';
import type { Player } from './types';

/** 入団ではない歩み */
const NOT_JOIN = /^(育成から支配下へ|覚醒|海外リーグへ挑戦)$/;
/** ドラフトでの入団 */
const DRAFTED = /位で入団/;

/** 数え始める前の分を、入団の記録から求める（last の年まで） */
function guess(w: World, p: Player, last: number): number {
  const join = p.moves?.filter((m) => !NOT_JOIN.test(m.how)).at(-1);
  if (join && !DRAFTED.test(join.how)) {
    // 設立前の合同トライアウトと、その年のうちに出場した選手は、その年から。オフの入団は、次の年から
    const same = join.how === '合同トライアウト' || p.years?.some((y) => y.y === join.y && y.t === p.teamId);
    return Math.max(0, last - join.y + (same ? 1 : 0));
  }
  if (p.draftTeamId === p.teamId) return p.proYears;
  // 初めからいる選手：記録を取り始めた年から
  return Math.max(0, last - (w.records?.from ?? w.season.year) + 1);
}

/** 今の球団で終えた年数（入ったばかりなら0） */
export function clubYears(w: World, p: Player): number {
  if (p.teamId == null) return 0;
  if (p.stay) return p.stay.t === p.teamId ? p.stay.n : 0;
  const off = w.offseason;
  return guess(w, p, w.season.year - (off && !off.firstYear && off.year === w.season.year ? 0 : 1));
}

/** 年度を締めるとき、1年足す（プロ年数を足す前に呼ぶ） */
export function addClubYear(w: World, p: Player): void {
  if (p.teamId == null) { delete p.stay; return; }
  const n = p.stay ? (p.stay.t === p.teamId ? p.stay.n : 0) : guess(w, p, w.season.year - 1);
  p.stay = { t: p.teamId, n: n + 1 };
}
