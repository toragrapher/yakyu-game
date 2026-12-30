// リーグ設定と登録ルール（design.md 3）

/** リーグ名（0番目・1番目） */
export const LEAGUE_NAMES: readonly [string, string] = ['オーシャンリーグ', 'マウンテンリーグ'];

/** 各リーグの球団数の初期値（自球団を含めて6球団ずつ。既存11＋自球団） */
export const DEFAULT_TEAM_COUNTS: readonly [number, number] = [6, 6];
/** 標準の試合数。試合数が違う年は、1試合の客の入り・ファンの増減・成長に要る出場数を、この数に合わせてならす */
export const DEFAULT_GAMES = 143;
/** 1カード（同じリーグの相手1球団）の試合数：18試合から6試合きざみ。18試合が期間に入らない球団数のときだけ、FEW_PAIR_GAMES も選べる（2026-12-30 決定） */
export const PAIR_MIN = 18;
export const PAIR_STEP = 6;
export const FEW_PAIR_GAMES: readonly number[] = [6, 12];
/** 交流戦の、相手1球団あたりの試合数：なし／どちらか片方の球場で3試合／両方の球場で6試合 */
export type InterleaguePer = 0 | 3 | 6;
export const INTERLEAGUE_PER: readonly InterleaguePer[] = [0, 3, 6];

/** 交流戦の方式 */
export type InterleagueMode = 'period' | 'spread' | 'none';

/** 交流戦の初期値：期間集中型、1球団あたり18試合（相手リーグの球団数が6のとき、1カード3試合） */
export const DEFAULT_INTERLEAGUE_MODE: InterleagueMode = 'period';
export const DEFAULT_INTERLEAGUE_GAMES = 18;
/** 交流戦1カードの試合数の上限 */
export const MAX_GAMES_PER_CARD = 3;

/** 球団数の選択範囲（リーグごと） */
export const MIN_TEAMS_PER_LEAGUE = 4;
export const MAX_TEAMS_PER_LEAGUE = 12;

/** 最初のシーズンの年 */
export const FIRST_SEASON = 2027;

/** 日程：開幕は3月の最終金曜日。火〜木と金〜日の2カードで1週間、月曜は休み */
export const OPENING_MONTH = 3;
/** レギュラーシーズンは、この日までに終える（月-日。2026-12-30 決定）。入りきらないときだけ開幕を早め、いちばん早くて SEASON_FIRST 以降の最初の金曜日 */
export const SEASON_END = '09-30';
export const SEASON_FIRST = '03-01';
/** どの年でも3〜9月に入る、3連戦の数（オールスターの週を除く） */
export const MAX_SLOTS = 58;
/** 期間集中型の交流戦を始める時期（リーグ戦全体のうち、この割合を終えた後） */
export const INTERLEAGUE_START_RATIO = 0.3;

/** 支配下登録の上限 */
export const ROSTER_LIMIT = 70;
/** 一軍の出場選手登録の人数（未確認のため仮置き） */
export const FIRST_TEAM_SIZE = 29;

/**
 * 開幕に必要な人数（仮置き）。戦力の整理を終えるときに確かめる。
 * all は支配下＋育成（一軍と二軍の試合が組める人数）、roster は支配下だけ（一軍の登録に必要）
 */
export const OPENING_MIN = {
  all: { P: 22, C: 4, F: 22 },
  roster: { total: 29, P: 10, C: 2, F: 10 },
};
/** そのうち投手の人数の目安 */
/** 一軍の野手に、本職がこの人数はいるようにする（足りなければいるだけ） */
export const FIRST_TEAM_MIN: Record<'C' | '1B' | '2B' | '3B' | 'SS' | 'OF', number> = { C: 2, '1B': 1, '2B': 2, '3B': 1, SS: 2, OF: 4 };
export const FIRST_TEAM_PITCHERS = 13;
/** 先発ローテーションの人数 */
export const ROTATION_SIZE = 6;
/** 先発ローテーションの最低の人数（手で5人にできる。本職が足りないときも、ここまでは必ず埋める） */
export const ROTATION_MIN = 5;
/** セットアッパーの人数と、最低の人数 */
export const SETUP_SIZE = 2;
export const SETUP_MIN = 1;
/** 自動の入れ替えで守る、一軍の本職の人数（先発、中継ぎ・抑え） */
export const PITCHER_MIN = { SP: 6, RP: 5 } as const; // SP は、ローテーションを5人にしている球団では5
/** 手で決めた打順は、この人数以上が一軍に残っている間は守る（それより減ったら、自動で組み直す） */
export const LINEUP_KEEP_MIN = 5;
/** 一軍の外国人選手の上限 */
export const FOREIGN_FIRST_TEAM_LIMIT = 4;

/** 規定打席（試合数×3.1）と規定投球回（試合数×1.0） */
export const QUALIFY_PA_PER_GAME = 3.1;
export const QUALIFY_IP_PER_GAME = 1.0;
