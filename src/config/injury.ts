// 故障の設定（仮置き。design.md 4.6）

/** 野手が1試合に先発出場したとき・投手が1球投げるごとに、故障する確率 */
export const INJURY_PER_GAME = 0.0024;
export const INJURY_PER_PITCH = 0.00014;
/** 疲労100のときの倍率の上乗せ（疲労50なら半分） */
export const INJURY_FATIGUE = 2.0;
/** 年齢：この年齢を超えた1歳ごとの上乗せ */
export const INJURY_AGE_FROM = 29;
export const INJURY_PER_AGE = 0.08;
/** 人工芝の倍率（野手） */
export const INJURY_TURF = 1.15;

/** 故障の重さ：出やすさ、離脱の日数、能力が下がるポイント（重いときだけ） */
export const INJURY_KINDS: readonly { weight: number; days: [number, number]; drop: number; bat: readonly string[]; pitch: readonly string[] }[] = [
  { weight: 50, days: [5, 14], drop: 0, bat: ['腰の張り', '太ももの張り', '手首の打撲', '死球による打撲'], pitch: ['肩の張り', '背中の張り', '指のマメ'] },
  { weight: 35, days: [15, 45], drop: 0, bat: ['太ももの肉離れ', '脇腹の肉離れ', '足首の捻挫'], pitch: ['ひじの炎症', '脇腹の肉離れ', '肩の炎症'] },
  { weight: 13, days: [60, 130], drop: 2, bat: ['手の骨折', 'ひざの半月板損傷', '肩の脱臼'], pitch: ['肩の腱板損傷', '疲労骨折', 'ひじの靱帯損傷'] },
  { weight: 2, days: [180, 300], drop: 4, bat: ['ひざの前十字靱帯断裂', 'アキレス腱断裂'], pitch: ['ひじの靱帯断裂', '肩の手術'] },
];
/** 能力が下がるときの、能力の数 */
export const INJURY_DROP_ABILITIES = 2;
/** オフシーズンの間に回復する日数（シーズン終了から翌年の開幕まで） */
export const INJURY_OFFSEASON_DAYS = 170;
