// 覚醒と、移籍による開花・不適応の設定（提案・仮置き。design.md 4.4・4.5）

/** 月が替わるたびに、1人の選手に「前ぶれ」が出る確率の基準（年齢・出場・コーチ・活躍で変わる） */
export const OMEN_BASE = 0.0017;
/** 年齢ごとの起きやすさ [この年齢以下, 倍率] */
export const OMEN_BY_AGE: readonly [number, number][] = [[18, 0.7], [22, 1.2], [27, 1.5], [30, 0.7], [33, 0.2], [99, 0]];
/** 出場：0（出ていない）〜満額（ほぼ毎試合）。二軍の出場は半分で数える */
export const OMEN_PLAY: [number, number] = [0.15, 1.6];
/** 活躍していると上がる（perfFactor が1を超えた分 × この値） */
export const OMEN_PERF = 4;
/** コーチの伸びの倍率（1が普通）が1を超えた分・下回った分 × この値 */
export const OMEN_COACH = 2;
/** 前ぶれの次の月に、本当に覚醒する確率。一軍か、二軍で出ているか、故障中か。強化指定なら足す */
export const AWAKEN_CHANCE = { first: 0.6, farm: 0.4, hurt: 0.1, focus: 0.2 } as const;
/** 1人が覚醒する回数の上限と、次までに空ける年数 */
export const AWAKEN_MAX = 2;
export const AWAKEN_GAP_YEARS = 4;
/** 2つの能力が上がる確率と、上がる量（10でおよそ1ランク） */
export const AWAKEN_TWO = 0.35;
export const AWAKEN_GAIN_ONE: [number, number] = [11, 18];
export const AWAKEN_GAIN_TWO: [number, number] = [8, 12];
/** この値以上の能力は、覚醒の対象にしない */
export const AWAKEN_ABILITY_MAX = 88;

/** 移籍してから合う・合わないが決まるまでの最短の日数（次に月が替わる日に決まる） */
export const ADAPT_DAYS = 20;
/** 開花・不適応の起きやすさの基準と、理由ごとの増減 [開花, 不適応] */
export const ADAPT_BASE: [number, number] = [0.15, 0.14];
export const ADAPT_BY = {
  /** 出身地の球団に来た（地元志向の選手はさらに） */
  local: [0.1, -0.06],
  localLover: [0.14, -0.08],
  /** 地元志向の選手が、よその土地に来た */
  localAway: [-0.03, 0.1],
  loyal: [0, 0.06],
  ambitious: [0.08, 0],
  /** 前の球団では二軍だった */
  wasFarm: [0.06, 0],
  foreign: [0.02, 0.07],
  /** オールスターで交流のあった選手がいる */
  friend: [0.04, -0.05],
  /** 球場が合う・合わない */
  parkGood: [0.08, -0.04],
  parkBad: [-0.04, 0.08],
} as const satisfies Record<string, readonly [number, number]>;
/** マイペースな選手は、どちらも起きにくい */
export const ADAPT_MYPACE = 0.5;
/** 変わる量（2つの能力）と、ずっと続く確率 */
export const ADAPT_SIZE: [number, number] = [5, 9];
export const ADAPT_FOREVER = 0.15;
/** 球場との相性を見る能力の境目 */
export const PARK_ABILITY = 65;
