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
/** 他球団が年俸を減らすために持ちかける金銭トレード：1年の件数と、金額（年俸に対する割合。最低1,000万円） */
export const SALE_OFFERS = 1;
export const SALE_PRICE = 0.5;
/** 移籍した選手の、新しい球団への愛着 */
export const TRANSFER_ATTACHMENT = 40;
