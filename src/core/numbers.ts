// 背番号：自動で付ける。自球団は変えられる
import { NUMBER_MAX, NUMBERS_FIELDER, NUMBERS_PITCHER } from '../config/career';
import { overall } from './ratings';
import type { World } from './season/types';
import type { Player } from './types';

/** 自球団の永久欠番 */
export const retiredNumbers = (w: World): number[] => (w.records?.hall ?? []).flatMap((x) => (x.retiredNo && x.no != null ? [x.no] : []));

const ikuseiNo = (p: Player) => (p.no ?? 0) > NUMBER_MAX;
/** 今の番号をそのまま使えるか（球団と契約の種類が変わっていない） */
const settled = (p: Player) => p.no != null && p.noTeam === p.teamId && ikuseiNo(p) === (p.contract === 'ikusei');

/** 番号のない選手に付ける。移籍した選手は、前の番号が空いていれば引き継ぐ。何度呼んでもよい */
export function ensureNumbers(w: World): void {
  const byTeam = new Map<number, Player[]>();
  for (const p of w.players) if (p.teamId != null && !p.retired) (byTeam.get(p.teamId) ?? byTeam.set(p.teamId, []).get(p.teamId)!).push(p);
  for (const [teamId, list] of byTeam) {
    const need = list.filter((p) => !settled(p));
    if (!need.length) continue;
    const banned = teamId === w.userTeamId ? retiredNumbers(w) : [];
    const used = new Set([...banned, ...list.filter(settled).map((p) => p.no!)]);
    const free = (n: number) => !used.has(n);
    // 総合の高い順に、よい番号から付ける
    for (const { p } of need.map((p) => ({ p, v: overall(p) })).sort((a, b) => b.v - a.v)) {
      let no: number | undefined;
      if (p.contract === 'ikusei') { no = 101; while (!free(no)) no++; }
      else {
        const like = p.pitch ? NUMBERS_PITCHER : NUMBERS_FIELDER;
        const other = new Set(p.pitch ? NUMBERS_FIELDER : NUMBERS_PITCHER);
        no = p.no != null && !ikuseiNo(p) && free(p.no) ? p.no : like.find(free);
        for (let i = 35; no == null && i <= NUMBER_MAX; i++) if (free(i) && !other.has(i)) no = i;
        for (let i = 0; no == null; i++) if (free(i)) no = i;
      }
      used.add(no);
      p.no = no;
      p.noTeam = teamId;
    }
  }
}

/** 自球団の支配下で、今使える番号（自分の番号も含む） */
export function freeNumbers(w: World, p: Player): number[] {
  const used = new Set([...retiredNumbers(w), ...w.players.filter((x) => x.teamId === w.userTeamId && !x.retired && x.id !== p.id).map((x) => x.no)]);
  return Array.from({ length: NUMBER_MAX + 1 }, (_, i) => i).filter((n) => !used.has(n));
}

/** 背番号を変える（自球団の支配下だけ） */
export function setNumber(w: World, p: Player, no: number): string | null {
  if (p.teamId !== w.userTeamId || p.retired) return '自球団の選手だけ変えられます';
  if (p.contract === 'ikusei') return '育成選手の番号は変えられません';
  if (!freeNumbers(w, p).includes(no)) return 'その番号は使えません';
  p.no = no;
  p.noTeam = p.teamId;
  return null;
}
