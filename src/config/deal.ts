// 複数年契約と一軍確約の設定（仮置き。2026-12-26 決定）

/** 契約できる最長の年数 */
export const DEAL_MAX_YEARS = 4;
/** 一軍確約を破ったとき：違約金（年俸に対する割合）、愛着の低下 */
export const PROMISE_FINE = 0.1;
export const PROMISE_ATTACHMENT = 30;
/** 確約を破ると、その後の1年、ほかの選手との交渉でも信用が下がる（1回ごとの点数。交渉の満足度から引く） */
export const PROMISE_TRUST = 0.05;
/** 他球団：FAの選手と結ぶ年数（年齢の上限 → 年数の幅）、助っ人と2年契約を結ぶ確率 */
export const AI_FA_YEARS: readonly [number, [number, number]][] = [[30, [3, 4]], [34, [2, 3]], [99, [1, 2]]];
export const AI_FOREIGN_TWO_YEARS = 0.3;
/** 割高な複数年契約の選手は、残りの年数が長いほどトレードの価値が下がる（1年ごとの上乗せ） */
export const DEAL_TRADE_WEIGHT = 0.5;
