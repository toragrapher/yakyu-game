// ゲームオーバー（GM解任）の設定（design.md 7.4。仮置き）

/** Bクラス（リーグの下半分）がこの年数続くと解任 */
export const B_CLASS_LIMIT = 5;
/** 設立からこの年数は、Bクラスの年数に数えない */
export const GRACE_YEARS = 5;
/** 年度を締めたときの残高がこれを下回り、オーナーの緊急支援でも届かなければ解任（万円） */
export const DEBT_LIMIT = 0;
