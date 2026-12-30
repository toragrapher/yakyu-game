// 他球団の経営の設定（仮置き。2026-12-26 決定。画面には出さない）。収入・費用・契約金・工事費は自球団と同じ設定を使う
import type { FacilityKey } from './facilities';

export type PolicyKey = 'growth' | 'market' | 'steady' | 'winner';

export interface Policy {
  /** 手元に残しておくお金（万円） */
  reserve: number;
  /** FAで手を挙げる積極さ（足りないポジションの度合いに足す） */
  fa: number;
  /** ドラフトで将来性を見る重み（残りは今の力） */
  potential: number;
  /** 少年野球アカデミーの、目標の段階 */
  academy: number;
  /** 施設を上げる順番の好み（大きいほど先に上げる） */
  facility: Partial<Record<FacilityKey, number>>;
}

/** 方針：育成型・補強型・堅実型・常勝型 */
export const POLICIES: Record<PolicyKey, Policy> = {
  growth: { reserve: 50000, fa: 0, potential: 0.7, academy: 4, facility: { farm: 3, batting: 2.4, pitching: 2.4, scout: 1.2, data: 1 } },
  market: { reserve: 30000, fa: 0.12, potential: 0.55, academy: 0, facility: { data: 2.4, stadium: 2.4, batting: 1, pitching: 1 } },
  steady: { reserve: 80000, fa: 0.02, potential: 0.6, academy: 2, facility: { stadium: 2, batting: 1.6, pitching: 1.6, data: 1.4, medical: 0.8 } },
  winner: { reserve: 30000, fa: 0.16, potential: 0.5, academy: 1, facility: { data: 2.6, batting: 2, pitching: 2, stretch: 1.2, stadium: 1.6 } },
};

/** 年俸を減らすとき：1年に手放す人数の上限と、残す支配下の人数 */
export const AI_CUT_MAX = 6;
export const AI_CUT_FLOOR = 64;
/** 総合がこの値以上（かつ、この年齢未満）の選手は、年俸が重くても自由契約にせず、ほかの球団に譲るか減俸で残す */
export const AI_KEEP_OVERALL = 60;
export const AI_KEEP_AGE = 36;
/** この値以上なら、年齢にかかわらず残す */
export const AI_KEEP_ALWAYS = 68;
/** 1年に見直す人数の上限（譲る・減俸も含む） */
export const AI_CUT_STEPS = 16;
/** 手元に余分があるとき、1年に赤字にしてよい割合 */
export const AI_SPEND_DOWN = 0.35;
/** 金銭トレードで獲るとき、今いる主力より上回っていてほしいポイント */
export const AI_PICKUP_GAIN = 1;
/** 赤字の球団が譲るときは、相手の主力よりこのポイントまで下でも（控えの厚みとして）引き取ってもらう */
export const AI_PICKUP_DEBT = -3;
/** コーチ：毎年の追加の候補の数（役割ごと）と、替えるのに必要な育成力の差、1年の費用に使う資金の割合 */
export const AI_COACH_EXTRA = 6;
export const AI_COACH_GAIN = 4;
/** ヘッドコーチを替えるのに必要な、見込みの勝ち数の差 */
export const AI_HEAD_GAIN = 0.3;
export const AI_COACH_SHARE = 0.15;
/** キャンプに使う資金の割合 */
export const AI_CAMP_SHARE = 0.3;
/** 使える資金がこれより少なければ、施設のレベルを下げる（万円） */
export const AI_DOWNGRADE_AT = -50000;
/** 施設のレベルの平均がこの値になるまで、毎年この額（万円）を工事に回す（その分、年俸を抑える） */
export const AI_BUILD_UNTIL = 7;
export const AI_BUILD_YEARLY = 50000;
/** 強化指定にする年齢の上限 */
export const AI_FOCUS_AGE = 24;
