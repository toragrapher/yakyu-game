// FAの設定（日数・補償は design.md 3章。確率などは仮置き。2026-12-26 決定）

/** 一軍登録がこの日数で1年と数える（1シーズンの上限） */
export const FA_DAYS_PER_YEAR = 145;
/** 権利を得る年数：高校出身、大学・社会人出身。2度目からは、前の宣言から4年 */
export const FA_YEARS_HIGH_SCHOOL = 8;
export const FA_YEARS_OTHERS = 7;
export const FA_YEARS_AGAIN = 4;

/** FA権を持つ選手の希望額の上乗せと、引き留めに応じる確率の上限（性格ごとの差、愛着1ポイントあたり） */
export const FA_WISH_PREMIUM = 1.2;
export const FA_STAY_MAX = 0.6;
export const FA_STAY_BY_PERSONALITY: Record<string, number> = { loyal: 0.25, ambitious: -0.2, money: -0.05, local: 0.05 };
export const FA_STAY_PER_ATTACHMENT = 0.006;

/** AI球団の選手：この総合以上で権利があれば宣言する確率と、性格ごとの差 */
export const FA_MIN_OVERALL = 64;
export const FA_DECLARE = 0.3;
export const FA_DECLARE_BY_PERSONALITY: Record<string, number> = { loyal: -0.2, ambitious: 0.2, money: 0.1 };

/** 1球団が1年に獲得できる人数 */
export const FA_MAX_SIGN = 2;
/** AI球団の提示額（希望額に対する倍率の幅）と、手を挙げる球団の数の上限 */
export const FA_AI_BID: [number, number] = [0.9, 1.2];
export const FA_AI_BIDDERS = 3;
/** 元の球団の残留の提示 */
export const FA_HOME_BID: [number, number] = [0.85, 1.05];
/** 選手が球団を選ぶ点数：提示額 ÷ 希望額 に足すもの */
export const FA_SCORE = { home: 0.05, homeLoyal: 0.2, local: 0.08, localLover: 0.25, winner: 0.1, winnerAmbitious: 0.2, moneyWeight: 1.6, noise: 0.05 };
/** 提示額 ÷ 希望額 がこれより低いと、選ばない */
export const FA_MIN_RATIO = 0.8;

/** 補償のランク（元の球団の、日本人選手の年俸順位）と、プロテクトの人数 */
export const FA_RANK_A = 3;
export const FA_RANK_B = 10;
export const FA_PROTECT = 28;
/** 旧年俸に対する金銭：[金銭だけ, 選手＋金銭]。2度目以降は下がる */
export const FA_COMPENSATION = {
  first: { A: [0.8, 0.5], B: [0.6, 0.4], C: [0, 0] },
  again: { A: [0.4, 0.25], B: [0.3, 0.2], C: [0, 0] },
} as const;
/** AI球団が、金銭だけでなく選手を求める目安（トレードの価値の点） */
export const FA_AI_WANTS_PLAYER = 25;
