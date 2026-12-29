// 助っ人・FAとの契約交渉の設定（仮置き。2026-12-26 決定）

/** 選手が何を重く見るか */
export type Priority = 'money' | 'stability' | 'play' | 'win' | 'home';
export const PRIORITY_LABEL: Record<Priority, string> = { money: 'お金', stability: '長い契約', play: '出番', win: 'チームの強さ', home: '地元' };

/** 回答までの日数、1人に条件を出せる回数 */
export const REPLY_DAYS: [number, number] = [5, 9];
export const MAX_TRIES = 3;

/** 満足度：0以上なら合意、COUNTER 以上なら「条件しだい」、GIVE_UP より低ければ交渉打ち切り。ぶれの大きさ */
export const COUNTER = -0.15;
export const GIVE_UP = -0.35;
export const REPLY_NOISE = 0.03;
/** 満足度の重み。年俸は希望との割合の差に掛け、ほかは1つ違うごとの点数 */
export const TERM_WEIGHTS = {
  salary: 1.4, salaryMoney: 2.0,
  yearShort: 0.07, yearLong: 0.03, stability: 2,
  /** 単年契約を強く望む選手（FA）に、2年以上を出したとき */
  shortOnly: 0.2,
  /** 自球団からFAになった選手：残りたい気持ち（愛着50のとき）と、愛着1ポイントごと */
  stayBase: 0.04, stayLove: 0.002,
  promise: 0.1, promiseExtra: 0.03, play: 2,
  win: 0.3, winBig: 1.0,
  home: 0.03, homeBig: 0.12,
};

/** 助っ人の希望：年俸（表に出ている評判の額に対する倍率）、年数の出やすさ、確約を望む確率、重く見ること */
export const FOREIGN_WISH = {
  salary: [0.95, 1.15] as [number, number],
  years: [[1, 65], [2, 30], [3, 5]] as [number, number][],
  promise: 0.5,
  priority: [['money', 40], ['stability', 20], ['play', 30], ['win', 10]] as [Priority, number][],
};
/** FA（と自球団のFA権を持つ選手）の希望 */
export const FA_WISH = {
  salary: [0.97, 1.1] as [number, number],
  promise: 0.35,
  /** 性格で決まらないときの、重く見ること */
  priority: [['money', 30], ['stability', 35], ['play', 20], ['win', 15]] as [Priority, number][],
};

/** 相手の希望の見え方：知識0〜1。助っ人は海外スカウト（1人ごと）とデータ分析室、FAはスカウトルームとデータ分析室（Lvが1つ上がるごと） */
export const KNOW = { overseasScout: 0.12, dataForeign: 0.13, scoutRoom: 0.125, dataFa: 0.125, own: 0.6, free: 0.6 };
/** 知識がこの値以上なら、年数・重く見ることがわかる／確約と見込みもわかる */
export const KNOW_MID = 0.35;
export const KNOW_HIGH = 0.7;
/** 金額の幅（±の割合）：知識0のときと1のとき */
export const WISH_WIDTH: [number, number] = [0.3, 0.04];

/** 引き留め（契約更改）：複数年1年ごと・一軍確約で、宣言せずに残る確率の上限が上がる */
export const STAY_PER_YEAR = 0.12;
export const STAY_PROMISE = 0.08;

/** 他球団：オフに1週間で、空いている助っ人の枠1つを埋める確率 */
export const AI_FOREIGN_WEEKLY = 0.16;
/** FA：まだ決まっていない選手が、その週に行き先を決める確率（最初の週は決めない） */
export const FA_WEEKLY_SETTLE = 0.35;

/** 契約金：年俸のこの割合に、自動で決まる（助っ人は foreign.ts の FOREIGN_BONUS_RATE）。他球団も同じ。契約更改と自由契約の選手にはない */
export const FA_BONUS_RATE = 0.1;
