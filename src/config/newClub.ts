// 新しくできた球団（自球団）の始まりの厳しさ（仮置き。2026-12-27 決定。design.md 3章）。効くのは自球団だけで、他球団を有利にする補正はしない

/** 始まりの資金（万円）。ほかの球団は budget.ts の INITIAL_FUNDS */
export const NEW_CLUB_FUNDS = 100000;

/** 新しい球団である度合いは、1年目が1で、この年数で0になる */
export const NEW_CLUB_YEARS = 5;
/** 選手の不安：3位以内に入った年ごとに、度合いがこれだけ早く下がる */
export const TRUST_RANK = 3;
export const TRUST_PER_GOOD_YEAR = 0.2;
/** 不安が1のとき、助っ人・FA・自由契約の選手の希望額の上乗せ（割合）と、条件への満足度から引く分 */
export const WARY_SALARY = 0.2;
export const WARY_SCORE = 0.08;

/** 育成の遅れ：度合いが1のとき、選手の伸びがこの割合だけ小さい。練習場がこのレベルになれば、遅れはなくなる（間のレベルなら、その分だけ小さくなる） */
export const GROWTH_LAG = 0.2;
export const GROWTH_LAG_CLEAR = 5;
