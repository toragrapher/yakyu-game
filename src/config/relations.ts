// 選手との関係の設定（仮置き。design.md 4.10）：相談と約束、出来高払い、引退試合、引退した選手のコーチ

// ---------- 相談 ----------
/** 月が替わったときに、相談が1件来る確率（話のある選手がいるとき） */
export const REQUEST_MONTHLY = 0.7;
/** 返事をしないまま、この日数がたつと、見送ったものとして扱う */
export const REQUEST_EXPIRE = 14;
/** 出番・先発の相談は、この日（月-日）まで（約束を果たす時間がなくなるため） */
export const REQUEST_LAST = '08-20';
/** 出番の約束：日数と、その間に一軍にいる日数・打席・投球アウト */
export const PLAY_PROMISE = { days: 30, firstDays: 18, pa: 20, outs: 15 } as const;
/** 先発の約束：日数と、その間の先発の回数 */
export const START_PROMISE = { days: 35, starts: 3 } as const;
/** 出番を求めるのは、一軍の同じポジションのいちばん下の選手より、この差までの力がある選手 */
export const PLAY_GAP = 2;
/** 契約の相談：出番の割合と、相場に対する年俸の割合（これより安いと相談に来る） */
export const CONTRACT_ASK = { usage: 0.6, ratio: 0.75 } as const;
/** 移籍を考えるのは、愛着がこの値以下の選手 */
export const TRADE_ATTACHMENT = 35;
/** 愛着の増減 */
export const REQUEST_ATTACHMENT = { promise: 4, wait: -3, refuse: -8, ignore: -5, kept: 8, broken: -15, persuaded: 8, failed: -5 } as const;
/** 引き留めの説得がうまくいく確率：基準と、愛着1ポイントごと・性格ごと */
export const PERSUADE = { base: 0.35, perAttachment: 0.01, loyal: 0.2, ambitious: -0.1 } as const;

// ---------- 出来高払い ----------
export type IncentiveKind = 'pa' | 'hr' | 'ip' | 'games' | 'title';
/** 条件の内容と、選手が「達成できる」と見込む割合（年俸に換算するときの重み） */
export const INCENTIVES: Record<IncentiveKind, { label: string; need: number; unit: string; belief: number; who: 'bat' | 'sp' | 'rp' | 'all' }> = {
  pa: { label: '一軍で400打席', need: 400, unit: '打席', belief: 0.55, who: 'bat' },
  hr: { label: '一軍で20本塁打', need: 20, unit: '本塁打', belief: 0.35, who: 'bat' },
  ip: { label: '一軍で120回', need: 120, unit: '回', belief: 0.55, who: 'sp' },
  games: { label: '一軍で50登板', need: 50, unit: '登板', belief: 0.5, who: 'rp' },
  title: { label: 'タイトルを1つ以上獲得', need: 1, unit: '個', belief: 0.12, who: 'all' },
};
/** 出来高は、年俸のこの割合まで */
export const INCENTIVE_MAX = 1;
/** 他球団がFAの選手に出来高を付ける確率と、年俸に対する割合・その分の年俸の割引 */
export const AI_INCENTIVE = { chance: 0.3, rate: 0.15, discount: 0.07 } as const;
/** 達成した選手の愛着 */
export const INCENTIVE_ATTACHMENT = 2;

// ---------- 引退 ----------
/** 引退の表明：この年齢以上で、9月の時点で引退の基準に届きそうな、自球団で一軍に出た年が年数以上の選手 */
export const FAREWELL_AGE = 33;
export const FAREWELL_YEARS = 3;
/** 引退試合：観客の倍率、ライト層の増え方、残る選手の愛着 */
export const FAREWELL = { crowd: 1.25, light: 0.015, attachment: 3 } as const;

// ---------- 引退した選手がコーチに ----------
/** コーチになるのに必要なプロ年数 */
export const ALUMNI_YEARS = 10;
/** 候補になるのに必要な、通算の実績（殿堂の点数）。[元自球団の選手, ほかの球団の選手] */
export const ALUMNI_SCORE: [number, number] = [0.1, 0.25];
/** 1年に候補になる人数の上限と、候補に残る年数 */
export const ALUMNI_PER_YEAR = 4;
export const ALUMNI_KEEP = 3;
/** 育成力：基準、通算の実績1つ分（殿堂の点数）、散らばり。元自球団の選手は年俸が安い */
export const ALUMNI_SKILL = { base: 46, perScore: 22, sd: 9 } as const;
export const ALUMNI_HOME_DISCOUNT = 0.8;
