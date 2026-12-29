// 交渉力：プロの年数と、一軍の主力だった年の数で決まる。強い選手ほど高く求め、安い提示を受けない（全球団同じ）
import { BARGAIN } from '../config/contract';
import { batOf, pitchOf } from './career';
import type { Player } from './types';

/** 主力として働いたと数える年の数（年ごとに、満額に対する割合を足す。過去の推定の分も含む） */
export function regularYears(p: Player): number {
  const B = BARGAIN;
  const one = (b: number[] | undefined, q: number[] | undefined) => {
    if (p.mainPos !== 'P') return batOf(b).pa / B.pa;
    const t = pitchOf(q);
    return Math.max(t.outs / 3 / B.ip, (t.g - t.gs) / B.relief);
  };
  // 推定の分は、合計を年数の範囲で数える
  const past = p.past ? Math.min(p.past.n, one(p.past.b, p.past.p)) : 0;
  return past + (p.years ?? []).reduce((s, y) => s + Math.min(1, one(y.b, y.p)), 0);
}

/** 交渉力（0〜1） */
export function bargain(p: Player): number {
  const B = BARGAIN;
  return Math.min(1, p.proYears / B.proYears) * B.proWeight + Math.min(1, regularYears(p) / B.regularYears) * (1 - B.proWeight);
}

/** 画面に出す言葉 */
export const bargainWord = (p: Player): '強い' | '普通' | '弱い' => { const v = bargain(p); return v >= BARGAIN.strong ? '強い' : v >= BARGAIN.weak ? '普通' : '弱い'; };
