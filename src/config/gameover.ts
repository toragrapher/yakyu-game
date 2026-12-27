// ゲームオーバー（GM解任）の設定（design.md 7.4。仮置き）

/** Bクラス（リーグの下半分）がこの年数続くと解任 */
export const B_CLASS_LIMIT = 5;
/** 設立からこの年数は、Bクラスの年数に数えない */
export const GRACE_YEARS = 5;
/** 年度を締めたときの残高がこれを下回ると解任（万円） */
export const DEBT_LIMIT = -500000;
/** 残高がこれを下回ると、オーナーから警告（万円）。警告のない年に、いきなり解任にはしない */
export const DEBT_WARNING = -250000;
