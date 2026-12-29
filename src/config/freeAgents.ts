// 自由契約の選手との交渉の設定（仮置き。design.md 7.0.10）

/** 希望額：今年の年俸に対する割合の基準と範囲 */
export const FREE_WISH = {
  base: 0.5,
  /** 関心のある球団1つごと */
  perClub: 0.12,
  /** 若い（この年齢以下）・年齢が高い（この年齢以上） */
  youngAge: 27, young: 0.08, oldAge: 33, old: -0.1,
  /** 一軍の出番の割合1つ分 */
  usage: 0.12,
  /** 選手ごとのぶれ（±） */
  noise: 0.08,
  range: [0.3, 0.9] as [number, number],
  /** 1週間たつごとに下がる割合 */
  weekly: 0.06,
};
/**
 * 来年の所属がない不安（0〜1）。市場が開いて from 週を過ぎると（年明け）ふくらみ、full 週（1月21日）で最大になる。
 * 関心のある球団1つごとに、不安は calm の割合だけ小さい
 */
export const FREE_WORRY = {
  from: 3, full: 6, calm: 0.25,
  /** 不安が最大のとき、希望額がさらに下がる割合 */
  salary: 0.35,
  /** 不安がこの値以上なら、複数年と一軍確約にこだわらない */
  giveUp: 0.5,
  /** 不安が最大のとき、育成契約を受ける見込みに足す分 */
  ikusei: 0.3,
};
/** 年数と一軍確約の希望 */
export const FREE_YEARS: readonly (readonly [number, number])[] = [[1, 80], [2, 20]];
export const FREE_PROMISE = 0.15;
/** 関心のある球団がないとき、満足度に足す分（少し低い条件でも受ける） */
export const FREE_UNPOPULAR = 0.25;

/** 関心を持つ球団の数の上限、力の見誤り（標準偏差）、比べる相手（主力の人数の何倍の順位の選手か）と、上回っていてほしいポイント */
export const FREE_FANS_MAX = 3;
export const FREE_SCOUT_NOISE = 3;
export const FREE_DEPTH = 1.6;
export const FREE_FANS_GAIN = 1;
/** 他球団：1週間で、関心のある選手と契約する確率と、1年に獲る人数の上限 */
export const FREE_WEEKLY = 0.3;
export const FREE_AI_MAX = 3;
/** 競合：関心のある球団が本当に条件を出す確率と、その条件のよさ（満足度の平均と散らばり） */
export const FREE_BID = 0.65;
export const FREE_BID_SCORE: [number, number] = [0.02, 0.08];
/** 競合：足りないポジションの球団ほど、出番の面で有利（teamNeed が1を超えた分 × この値） */
export const FREE_BID_NEED = 0.3;

/** 育成契約の提示を受ける見込み：基準、総合がこの値を超えた1ポイントごと、若さ、関心のある球団1つごと */
export const FREE_IKUSEI = { base: 0.95, from: 42, perOverall: 0.04, youngAge: 24, young: 0.1, perClub: 0.25, max: 0.95 };

/** まとめて提示するときの割合の選択肢（希望額から） */
export const BULK_CUTS: readonly number[] = [0, 0.05, 0.1, 0.15, 0.2, 0.25];
/** 「おまかせで選ぶ」：足りない人数に対して、何倍の人数に声をかけるか（断られる分） */
export const SUGGEST_EXTRA = 1.25;
