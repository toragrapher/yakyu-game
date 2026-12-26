// 球団の力（主力の総合の平均）
import { overall } from './ratings';
import type { World } from './season/types';
import { strength } from './trade';
import { rosterOf } from './transfer';

const FIELDERS = 9;
/** 野手（総合の高い9人）・先発・救援の、主力の総合の平均 */
export function teamAxesOverall(w: World, teamId: number): { bat: number; sp: number; rp: number } {
  const bats = rosterOf(w, teamId).filter((p) => !p.pitch).map(overall).sort((a, b) => b - a).slice(0, FIELDERS);
  return { bat: bats.reduce((a, b) => a + b, 0) / FIELDERS, sp: strength(w, teamId, 'SP'), rp: strength(w, teamId, 'RP') };
}
