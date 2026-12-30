// 勤続疲労：年をまたいでたまる疲れ。能力の数字は変えず、疲労・けが・けがの治りに効く（全球団同じ）
import { SUB_LOAD } from '../config/ops';
import { WEAR, WEAR_EFFECT, WEAR_START, WEAR_WORDS } from '../config/wear';
import { overall } from './ratings';
import type { World } from './season/types';
import type { Player } from './types';

export const wearOf = (p: Player): number => p.wear ?? 0;
const add = (p: Player, v: number) => { p.wear = Math.max(0, Math.min(WEAR.max, wearOf(p) + v)); };

/** 試合に出た分をためる。k は、二軍・ポストシーズンの倍率 */
export const wearFielder = (p: Player, catcher: boolean, sub: boolean, k: number): void => add(p, (catcher ? WEAR.catcher : WEAR.fielder) * (sub ? SUB_LOAD : 1) * k);
export const wearPitcher = (p: Player, pitches: number, starter: boolean, k: number): void => add(p, (pitches * WEAR.perPitch + (starter ? 0 : WEAR.relief)) * k);
/** 日がたって抜ける分 */
export const wearDays = (p: Player, days: number): void => { if (p.wear) add(p, -WEAR.perDay * days); };

/** 年度を締めるとき：オフの間に抜ける。年齢が高いほど残りやすい */
export function fadeWear(p: Player): void {
  if (!p.wear) return;
  p.wear = Math.round(p.wear * Math.min(WEAR.keepMax, WEAR.keep + Math.max(0, p.age - WEAR.keepAge) * WEAR.perAge));
}

/** 疲労のたまり方・けがのしやすさ・けがの治る日数の倍率 */
export const wearFactor = (p: Player, key: keyof typeof WEAR_EFFECT): number => 1 + (WEAR_EFFECT[key] * wearOf(p)) / WEAR.max;
export const wearWord = (p: Player): string => WEAR_WORDS.find(([v]) => wearOf(p) >= v)![1];

/** 始まりのときと、この仕組みの前からのセーブに、1回だけ初めの値を入れる：主力は、年齢に応じてたまっている（後から入団した選手は0から） */
export function initWear(w: World): void {
  if (w.players.some((p) => p.wear != null)) return;
  const S = WEAR_START;
  for (const p of w.players) p.wear = overall(p) >= S.overall && !p.foreign ? Math.min(S.max, Math.max(0, p.age - S.age) * S.perAge) : 0;
}
