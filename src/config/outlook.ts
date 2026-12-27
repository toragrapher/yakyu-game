// 3年後の戦力図の設定（仮置き。2026-12-27 決定。design.md 5.6）
import type { FieldPos } from '../core/types';

/** 見る枠と、そこで主力に数える人数 */
export type SlotKey = Exclude<FieldPos, 'OF'> | 'OF' | 'SP' | 'RP';
export const SLOTS: readonly { key: SlotKey; label: string; count: number }[] = [
  { key: 'C', label: '捕手', count: 1 }, { key: '1B', label: '一塁', count: 1 }, { key: '2B', label: '二塁', count: 1 }, { key: '3B', label: '三塁', count: 1 }, { key: 'SS', label: '遊撃', count: 1 },
  { key: 'OF', label: '外野', count: 3 }, { key: 'SP', label: '先発', count: 6 }, { key: 'RP', label: '救援', count: 7 },
];
/** 見る年：今・来年・3年後 */
export const OUTLOOK_YEARS = [0, 1, 3] as const;
/** 年度末の伸びに、シーズン中の月ごとの伸びも合わせた、ピーク前の1年の伸び */
export const OUTLOOK_GAIN = 3.4;
/** 主力の人数の平均が、この総合に届かなければ「後継ぎがいない」。今より下がる幅がこれ以上なら「力が落ちそう」 */
export const HEIR_OVERALL = 58;
export const DROP_WARN = 5;
/** 3年後にこの年齢以上なら、印を付ける。見込みでは、この年齢に届いた選手は引退したと考える */
export const OUTLOOK_OLD = 35;
export const OUTLOOK_RETIRE = 40;
