// 収入の種類とファンづくりの設定（仮置き。design.md 7.5）。金額は万円
// 標準の契約の合計（放映権＋スポンサー＋年間シート＋ファンクラブ）は、分ける前のスポンサー基本額（12.8億円）とほぼ同じにする

// ---------- 契約 ----------
export type TvKind = 'national' | 'local' | 'net' | 'auto';
/** 放映権：年数、決まった額、ファンの多さに応じた額、毎月増えるライト層（人） */
export const TV: Record<TvKind, { name: string; note: string; years: number; base: number; perFans: number; light: number }> = {
  national: { name: '全国放送の局', note: '決まった額を長く受け取れる', years: 3, base: 50000, perFans: 0, light: 0 },
  local: { name: '地元の局', note: '額は少ないが、毎日流れるのでライト層が増える', years: 1, base: 43000, perFans: 0, light: 700 },
  net: { name: 'ネット配信', note: 'ファンが多い球団ほど額が増える', years: 2, base: 28000, perFans: 21000, light: 0 },
  auto: { name: 'リーグにおまかせ', note: '選ばなかった年の契約', years: 1, base: 48000, perFans: 0, light: 0 },
};
/** スポンサーの標準の額（ファンの多さの0.5乗に比例）と、3つの条件 */
export const SPONSOR_STD = 44000;
export const SPONSOR_PLANS = [
  { key: 'long', note: '長く安定', years: 3, rate: 0.96, bonus: 0 },
  { key: 'middle', note: '標準', years: 2, rate: 1, bonus: 0 },
  { key: 'result', note: 'リーグ3位以内なら上乗せ', years: 1, rate: 0.8, bonus: 0.42 },
] as const;
export const SPONSOR_AUTO = 0.95;
/** 命名権：標準の額（年）、年数、契約したときに離れるファンの割合（コア層・ライト層） */
export const NAMING = { std: 15000, years: [3, 5], rates: [1.08, 0.96], lose: { core: 0.015, light: 0.02 } } as const;
/** 架空の会社（name は会社名、short は球場名に付く名前） */
export const COMPANIES: readonly { name: string; short: string }[] = [
  { name: 'ミナモ製菓', short: 'ミナモ' }, { name: 'ホシゾラ電機', short: 'ホシゾラ' }, { name: 'カゼノコ運輸', short: 'カゼノコ' }, { name: 'コモレビ食品', short: 'コモレビ' },
  { name: 'アカリノ住宅', short: 'アカリノ' }, { name: 'モリノネ信用金庫', short: 'モリノネ' }, { name: 'ナギサノ飲料', short: 'ナギサノ' }, { name: 'コダマル通信', short: 'コダマル' },
  { name: 'ヒダマリ薬品', short: 'ヒダマリ' }, { name: 'イロドリノ印刷', short: 'イロドリノ' }, { name: 'ソラマメ保険', short: 'ソラマメ' }, { name: 'ユキワリ乳業', short: 'ユキワリ' },
];

// ---------- 年間シートとファンクラブ ----------
export type PriceKey = 'low' | 'mid' | 'high';
export const PRICE_NAME: Record<PriceKey, string> = { low: '安め', mid: '標準', high: '高め' };
/** 年間シート：標準の額（コア層の0.7乗に比例）、値段ごとの収入の倍率と、年度末のコア層の増減 */
export const SEASON_SEAT = { std: 17000, income: { low: 0.85, mid: 1, high: 1.15 }, core: { low: 0.008, mid: 0, high: -0.008 } } as const;
/** ファンクラブ：標準の額（ファンの0.7乗に比例）、会費ごとの収入の倍率と、年度末のコア層の増減 */
export const FAN_CLUB = { std: 15000, income: { low: 0.78, mid: 1, high: 1.22 }, core: { low: 0.009, mid: 0, high: -0.009 } } as const;
/** 他球団がまとめて受け取る、そのほかの契約（命名権などの差） */
export const OTHER_CONTRACTS = 2000;

/** リーグ分配金：ファンの多さがリーグ平均から100%離れるごとの額と、上限 */
export const SHARE = { rate: 230000, cap: 50000 } as const;

// ---------- イベント試合 ----------
export type EventKey = 'uniform' | 'fireworks' | 'family' | 'gift' | 'local';
/** 1回で週末のホームゲーム3試合に行う。cost は3試合の合計、crowd はライト層の来場、goods は売上、light・core は1試合ごとに増えるファン（人）、best は効果が上がる月 */
export const EVENTS: Record<EventKey, { name: string; note: string; cost: number; crowd: number; goods: number; light: number; core: number; best: readonly number[] }> = {
  uniform: { name: '限定ユニフォーム', note: 'グッズがよく売れる', cost: 5500, crowd: 0.25, goods: 0.35, light: 300, core: 0, best: [6, 9] },
  fireworks: { name: '花火ナイター', note: '大勢が集まる。夏に強い', cost: 4500, crowd: 0.35, goods: 0.05, light: 250, core: 0, best: [7, 8] },
  family: { name: '家族の日', note: '新しいファンが増える', cost: 3000, crowd: 0.18, goods: 0.05, light: 650, core: 0, best: [5, 8] },
  gift: { name: '来場プレゼント', note: '来場とファンが、ほどよく増える', cost: 3500, crowd: 0.26, goods: 0, light: 350, core: 0, best: [4, 6] },
  local: { name: '地元の日', note: 'コア層が増える', cost: 1800, crowd: 0.08, goods: 0.05, light: 120, core: 65, best: [4, 9] },
};
export const EVENT_MONTHS = [4, 5, 6, 7, 8, 9] as const;
export const EVENT_GAMES = 3;
/** 効果が上がる月の倍率、同じ催しを繰り返したときの倍率（1回ごと）、年にこの回数を超えた分の倍率（1回ごと） */
export const EVENT_BEST = 1.2;
export const EVENT_REPEAT = 0.7;
export const EVENT_MANY = { from: 4, rate: 0.85 } as const;

/** 広告（毎月増えるライト層）と、地域とのつながり（毎月増えるコア層）：段階ごとの年間の費用と人数 */
export const AD = { cost: [0, 10000, 20000, 32000], light: [0, 1200, 2000, 2600] } as const;
export const LOCAL = { cost: [0, 6000, 12000, 19000], core: [0, 100, 160, 210] } as const;
export const PROMO_MAX = 3;
/**
 * 少年野球アカデミー（2026-12-27 決定）：0〜5段。段階ごとの年間の費用、毎月増えるコア層、
 * 有望なドラフト候補の中に出る「アカデミー出身」の人数の平均。候補に出るのは、続けてから delay 年後
 */
export const ACADEMY = {
  max: 5, delay: 3,
  cost: [0, 2000, 4000, 7000, 11000, 16000], core: [0, 15, 30, 45, 65, 90], prospects: [0, 0.25, 0.5, 0.8, 1.15, 1.5],
  /** アカデミー出身の選手：視察したのと同じだけ幅が狭い回数、入団したときの愛着、他球団が自分のアカデミーの選手を高く見る点 */
  seen: 3, attachment: 75, aiBonus: 3,
} as const;

// ---------- 選手の人気 ----------
export const FAME = {
  /** 総合がこの値を超えた分 × slope、活躍、プロ年数、月間MVP、若いスターの上乗せ */
  from: 46, slope: 1.7, perf: 140, perYear: 1, yearMax: 12, mvp: 7, youngAge: 24, youngOverall: 62, young: 8,
  /** 中継ぎと、二軍の選手の倍率 */
  relief: 0.8, farm: 0.6,
  /** 1か月に、目標へ近づく割合。移籍したときに残る割合 */
  move: 0.25, transfer: 0.7,
  /** グッズに効く人数（上位）と、リーグ平均からの差がグッズ・飲食の売上に効く割合・範囲 */
  top: 10, goods: 0.5, min: 0.85, max: 1.2,
  /** ★の区切り（この値以上で★2〜5） */
  stars: [22, 38, 54, 70],
} as const;
