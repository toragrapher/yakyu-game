// ポストシーズンの経験の設定（仮置き。design.md 4.12）

/** 1試合に出たときの経験：野手（先発・途中出場）、投手（先発・救援） */
export const STAGE_POINTS = { fielder: 6, bench: 3, starter: 14, reliever: 7 } as const;
/** 日本一になった球団で、試合に出た選手への上乗せ */
export const STAGE_CHAMPION = 10;
/** たまる経験の上限。年度を締めるたびに、この割合だけ残る */
export const STAGE_MAX = 100;
export const STAGE_KEEP = 0.6;
/** 愛着：1試合ごとと、1年の上限、日本一の上乗せ */
export const STAGE_ATTACHMENT = { perGame: 1, max: 6, champion: 3 } as const;
/** 年度末の伸び（ピーク前の選手）：その年の経験が full 以上なら、最大でこの割合だけ増える */
export const STAGE_GROWTH = { max: 0.15, full: 50 } as const;
/** 覚醒の前ぶれの出やすさ：経験が上限のとき、この割合だけ増える */
export const STAGE_OMEN = 0.8;
