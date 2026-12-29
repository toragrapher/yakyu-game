// 契約更改での複数年契約の設定（仮置き。2026-12-29 決定）

export const MULTI_YEAR = {
  /** 契約の長さへの考え：愛着（−1〜1）に足す、性格ごとの差と、選手ごとのぶれ。この値以下なら単年を強く希望、以上なら長い契約に前向き */
  byPersonality: { loyal: 0.4, ambitious: -0.4, money: -0.15, local: 0.1 } as Partial<Record<string, number>>,
  noise: 0.35,
  short: -0.3,
  long: 0.35,
  /** 年齢ごとの、1年のふつうの伸び（総合。この年齢まで）。先の昇給の見積もりに使う */
  growth: [[22, 3], [25, 2], [28, 0.8], [31, 0], [34, -1.5], [99, -3]] as readonly (readonly [number, number])[],
  /** 年俸の見積もりが下がる限度（1年ごと、平均） */
  floor: 0.88,
  /** FA権を得る時期をまたぐ契約の上乗せと、長い契約に前向きな選手の割引 */
  giveUpFa: { short: 1.15, normal: 1.06, long: 1.02 },
  longDiscount: 0.96,
  /** 条件に納得していても、複数年を受ける割合 */
  accept: { short: 0.08, normal: 0.95, long: 1 },
  /** 一軍確約の値打ち（年俸に対する割合。出番の少ない選手ほど大きい） */
  promise: [0.02, 0.08] as [number, number],
  /** 他球団：複数年を持ちかける割合と、選手が受ける割合 */
  aiOffer: 0.8,
  aiAccept: { short: 0.08, normal: 0.6, long: 0.9 },
};
