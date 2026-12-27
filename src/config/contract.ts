// 契約更改の設定（提案・仮置き）

export const CONTRACT = {
  /** 成績の倍率：打者は OPS が .700 から 0.1 上がるごとに +opsWeight×0.1 */
  opsWeight: 1.5,
  /** 投手は防御率が 3.60 から 1 下がるごとに +eraWeight */
  eraWeight: 0.12,
  /** セーブ・ホールドポイント（半分）1つごと */
  reliefWeight: 0.006,
  perfMin: 0.7,
  perfMax: 1.4,
  /** 一軍の出場が少ない選手の倍率 */
  noPlayFactor: 0.85,
  minPa: 100,
  minIp: 20,
  /** 希望額は、今の年俸の何倍までか：下は一律。上は、今の年俸（万円）が高いほど小さい（間の額は、前後からなめらかに求める）。wishMaxAdd は、それに足せる額（万円） */
  wishMinRatio: 0.7,
  wishMaxRatio: [[1000, 2.1], [3000, 1.8], [6000, 1.6], [10000, 1.45], [20000, 1.35], [40000, 1.25]] as readonly (readonly [number, number])[],
  wishMaxAdd: 400,
  /** 一軍の出番の割合（0〜1）：この打席・試合、投球回・登板で満額。出番が少ないほど、昇給を求めにくく、断りにくい */
  fullPa: 300,
  fullGames: 120,
  fullIpStarter: 80,
  fullIpReliever: 35,
  fullGamesReliever: 40,
  /** 減額制限：1億円以下は25%、1億円超は40%まで */
  bigSalary: 10000,
  cutLimit: 0.25,
  bigCutLimit: 0.4,
  /** 提示額÷希望額がこれ以下だと必ず断る */
  refuseBelow: 0.8,
  /** 一軍の出番がまったくない選手の、上の値と、合意のしやすさの上乗せ */
  refuseBelowNoPlay: 0.65,
  noPlayBonus: 0.2,
  /** 出番の少ないFA権の選手が、希望どおりなら残る確率に近づく割合 */
  noPlayStay: 0.7,
  /** 性格と愛着による合意のしやすさ */
  moneyPenalty: 0.15,
  loyalBonus: 0.15,
  attachmentWeight: 0.004,
  attachmentDown: 5,
  attachmentUp: 3,
  /** この回数断られたら退団（自由契約） */
  maxRefusals: 3,
};

/** 育成契約の提示を受ける見込み（契約更改・戦力の整理） */
export const IKUSEI_OFFER = {
  base: 0.95,
  /** 一軍の出番の割合1つ分・総合がこの値を超えた1ポイントごとに下がる */
  byUsage: 1.5,
  overallFrom: 42,
  perOverall: 0.04,
  perAttachment: 0.004,
  oldAge: 30,
  old: 0.1,
  max: 0.97,
};

/** 育成から支配下に上げたときの愛着。他球団は、一軍のいちばん下の選手との差がこの値以内なら上げる */
export const IKUSEI_PROMOTE = { attachment: 6, gap: 3 } as const;
