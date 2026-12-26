// 試合シミュレーションで使うデータの形
import type { LevelShift } from '../../config/balance';
import type { FieldPos, Player, Tactics, Team } from '../types';

export type LineupPos = FieldPos | 'DH' | 'P' | 'PH'; // PH＝投手の打順に入った代打

export interface LineupSlot {
  player: Player;
  pos: LineupPos;
}

/** 1試合に出るチームの編成 */
export interface GameTeam {
  team: Team;
  /** 打順（9人）。DHなしの試合では投手が 'P' で入る */
  lineup: LineupSlot[];
  /** 控え野手（代打用） */
  bench: Player[];
  starter: Player;
  /** 勝ちパターン（7回・8回の順） */
  setup: Player[];
  closer: Player | null;
  /** その他の中継ぎ（よい順） */
  bullpen: Player[];
  tactics: Tactics;
  /** 采配とヘッドコーチの得意な方針の相性（攻撃・継投。プラスなら効果が上がる。1でおよそ年1勝分） */
  fit?: { offense: number; pitching: number };
  /** 自球団か（采配のことは、自球団の勝因・敗因にだけ書く）と、ヘッドコーチの名前 */
  own?: boolean;
  headName?: string;
}

export type WindDir = 'none' | 'out' | 'in' | 'cross'; // 無風／追い風（打者に）／向かい風／横風

export interface Weather {
  dome: boolean;
  temp: number; // 気温（度）
  windDir: WindDir;
  wind: number; // 風速（m/秒）
}

/** 打者の1試合の成績 */
export interface BatLine {
  playerId: number;
  pos: LineupPos;
  order: number; // 打順（1〜9）
  pa: number;
  ab: number;
  h: number;
  d: number;
  t: number;
  hr: number;
  rbi: number;
  r: number;
  bb: number;
  hbp: number;
  k: number;
  sb: number;
  cs: number;
  sh: number;
  sf: number;
  gidp: number;
}

/** 投手の1試合の成績 */
export interface PitchLine {
  playerId: number;
  outs: number;
  bf: number; // 対戦打者
  h: number;
  hr: number;
  bb: number;
  hbp: number;
  k: number;
  r: number;
  er: number;
  pitches: number;
  starter: boolean;
  /** 登板したときの自軍のリード（マイナスはビハインド） */
  enterLead: number;
  /** 降板したときの自軍のリード */
  exitLead: number;
  decision: 'W' | 'L' | 'S' | 'H' | null;
}

/**
 * 試合速報の1つの出来事。half＝回の始まり、pitcher＝投手交代、ph＝代打、SB/CS＝盗塁の成功/失敗、
 * SH/BF＝送りバントの成功/失敗、S/D/T/HR＝安打、E＝失策、GO/FO＝ゴロ/フライのアウト、GDP＝併殺、SF＝犠牲フライ
 */
export type PlayKind = 'half' | 'pitcher' | 'ph' | 'SB' | 'CS' | 'SH' | 'BF' | 'K' | 'BB' | 'HBP' | 'S' | 'D' | 'T' | 'HR' | 'E' | 'GO' | 'FO' | 'GDP' | 'SF';

export interface PlayEvent {
  inning: number;
  /** 攻撃側（0＝表・ビジター、1＝裏・ホーム） */
  half: 0 | 1;
  kind: PlayKind;
  /** 打者・走者・代打（回の始まりと投手交代では、次の打者） */
  player: number;
  pitcher: number;
  /** この出来事の後のアウト・塁の走者・スコア */
  outs: number;
  bases: [number | null, number | null, number | null];
  score: [number, number];
}

export interface GameResult {
  awayId: number;
  homeId: number;
  /** [ビジター, ホーム] */
  score: [number, number];
  hits: [number, number];
  errors: [number, number];
  /** 回ごとの得点。ホームの9回裏をしなかったときは null */
  line: [number[], (number | null)[]];
  tie: boolean;
  batting: [BatLine[], BatLine[]];
  pitching: [PitchLine[], PitchLine[]];
  win: number | null;
  loss: number | null;
  save: number | null;
  weather: Weather;
  dh: boolean;
  /** 勝ったチーム自身の勝因 */
  winReasons: string[];
  /** 負けたチーム自身の敗因 */
  loseReasons: string[];
  /** 試合速報用の記録（記録するよう頼んだときだけ。セーブしない） */
  plays?: PlayEvent[];
}

export interface GameOptions {
  dh: boolean;
  /** 月（3〜10）。気温に使う */
  month: number;
  night: boolean;
  /** リーグの水準の補正（全員の能力から引く） */
  level?: LevelShift;
  /** 試合速報用に、1つずつの出来事を記録する（試合の結果には影響しない） */
  record?: boolean;
}
