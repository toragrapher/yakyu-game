// 秋の教育リーグの設定（仮置き。2026-12-27 決定。design.md 4.3）
/** 送り出せる年齢（この年齢以下）と人数、1人の費用（万円） */
export const AUTUMN_AGE = 24;
export const AUTUMN_MAX = 4;
export const AUTUMN_COST = 500;
/** 能力1つごとに伸びる確率と、伸びる幅（上限まで） */
export const AUTUMN_GAIN = { chance: 0.42, amount: [1, 2] as [number, number] } as const;
/** 大きくつかむ確率と、そのときの1つの能力の伸び・上限の上がり方 */
export const AUTUMN_BIG = { chance: 0.08, amount: [4, 6] as [number, number], cap: 3 } as const;
/** 疲れがたまり、開幕に出遅れる確率と日数 */
export const AUTUMN_TIRED = { chance: 0.08, days: [20, 40] as [number, number] } as const;
/** 送り出した選手の愛着 */
export const AUTUMN_ATTACHMENT = 2;
