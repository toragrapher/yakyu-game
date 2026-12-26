// 現役ドラフトの設定（仮置き。2026-12-26 決定）

/** 1球団が出す人数（2人以上） */
export const ACTIVE_LIST_MIN = 2;
export const ACTIVE_LIST_MAX = 5;
/** 対象にできる年俸の上限（万円）と、プロ在籍年数の下限 */
export const ACTIVE_MAX_SALARY = 5000;
export const ACTIVE_MIN_YEARS = 2;
/** 自動で選ぶときに優先する年齢 */
export const ACTIVE_AUTO_AGE: [number, number] = [23, 30];
