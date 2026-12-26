// 通算成績・記録・背番号・殿堂の設定（提案・仮置き。design.md 4.9）

/** 通算の節目。big は、他球団の選手でもお知らせに出す大記録 */
export interface MilestoneDef {
  kind: 'bat' | 'pitch';
  key: string;
  label: string;
  at: readonly number[];
  big: number;
  /** 残りがこの数以下になったら「もうすぐ」に出す */
  near: number;
}
export const MILESTONES: readonly MilestoneDef[] = [
  { kind: 'bat', key: 'h', label: '安打', at: [500, 1000, 1500, 2000, 2500, 3000], big: 2000, near: 15 },
  { kind: 'bat', key: 'hr', label: '本塁打', at: [100, 200, 300, 400, 500, 600], big: 300, near: 4 },
  { kind: 'bat', key: 'rbi', label: '打点', at: [500, 1000, 1500, 2000], big: 1500, near: 10 },
  { kind: 'bat', key: 'sb', label: '盗塁', at: [100, 200, 300, 400, 500], big: 300, near: 4 },
  { kind: 'bat', key: 'g', label: '試合出場', at: [1000, 1500, 2000, 2500], big: 2500, near: 5 },
  { kind: 'pitch', key: 'w', label: '勝', at: [50, 100, 150, 200, 250], big: 200, near: 2 },
  { kind: 'pitch', key: 'sv', label: 'セーブ', at: [100, 150, 200, 250, 300], big: 250, near: 4 },
  { kind: 'pitch', key: 'hld', label: 'ホールド', at: [100, 150, 200, 250], big: 200, near: 4 },
  { kind: 'pitch', key: 'k', label: '奪三振', at: [500, 1000, 1500, 2000, 2500], big: 2000, near: 15 },
  { kind: 'pitch', key: 'g', label: '登板', at: [300, 500, 700, 1000], big: 1000, near: 3 },
];
/** メインに出す「もうすぐ記録」の人数 */
export const NEAR_SHOWN = 3;

/** 記録の一覧に残す人数 */
export const RECORD_TOP = 10;
/** 1試合の球団記録は、この数を超えてから数え始める（開幕直後に何度も知らせないため） */
export const GAME_RECORD_MIN = { runs: 12, hits: 17, h: 4, hr: 2, rbi: 5, k: 11 } as const;
/** 歴史に残す、自球団の達成の数 */
export const FEATS_KEPT = 200;

/** 殿堂の候補になる点数の計算：通算の値 ÷ この数 の合計に、タイトルと在籍年数を足して 1 以上 */
export const HALL_UNIT = { h: 2000, hr: 400, sb: 700, w: 170, sv: 230, hld: 260 } as const;
export const HALL_PER_TITLE = 0.05;
export const HALL_PER_CLUB_YEAR = 0.03;
/** 候補になるのに必要な、自球団での年数（一軍に出た年） */
export const HALL_CLUB_YEARS = 5;

/** 助っ人の、日本での過去の年数の上限（最初からいる選手だけ） */
export const FOREIGN_PAST_MAX = 3;

/** 支配下の背番号は99まで。育成は100から */
export const NUMBER_MAX = 99;
/** 主力が優先して付ける番号 */
export const NUMBERS_PITCHER: readonly number[] = [18, 11, 17, 14, 19, 21, 16, 15, 13, 20, 12, 22, 29, 47, 28, 34, 26, 30, 41, 48];
export const NUMBERS_FIELDER: readonly number[] = [1, 3, 6, 5, 7, 8, 9, 2, 10, 4, 24, 25, 0, 31, 23, 27, 33, 51, 55, 44];

/** 過去の成績の推定に使う目安（総合 → 1年の平均の打席・投球回。検証ツールで測った平均） */
export const PAST_PA: readonly [number, number][] = [[44, 5], [48, 15], [52, 33], [56, 75], [60, 200], [64, 350], [68, 480], [72, 540], [80, 560]];
export const PAST_IP_SP: readonly [number, number][] = [[45, 2], [50, 13], [55, 53], [60, 95], [65, 125], [70, 140], [80, 155]];
export const PAST_IP_RP: readonly [number, number][] = [[50, 1], [55, 10], [60, 32], [65, 52], [70, 57], [85, 57]];
/** 巧打 → 打率、長打 → 1打席の本塁打、走塁 → 1打席の盗塁、総合 → 防御率 */
export const PAST_AVG: readonly [number, number][] = [[45, 0.213], [55, 0.236], [65, 0.259], [75, 0.274], [85, 0.286]];
export const PAST_HR: readonly [number, number][] = [[45, 0.005], [55, 0.0095], [65, 0.0173], [75, 0.03], [85, 0.045], [95, 0.06]];
export const PAST_SB: readonly [number, number][] = [[40, 0.0005], [50, 0.005], [60, 0.0093], [70, 0.0177], [80, 0.0307], [90, 0.04]];
export const PAST_ERA_SP: readonly [number, number][] = [[50, 5.4], [55, 4.3], [60, 4.05], [65, 3.7], [70, 3.4], [75, 3.0], [85, 2.7]];
export const PAST_ERA_RP: readonly [number, number][] = [[50, 4.8], [55, 4.2], [60, 3.75], [65, 3.5], [70, 3.1], [75, 2.8], [85, 2.2]];
/** 救援：総合 → 1登板あたりのホールド */
export const PAST_HOLD: readonly [number, number][] = [[55, 0.03], [60, 0.07], [65, 0.15], [70, 0.26], [80, 0.32]];
/** 抑えの選手が、過去に抑えだった年の割合と、1登板あたりのセーブ */
export const PAST_CLOSER_YEARS = 0.6;
export const PAST_SAVE = 0.58;
