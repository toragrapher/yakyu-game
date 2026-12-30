// ゲーム全体で使うデータの形

/** 投げる手 */
export type Throws = 'R' | 'L';
/** 打つ手（S＝両打） */
export type Bats = 'R' | 'L' | 'S';

/** 守備位置（投手以外） */
export type FieldPos = 'C' | '1B' | '2B' | '3B' | 'SS' | 'OF';
/** 本職のポジション */
export type MainPos = 'P' | FieldPos;
/** 投手の役割 */
export type PitcherRole = 'SP' | 'RP' | 'CL';

export type GrowthType = 'superEarly' | 'early' | 'normal' | 'late' | 'veryLate' | 'steady';
import type { UseKey } from '../config/wear';
import type { OpKey, OpLevel } from '../config/ops';
import type { IncentiveKind } from '../config/relations';
export type Personality = 'loyal' | 'ambitious' | 'money' | 'local' | 'mypace';
/** 入団前の経歴 */
export type Career = 'highSchool' | 'college' | 'industrial';
/** 打順適性 */
export type OrderFit = 'leadoff' | 'second' | 'cleanup' | 'middle' | 'lower';
/** 支配下か育成か */
export type ContractType = 'roster' | 'ikusei';
/** 一軍・二軍 */
export type Level = 'first' | 'farm';

export type Rank = 'S' | 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';

/** 野手の能力（投手も打席に立つので全員が持つ） */
export interface BatAbilities {
  contact: number; // 巧打
  power: number; // 長打
  speed: number; // 走塁
  defense: number; // 守備
}

/** 投手の能力 */
export interface PitchAbilities {
  velocity: number; // 速球
  control: number; // 制球
  breaking: number; // 変化球
  stamina: number; // 体力
}

export interface Player {
  id: number;
  familyName: string;
  givenName: string;
  age: number;
  birthPref: string; // 出身都道府県（助っ人は出身国）
  /** 助っ人外国人（一軍の登録は4人まで） */
  foreign?: boolean;
  throws: Throws;
  bats: Bats;
  mainPos: MainPos;
  role: PitcherRole | null; // 投手のみ
  /** 守備位置ごとの適性（0〜100。本職は100） */
  posFit: Partial<Record<FieldPos, number>>;
  bat: BatAbilities;
  pitch: PitchAbilities | null; // 投手のみ
  /** 能力上限（能力ごと） */
  batCap: BatAbilities;
  pitchCap: PitchAbilities | null;
  growthType: GrowthType;
  orderFit: OrderFit;
  // 隠しステータス
  personality: Personality;
  attachment: number; // 愛着 0〜100
  // 試合ごとに変わる値
  condition: number; // 調子 1(絶不調)〜5(絶好調)
  fatigue: number; // 疲労 0〜100
  /** 勤続疲労 0〜100（年をまたいでたまる。wear.ts） */
  wear?: number;
  // 契約・経歴
  salary: number; // 年俸（万円）
  contract: ContractType;
  /** 育成契約になって最初のシーズンの年（育成の間だけ） */
  ikuseiFrom?: number;
  career: Career;
  proYears: number; // プロ在籍年数
  /** 所属年数：この球団（t）で終えた年数。最初に年度を締めたときから数える（clubYears.ts） */
  stay?: { t: number; n: number };
  firstTeamDays: number; // 一軍登録日数の累計
  /** FA権の日数の累計（1年に数える上限あり）と、前に年度を締めたときの firstTeamDays */
  faDays?: number;
  faMark?: number;
  /** 契約：この年まで年俸が変わらない（until）。firstTeam は一軍確約。1年契約で確約もなければ持たない */
  deal?: { until: number; firstTeam?: boolean };
  /** 出来高払い（この条件を達成した年に払う。from から until の年まで。part は、途中で入団した年の残り試合の割合） */
  incentive?: { kind: IncentiveKind; amount: number; from: number; until: number; part?: number };
  /** 今季限りでの引退を表明した（game は引退試合を行うか。決めていなければなし） */
  retiring?: { date: string; game?: boolean; held?: boolean };
  /** オールスターに選ばれた年 */
  stars?: number[];
  /** 人気（0〜100。グッズの売上に効く） */
  fame?: number;
  /** FA宣言した回数 */
  faCount?: number;
  draftTeamId: number | null; // ドラフトで入団した球団
  teamId: number | null; // 所属球団（null＝無所属）
  level: Level;
  retired: boolean;
  /** 故障中なら、その内容と復帰までの日数 */
  injury?: { name: string; days: number ; first?: boolean };
  /** 前の年の終わりの総合評価（引退の判定に使う） */
  prevOverall?: number;
  /** 背番号（育成は100から）と、その番号を付けた球団 */
  no?: number;
  noTeam?: number;
  /** 一軍の年度別成績（古い順。出場した年だけ） */
  years?: YearLine[];
  /** 記録を取り始める前の通算（推定） */
  past?: { n: number; b?: number[]; p?: number[] };
  /** 能力の推移の控え（古い順。core/abilityLog.ts） */
  log?: AbilityPoint[];
  /** 月間MVPに選ばれた年と月 */
  mvps?: { y: number; m: number }[];
  /** 覚醒した年と、覚醒の前ぶれ（次に月が替わる日に結果が出る） */
  awakes?: number[];
  omen?: { date: string; say: string };
  /** 表彰と記録で、その年に伸びた合計（core/honors.ts） */
  honor?: { y: number; n: number };
  /** ベテランの指導（core/mentor.ts）：教えて身に付いた回数と、最後に教わった年 */
  taught?: number;
  lesson?: number;
  /** オールスターに投票か成績で選ばれ、他球団の選手と交流した年（続いている間だけ） */
  mates?: number[];
  /** ポストシーズンの経験（core/stage.ts）：たまっている経験、最後に出た年と、その年の試合数・経験・上がった愛着 */
  stage?: { exp: number; y: number; g: number; pt: number; love: number };
  /** 移籍したばかりで、合うかどうかがまだわからない（farm は前の球団で二軍だった） */
  fresh?: { date: string; farm?: boolean };
  /** 移籍による開花・不適応。forever でなければ、年度を締めるときに d の分を戻す */
  adapt?: { kind: 'bloom' | 'misfit'; y: number; d: Record<string, number>; forever?: boolean };
  /** 海外リーグへの挑戦を、来年まで待ってもらっている */
  abroadWish?: boolean;
  /** 海外から復活して帰った選手：この年齢になるまで衰えにくい */
  secondWind?: number;
  /** 入団と移籍の歩み（古い順） */
  moves?: { y: number; t: number; how: string }[];
}

/** ある時点の能力：[年×100＋月, 能力1〜4, 総合]。月の3は開幕 */
export type AbilityPoint = [number, number, number, number, number, number];

/** 1年分の一軍の成績。b・p は打撃・投球の数字を決まった順（core/career.ts）に並べたもの */
export interface YearLine {
  y: number;
  /** その年の終わりの所属球団 */
  t: number | null;
  b?: number[];
  p?: number[];
  /** タイトル */
  a?: string[];
}

/** 球場の特性 */
export interface Stadium {
  name: string;
  size: 'small' | 'normal' | 'large'; // 広さ
  fence: 'low' | 'normal' | 'high'; // フェンスの高さ
  terrace: boolean; // ホームランテラス
  dome: boolean; // 屋根（ドーム）
  turf: 'natural' | 'artificial'; // 芝
  seaside: boolean; // 海沿い（風が強い）
  base?: string; // 命名権を売っている間の、元の球場名
}

export interface Logo {
  shape: 'shield' | 'circle' | 'emblem' | 'diamond';
  motif: 'animal' | 'star' | 'wave' | 'bat' | 'none';
  text: string;
  main: string; // 色（#rrggbb）
  sub: string;
}

export interface Team {
  id: number;
  name: string; // 例：「横浜シーガルズ」
  shortName: string; // 略称（全角数文字）
  homePref: string; // 本拠地の都道府県
  stadium: Stadium;
  logo: Logo;
  colorMain: string;
  colorSub: string;
  league: 0 | 1; // 所属リーグ
  isUser: boolean;
}

/** 攻撃の采配方針 */
export type OffenseTactic = 'normal' | 'slugging' | 'speed' | 'small' | 'defense';
/** 継投の方針 */
export type PitchingTactic = 'normal' | 'quickHook' | 'longStart';

export interface Tactics {
  offense: OffenseTactic;
  pitching: PitchingTactic;
  /** 起用の方針（なければ「標準」。config/wear.ts） */
  use?: UseKey;
  /** 作戦の頻度（なければ「ふつう」。config/ops.ts） */
  ops?: Partial<Record<OpKey, OpLevel>>;
}

/** リーグ設定（ゲーム開始時に選ぶ） */
export interface LeagueConfig {
  /** 各リーグの球団数（自球団を含む） */
  teamCounts: [number, number];
  /** 1カードの最低の試合数（両リーグ同じ。なければ、年間の試合数が標準に近い数。schedule/plan.ts） */
  pair?: number;
  /** 1球団あたりの試合数を直接決める（検証とテスト用）。遊ぶときは null で、pair と交流戦から計算する */
  games: number | null;
  interleague: {
    mode: 'period' | 'spread' | 'none';
    /** 相手1球団あたりの試合数（なければ games から読み替える） */
    per?: 0 | 3 | 6;
    /** 1球団あたりの交流戦の目安の試合数（前の版の設定と、検証・テスト用） */
    games: number;
  };
  dh: [boolean, boolean];
  postseason: {
    /** 各リーグの進出球団数 */
    teams: [number, number];
    /** 1位のアドバンテージ（1勝分）の有無 */
    advantage: boolean;
    /** 方式：wild は、地区優勝＋ワイルドカード（枠は球団数から自動で決まり、teams と advantage は使わない）。なければ、上位から順に進出 */
    format?: 'wild';
  };
}

/** 日程の1試合 */
export interface ScheduledGame {
  awayId: number;
  homeId: number;
  interleague: boolean;
}

/** 日程の1日 */
export interface ScheduleDay {
  /** 日付（YYYY-MM-DD） */
  date: string;
  games: ScheduledGame[];
}

export interface Schedule {
  /** 1球団あたりの試合数（両リーグ同じ） */
  games: number;
  /** 1カードの試合数から計算した日程か（試合数を直接決めた日程と、前の版の日程にはない） */
  planned?: true;
  days: ScheduleDay[];
  /** オールスターの2日（短い年にはない） */
  allstar?: [string, string];
  /** 設定から自動で変えた点があれば、その説明 */
  notes: string[];
}
