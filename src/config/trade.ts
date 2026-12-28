// トレードの設定（仮置き。2026-12-26 決定。期限は foreign.ts の SIGNING_DEADLINE と同じ）

/** 1回に出せる人数（それぞれ） */
export const TRADE_MAX_PLAYERS = 3;
/** 金銭の上限と刻み（万円） */
export const TRADE_MAX_CASH = 30000;
export const TRADE_CASH_STEP = 1000;
/** 1か月に、同じ球団から断られてよい回数（それを超えると翌月まで話を聞かない） */
export const TRADE_REFUSALS_PER_MONTH = 3;

/** 選手の価値（点）：総合70で100点、TRADE_SCALE ポイント上がるごとに約2.7倍 */
export const TRADE_PIVOT = 70;
export const TRADE_SCALE = 7;
/** 若い選手は将来性も見る：この年齢以下での、将来性の重み */
export const TRADE_YOUTH: readonly [number, number][] = [[21, 0.55], [23, 0.45], [25, 0.3], [27, 0.12]];
/** 年齢による価値の倍率（この年齢以下なら） */
export const TRADE_AGE: readonly [number, number][] = [[27, 1], [30, 0.92], [32, 0.75], [34, 0.55], [99, 0.35]];
/** 金銭と価値：1億円あたりの点 */
export const TRADE_POINTS_PER_OKU = 60;
/** 相手が金銭を価値として数えるのは、出す選手の価値のこの割合まで（この点までは、割合によらず数える：控えの選手は金銭だけでも獲れる。大型選手には、この下限を使わない） */
export const TRADE_CASH_SHARE = 0.25;
export const TRADE_CASH_FREE = 40;
/** 助っ人は在籍が短いので割り引く */
export const TRADE_FOREIGN_FACTOR = 0.7;
/** 選手を1人受け入れるごとに引く点（枠を使うため） */
export const TRADE_SLOT_COST = 12;
/** 補強したいポジションの上乗せ（リーグ平均との差1ポイントあたり）と、その上下限 */
export const TRADE_NEED_PER_POINT = 0.03;
export const TRADE_NEED_RANGE: [number, number] = [0.8, 1.25];
/** 相手が応じるのに必要な、受け取る価値 ÷ 出す価値。中心選手（球団の上位の人数）は高く求める */
export const TRADE_ACCEPT = 1.05;
export const TRADE_CORE_PLAYERS = 3;
export const TRADE_CORE_ACCEPT = 1.4;
/** 長い離脱中の選手は受け取らない（日数） */
export const TRADE_INJURY_LIMIT = 45;

/** 相手からの打診：シーズン中は月ごとの確率、ストーブリーグは件数。受け取れる金銭の上限（万円） */
export const TRADE_OFFER_MONTHLY = 0.55;
export const TRADE_OFFER_OFFSEASON = 2;
export const TRADE_OFFER_MAX_CASH = 20000;

/** 他球団の選手の能力の幅（ドラフト候補の幅に対する倍率） */
export const RIVAL_WIDTH = 0.45;
/** 他球団が年俸を減らすために持ちかける金銭トレード：1年に話が来る確率（控えの選手）。金額は選手の価値どおり（最低1,000万円） */
export const SALE_CHANCE = 0.25;
/** 中心選手か、総合がこの値以上の選手（大型選手）は、金銭だけではほぼ譲らない */
export const STAR_OVERALL = 75;
/**
 * 主力の話が来る確率（50年に1回ほど）。主力とみなすのは、大型選手、その球団の総合の上位 SALE_REGULARS 人、
 * 自球団に来れば上位 SALE_MY_TOP 人に入る選手（弱い球団が、金銭だけで急に強くならないように）
 */
export const SALE_STAR_CHANCE = 0.02;
export const SALE_REGULARS = 16;
export const SALE_MY_TOP = 12;
/** 移籍した選手の、新しい球団への愛着 */
export const TRANSFER_ATTACHMENT = 40;

// ---------- 成立の見込みと、損得の目安（画面用。2026-12-27 決定） ----------
/** 見えている能力の幅の中で、本当の力がどこにあるかを何通り試すか */
export const FORECAST_TRIALS = 200;
/** 相手の年俸の負担が増えるとき、資金が足りる割合の目安（全球団・数年分の平均。どの球団が苦しいかは、画面に出さない） */
export const FORECAST_FUNDS_OK = 0.65;
/** 「見込みがある」とみなす割合（絞り込み用） */
export const FORECAST_HOPE = 0.3;
/** 損得の目安の言葉：自球団がもらう価値の割合（0.5が対等）が、この値までなら */
export const BALANCE_WORDS: readonly [number, string][] = [[0.36, '相手にかなり有利'], [0.46, '相手に有利'], [0.54, 'ほぼ対等'], [0.64, '自球団に有利'], [1.01, '自球団にかなり有利']];
/** 目盛りの両端 */
export const BALANCE_RANGE: [number, number] = [0.2, 0.8];
/** 相手の補強したいポジション・足りているポジションとして知らせる度合い */
export const NEED_NOTE = { want: 1.08, enough: 0.95 } as const;
