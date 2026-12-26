// スカウト配置（仮置き。2026-12-26 決定）
export type RegionKey = 'hokkaidoTohoku' | 'kanto' | 'hokushinetsu' | 'tokai' | 'kinki' | 'chugoku' | 'shikoku' | 'kyushu' | 'overseas';

export const REGIONS: readonly { key: RegionKey; name: string; prefs: readonly string[] }[] = [
  { key: 'hokkaidoTohoku', name: '北海道・東北', prefs: ['北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県'] },
  { key: 'kanto', name: '関東', prefs: ['茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '東京都', '神奈川県'] },
  { key: 'hokushinetsu', name: '甲信越・北陸', prefs: ['新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県'] },
  { key: 'tokai', name: '東海', prefs: ['岐阜県', '静岡県', '愛知県', '三重県'] },
  { key: 'kinki', name: '近畿', prefs: ['滋賀県', '京都府', '大阪府', '兵庫県', '奈良県', '和歌山県'] },
  { key: 'chugoku', name: '中国', prefs: ['鳥取県', '島根県', '岡山県', '広島県', '山口県'] },
  { key: 'shikoku', name: '四国', prefs: ['徳島県', '香川県', '愛媛県', '高知県'] },
  { key: 'kyushu', name: '九州・沖縄', prefs: ['福岡県', '佐賀県', '長崎県', '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県'] },
  { key: 'overseas', name: '海外（助っ人）', prefs: [] },
];

/** 全体の人数の上限と、1地域の上限 */
export const SCOUT_MAX = 10;
export const SCOUT_MAX_PER_REGION = 4;
/** 最初の配置（3人） */
export const SCOUT_START: Partial<Record<RegionKey, number>> = { kanto: 1, kinki: 1, kyushu: 1 };
/** スカウト1人の年俸（万円） */
export const SCOUT_SALARY = 3000;
/** 地域の人数ごとの、能力の幅の倍率（0〜4人） */
export const WIDTH_BY_SCOUTS: readonly number[] = [1.15, 0.92, 0.8, 0.7, 0.62];
