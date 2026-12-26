// 球場の改修と新球場の設定（仮置き。design.md 6.3）。金額は万円
import type { SeatKey } from './gate';

/** 座席の増設：1回に増える数、工事費、1年の維持費、増やせる回数 */
export const SEAT_WORK: Record<SeatKey, { add: number; cost: number; upkeep: number; max: number }> = {
  S: { add: 400, cost: 60000, upkeep: 6000, max: 2 },
  A: { add: 1500, cost: 140000, upkeep: 18000, max: 2 },
  B: { add: 1500, cost: 110000, upkeep: 14000, max: 2 },
  OH: { add: 1200, cost: 70000, upkeep: 9000, max: 2 },
  OV: { add: 800, cost: 40000, upkeep: 5000, max: 2 },
};

/** 大型ビジョン：1段ごとの工事費・維持費と、ライト層の来場の増え方 */
export const VISION = { max: 2, cost: 40000, upkeep: 4000, light: 0.03 } as const;
/** 屋根：工事費と維持費（後から付けた屋根だけ。設立のときのドームは、これまでどおり） */
export const ROOF = { cost: 200000, upkeep: 8000 } as const;
/** 球場の形を変える工事 */
export const SHAPE_COST = { terrace: 15000, terraceOff: 5000, fence: 10000, natural: 20000, artificial: 15000 } as const;

/** 大きな工事（座席・屋根）が終わった次の年だけ、話題でライト層の来場が増える */
export const FRESH_WORK = 0.03;

// ---------- 新球場 ----------
export type SiteKey = 'center' | 'suburb' | 'bay';
/** 場所：土地などの費用、ライト層の来場の増え方、海沿いか */
export const SITES: readonly { key: SiteKey; name: string; note: string; cost: number; light: number; seaside: boolean }[] = [
  { key: 'suburb', name: '郊外の広い土地', note: '土地が安い。客足は今と変わらない', cost: 150000, light: 0, seaside: false },
  { key: 'bay', name: '海沿いの埋立地', note: '景色が人気。風が強い', cost: 270000, light: 0.05, seaside: true },
  { key: 'center', name: '駅に近い再開発地', note: '土地は高いが、仕事帰りの客が増える', cost: 450000, light: 0.1, seaside: false },
];
export type ScaleKey = 'compact' | 'middle' | 'grand';
/** 客席の規模：今の標準の球場（3.3万席）に対する倍率と、建物の費用 */
export const SCALES: readonly { key: ScaleKey; name: string; seats: number; cost: number }[] = [
  { key: 'compact', name: 'こぢんまり', seats: 0.95, cost: 600000 },
  { key: 'middle', name: '標準', seats: 1.1, cost: 800000 },
  { key: 'grand', name: '大きい', seats: 1.3, cost: 1200000 },
];
export const NEW_PARK = {
  /** 屋根を付ける費用と、1年の維持費 */
  roof: 350000, roofUpkeep: 8000,
  /** 頭金の割合、分割の回数、分割の手数料 */
  down: 0.3, years: 12, fee: 0.1,
  /** 着工してから使えるようになるまでに、今の球場で過ごすシーズンの数 */
  build: 2,
  /** 自前の球場になるので、球場運営費（使用料）がこれだけ下がる。そのうえで、席の数に比例して増える */
  rent: 25000,
  /** グッズ・飲食の売上の倍率（通路が広く、店が多い） */
  goods: 1.12,
  /** 開場からの年ごとの、ライト層の来場の増え方（話題） */
  fresh: [0.12, 0.08, 0.04],
} as const;

/** 他球団：座席・ビジョンを増やすのは、増える収入の見込みがこの年数で工事費に届くとき（形は変えず、新球場も建てない） */
export const AI_PARK_PAYBACK = 4;

// ---------- 球場ごとの特色 ----------
/** 広さごとの、両翼と中堅までの距離（m。球場ごとに少し違う）とフェンスの高さ（m） */
export const DISTANCE = { small: { wing: [94, 97], center: [117, 119] }, normal: { wing: [98, 100], center: [120, 122] }, large: { wing: [100, 102], center: [122, 125] } } as const;
export const FENCE_HEIGHT = { low: [2.4, 2.9], normal: [3.3, 4.0], high: [4.8, 5.8] } as const;
/** テラスがあると、外野の中間が近くなる（m） */
export const TERRACE_NEAR = 5;

/** 名物の風（屋外だけ） */
export const WIND_WORDS = {
  bay: ['夕方になると海からの風が吹き込む', '潮の香りがする強い海風が名物', '回によって向きが変わる海風に、外野手が泣かされる'],
  cold: ['山からの冷たい風が春先まで残る', '北寄りの乾いた風が、外野の上を抜けていく'],
  land: ['風は穏やかで、打球が素直に伸びる', 'スタンドに囲まれ、上空だけ風が回る', '夕暮れの涼しい風が心地よい'],
} as const;
/** 名物グルメ（都道府県ごと。一般的な郷土の料理） */
export const GOURMET: Record<string, string> = {
  北海道: 'じゃがバター', 青森県: 'りんごパイ', 岩手県: '冷麺', 宮城県: '牛たん串', 秋田県: 'きりたんぽ串', 山形県: '玉こんにゃく', 福島県: '桃のかき氷',
  茨城県: '干しいもアイス', 栃木県: '焼き餃子', 群馬県: '焼きまんじゅう', 埼玉県: '草加せんべい', 千葉県: '焼きはまぐり', 東京都: 'もんじゃ焼き', 神奈川県: 'しらす丼',
  新潟県: '笹団子', 富山県: 'ます寿司', 石川県: 'のどぐろ寿司', 福井県: 'ソースカツ丼', 山梨県: 'ほうとう', 長野県: '五平餅', 岐阜県: '鮎の塩焼き', 静岡県: '桜えびのかき揚げ',
  愛知県: 'みそカツ', 三重県: '伊勢うどん', 滋賀県: '近江牛コロッケ', 京都府: '抹茶パフェ', 大阪府: 'たこ焼き', 兵庫県: '明石焼き', 奈良県: '柿の葉寿司', 和歌山県: 'みかんジュース',
  鳥取県: 'かに汁', 島根県: '出雲そば', 岡山県: 'きびだんご', 広島県: 'お好み焼き', 山口県: '瓦そば', 徳島県: '阿波尾鶏の唐揚げ', 香川県: '讃岐うどん', 愛媛県: 'じゃこ天',
  高知県: 'かつおのたたき', 福岡県: '明太おにぎり', 佐賀県: 'シシリアンライス', 長崎県: 'ちゃんぽん', 熊本県: 'からし蓮根', 大分県: 'とり天', 宮崎県: 'チキン南蛮', 鹿児島県: '黒豚串', 沖縄県: 'タコライス',
};
