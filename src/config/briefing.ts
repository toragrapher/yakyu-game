// ドラフト前の補強ポイントの設定（仮置き。2026-12-26 決定）
import type { TradeGroup } from '../core/trade';

/** 補強の優先順位に出す数と、1つに挙げる候補の数 */
export const BRIEFING_POINTS = 3;
export const BRIEFING_CANDIDATES = 3;
/** ポジションごとの、支配下にいてほしい人数 */
export const IDEAL_COUNT: Record<TradeGroup, number> = { SP: 12, RP: 16, C: 6, IF: 16, OF: 12 };
/** この年齢以上を「高齢」、この年齢以下を「若手」と数える */
export const OLD_AGE = 32;
export const YOUNG_AGE = 24;
/** 点数の重み：リーグ平均との強さの差1点ごと、足りない人数の割合、主力の高齢の割合、若手がいない、FAで抜けそうな主力1人ごと */
export const NEED_WEIGHTS = { strength: 1, shortage: 30, old: 12, noYoung: 8, fa: 4 };
/** 今の力が平均よりこの点以上低ければ、即戦力の候補をすすめる（それ以外は将来性） */
export const NOW_NEED_GAP = 5;
