// 年俸・予算の設定（仮置き。design.md 7.0 / 7.1 / 8）

/** 最低年俸（万円）：未確認のため仮置き */
export const MIN_SALARY_ROSTER = 440;
export const MIN_SALARY_IKUSEI = 240;

/** 日本人選手の最高年俸（万円） */
export const MAX_SALARY = 60000;

/** 年俸の目安：最低年俸 ＋ 係数 × exp((総合評価 − 基準) ÷ 伸び) */
export const SALARY_BASE = 1000;
export const SALARY_PIVOT = 50;
export const SALARY_SCALE = 8.5;
/** プロ1〜3年目は相場より低い（年数ごとの倍率） */
export const ROOKIE_SALARY_FACTOR: readonly number[] = [0.35, 0.5, 0.7];

/** 初期資金：オーナーが初年度に出す額（万円。2026-12-26 決定）。新しくできた自球団は newClub.ts の NEW_CLUB_FUNDS */
export const INITIAL_FUNDS = 150000;
/** 設立支援金：球団ができてから、年度を締めるたびにオーナーが出す額（万円。1年目から順に。ファンが少ないうちの赤字を補う） */
export const FOUNDING_SUPPORT: readonly number[] = [60000, 60000, 60000, 55000, 50000, 45000, 40000, 30000, 20000, 10000];
/** 遠征費・事務費（1年分。万円） */
export const TRAVEL_OFFICE_COST = 50000;
/** 球場運営費（1年分。万円）：球場の使用料・芝の手入れ・光熱費など。平均的な球団の額で、ファンがそれより少ない球団は、その分だけ安い（多くても増えない。全球団同じ） */
export const STADIUM_COST = 172000;
/** 使える資金に数える、これからのホームゲームの黒字の見込み（控えめに見るための倍率） */
export const GATE_FORECAST_RATE = 0.95;

/** スポンサー収益（万円）：基本額＋順位＋ポストシーズン＋スター選手。オーナーの目標の追加予算（平均1.2億円ほど）の分だけ、基本額を14億円から下げてある */
export const SPONSOR_BASE = 128000;
/** オーナーの目標がない年（目標ができる前のセーブの、途中の年）に、基本額へ足す分 */
export const SPONSOR_NO_GOALS = 12000;
/** リーグの順位ごとの上乗せ（1位から順に。足りない順位は最後の値） */
export const SPONSOR_RANK_BONUS = [60000, 40000, 25000, 10000, 0, 0];
export const SPONSOR_POSTSEASON = 10000;
export const SPONSOR_LEAGUE_WIN = 30000;
export const SPONSOR_CHAMPION = 50000;
/** スター選手：タイトルを取った選手1人ごと、総合がこの値以上の選手1人ごと */
export const SPONSOR_PER_TITLE = 10000;
export const SPONSOR_STAR_OVERALL = 80;
export const SPONSOR_PER_STAR = 5000;
