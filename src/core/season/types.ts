// ペナントの状態（セーブするデータ）
import type { OpsLog } from '../sim/types';
import type { RoundKey } from '../../config/postseason';
import type { PolicyKey } from '../../config/aiClub';
import type { AbilityKey } from '../../config/camp';
import type { CoachKind } from '../../config/coach';
import type { HeadStyle } from '../../config/tactics';
import type { RegionKey } from '../../config/scouts';
import type { StopKey } from '../../config/owner';
import type { FacilityKey } from '../../config/facilities';
import type { SeatKey } from '../../config/gate';
import type { LineupPos } from '../sim/types';
import type { FanCause } from '../fanLog';
import type { LevelShift } from '../../config/balance';
import type { SiteKey } from '../../config/ballpark';
import type { EventKey, PriceKey, TvKind } from '../../config/revenue';
import type { GameResult } from '../sim/types';
import type { LeagueConfig, Player, Schedule, Stadium, Tactics, Team } from '../types';

export type LevelKey = 'first' | 'farm';

/** 打撃の通算 */
export interface BatTotals {
  g: number; pa: number; ab: number; h: number; d: number; t: number; hr: number; rbi: number; r: number;
  bb: number; hbp: number; k: number; sb: number; cs: number; sh: number; sf: number; gidp: number;
}

/** 投球の通算 */
export interface PitchTotals {
  g: number; gs: number; w: number; l: number; sv: number; hld: number;
  /** 救援での勝利（ホールドポイントの計算に使う） */
  rw: number;
  outs: number; bf: number;
  h: number; hr: number; bb: number; hbp: number; k: number; r: number; er: number; pitches: number;
}

export interface PlayerSeason {
  bat: BatTotals;
  pitch: PitchTotals;
}

export interface Standing {
  w: number;
  l: number;
  t: number;
  rs: number; // 得点
  ra: number; // 失点
}

/** 球団ごとの采配の設定（null は自動） */
export interface TeamSettings {
  lineup: { playerId: number; pos: LineupPos }[] | null;
  rotation: number[] | null;
  closer: number | null;
  setup: number[] | null;
  tactics: Tactics;
  /** 一軍・二軍の入れ替えを自動で行う */
  autoRoster: boolean;
  /** 優先して使う選手（core/priority.ts） */
  priority?: number[];
  /** 順位が決まった後に、若手に経験を積ませるか（なければ、積ませる） */
  youth?: boolean;
}

/** 順位が決まった後の若手起用の記録（球団ごと） */
export interface YouthPlan {
  why: 'champion' | 'out';
  /** 入れ替えた組：[上げた若手, 二軍に落とした選手] */
  pairs: [number, number][];
  /** 試合で優先して使う選手（若手と、タイトルを争う選手） */
  play: number[];
}

/** ホームゲーム1試合の観客と収支（お金は万円） */
export interface GateResult {
  attendance: number;
  seats: Record<SeatKey, number>;
  soldOut: SeatKey[];
  ticket: number;
  goods: number;
  cost: number;
  net: number;
  /** イベント試合なら、その種類 */
  event?: EventKey;
}

/** 自球団の1試合の精算（お金は万円）。ビジターは、応援に来たファンのグッズ収入だけ */
export interface GameMoney {
  date: string;
  opponentId: number;
  home: boolean;
  /** ポストシーズンの試合 */
  post?: boolean;
  /** 観客（ビジターは、応援に来た自球団のファン） */
  fans: number;
  ticket: number;
  goods: number;
  cost: number;
}

/** 1か月の収支（万円。支払いはマイナス） */
export interface MonthMoney {
  game: number;
  salary: number;
  other: number;
}

/** 1シーズンのホームゲームの合計 */
export interface GateTotals {
  games: number;
  attendance: number;
  seats: Record<SeatKey, number>;
  /** 席種ごとの、満員だった試合の数 */
  full?: Partial<Record<SeatKey, number>>;
  ticket: number;
  goods: number;
  cost: number;
}

/** ファンの増減の記録（[コア層, ライト層]。partial は、年の途中から数え始めたもの） */
export interface FanLog {
  from: [number, number];
  by: Partial<Record<FanCause, [number, number]>>;
  partial?: boolean;
}

export interface Fans {
  core: number;
  light: number;
  /** 人気の土台（ライト層がふだん落ち着く人数） */
  base?: number;
}

/** 自球団の試合結果の要約（画面表示用） */
export interface GameLog {
  date: string;
  level: LevelKey;
  opponentId: number;
  home: boolean;
  runsFor: number;
  runsAgainst: number;
  result: 'W' | 'L' | 'T';
  win: string | null;
  loss: string | null;
  save: string | null;
  summary: string[];
  weather: string;
  /** ホームゲームなら観客と収支 */
  gate?: GateResult;
  /** この試合の精算 */
  money?: GameMoney;
  /** この試合でのファンの増減（コア＋ライト） */
  fanDelta?: number;
  /** この試合で達成した記録 */
  feats?: string[];
}

/** ポストシーズンの1試合 */
export interface PostGame {
  date: string;
  awayId: number;
  homeId: number;
  score: [number, number];
  /** 勝った球団（引き分けは null） */
  winnerId: number | null;
  win: string | null;
  loss: string | null;
  save: string | null;
  summary: string[];
}

/** ポストシーズンの1つのシリーズ */
export interface Series {
  /** 'L0'・'L1'（リーグ内）、'C'（優勝決定） */
  key: 'L0' | 'L1' | 'C';
  name: string;
  /** [上位, 下位] */
  teams: [number, number];
  /** 勝ち数（アドバンテージを含む） */
  wins: [number, number];
  advantage: number;
  winsNeeded: number;
  maxGames: number;
  games: PostGame[];
  winnerId: number | null;
  /** 地区制の年の、段階と、その段階の中で何番目の組か */
  round?: RoundKey;
  slot?: number;
}

export interface PostseasonState {
  /** リーグごとの進出球団（順位順）。L0・L1 */
  seeds: [number[], number[]];
  /** 地区制の年の、進出の理由（seeds と同じ並び） */
  seedBy?: [string[], string[]];
  /** リーグごとに、次に勝ち上がりの相手になる順位の位置 */
  ladder: [number, number];
  /** リーグの勝者（決まったら） */
  leagueWinners: [number | null, number | null];
  series: Series[];
  /** 最後に試合をした日（次の試合の日付の計算に使う） */
  date: string;
  championId: number | null;
  finished: boolean;
}

export interface SeasonState {
  year: number;
  schedule: Schedule;
  /** 地区制の年の、球団ごとの地区の番号（なければ地区なし。年の途中では変わらない） */
  divisions?: Record<number, number>;
  /** 次に行う日（schedule.days の番号） */
  dayIndex: number;
  stats: Record<LevelKey, Record<number, PlayerSeason>>;
  standings: Record<LevelKey, Record<number, Standing>>;
  /** 一軍に登録している選手（球団ID → 選手ID） */
  firstTeam: Record<number, number[]>;
  settings: Record<number, TeamSettings>;
  /** ローテーションの次の番号（"球団ID:first" など） */
  rotationIdx: Record<string, number>;
  /** 投手が最後に投げた日（日付） */
  lastPitched: Record<number, string>;
  /** 直近の登板の球数（[前日, 2日前]）。その日の試合の前に使う */
  recentPitches: Record<number, [number, number]>;
  /** その日に投げた球数（翌日に recentPitches へ移す） */
  todayPitches: Record<number, number>;
  /** 二軍に落とした選手が一軍に戻れる日 */
  recallAfter: Record<number, string>;
  /** 助っ人が一軍を外れ、枠の見直しを待っている球団 */
  foreignGap?: Record<number, boolean>;
  /** 最後に入れ替えを見直した日 */
  lastRosterReview: Record<number, string>;
  /** 自球団の直近の試合 */
  recentGames: GameLog[];
  /** 自球団の一軍の、今年の作戦の回数 */
  ops?: OpsLog;
  /** お知らせ（新しい順）。kind は能力の変化（ability＝人数のまとめ、up＝伸びた、down＝衰えた）。なければそのほか */
  news: { date: string; text: string; kind?: 'ability' | 'up' | 'down' }[];
  /** 開幕前の順位予想（解説者ごと。リーグごとの球団IDの順） */
  predictions?: { name: string; order: [number[], number[]] }[];
  /** 月間MVPと、月の初めの成績の控え */
  monthly?: MonthlyAward[];
  monthBase?: Record<number, { b: number[]; p: number[] }>;
  finished: boolean;
  /** 自球団の前の試合で、休養日にした選手 */
  restDay?: number[];
  /** 1位が決まった球団（リーグや地区ごと）と、若手起用の記録 */
  race?: { champions: Record<string, number>; youth: Record<number, YouthPlan> };
  /** ポストシーズン（レギュラーシーズン後に始める） */
  postseason: PostseasonState | null;
  /** ホームゲームの観客と収支の合計（球団ごと） */
  gate?: Record<number, GateTotals>;
  /** 連勝（プラス）・連敗（マイナス）。球団ごと */
  streak?: Record<number, number>;
  /** シーズン中に届いた交渉の結果（まだ見せていないもの） */
  events?: MarketEvent[];
  /** 自球団のファンの増減の記録 */
  fanLog?: FanLog;
  /** 今年のリーグの水準（開幕のときに決める。ない年は補正なし） */
  level?: LevelShift;
  /** オールスター */
  allstar?: AllstarState;
  /** 自球団の、相手ごとの勝敗（勝・敗・分） */
  h2h?: Record<number, [number, number, number]>;
  /** 球場ごとの、今年の一軍の試合数・本塁打・得点（両チームの合計） */
  parkStats?: Record<number, { g: number; hr: number; r: number }>;
  /** 自球団の1試合ごとの精算（古い順） */
  gameMoney?: GameMoney[];
  /** 月ごとの収支（2＝開幕前、12＝年度を締めた後） */
  months?: Record<number, MonthMoney>;
  /** 年俸を払い終えた月の数（4月分から） */
  paidMonths?: number;
  /** 途中で入った選手の年俸を、何か月目の分から払うか */
  payFrom?: Record<number, number>;
  /** シーズン途中で入団した選手が、入団したときにその球団が消化していた試合数 */
  joinedAt?: Record<number, number>;
  /** 月払いになる前のセーブだけ：途中で自球団を出た選手に、期末に払う年俸（万円） */
  leftPay?: number;
  /** 球場運営費を年額で払い始めたときの消化試合数（古いセーブの途中の年だけ。それまでは試合ごとの費用に含まれていた） */
  stadiumFrom?: number;
}

/** ドラフトの候補ごとのスカウト情報 */
export interface ScoutInfo {
  visits: number;
  /** アカデミー出身なら、その球団 */
  academy?: number;
  /** 視察で見えた回数（能力ごと）と、最後の視察で見えた能力。記録がなければ、1回で全部見えていたころのセーブ */
  seen?: Record<string, number>;
  last?: string[];
  /** 能力ごとの「本当の値が幅のどこにあるか」（0〜1。幅を作るときに使う） */
  offsets: Record<string, number>;
}

export interface DraftPick {
  round: number; // 1〜。育成は ikusei=true
  ikusei: boolean;
  teamId: number;
  playerId: number;
  bonus: number; // 契約金（万円）
  salary: number;
  /** 入団を拒否された（契約金は戻り、枠は空いたまま） */
  refused?: boolean;
}

/** ドラフトの1位のくじ（自球団が競合したとき、ユーザーが引く） */
export interface DraftLottery {
  playerId: number;
  /** くじを選ぶ順の球団（弱い球団から） */
  teams: number[];
  /** 当たる球団（順番が早いほど少し当たりやすい。古いセーブにはない） */
  winnerId?: number;
  /** 当たりのくじの番号（0始まり）。winnerId があれば、全球団が選び終えたときに決まる */
  winning: number;
  /** 球団ごとに選んだくじの番号 */
  choices: Record<number, number>;
}

/** 画面で演出するための出来事（入札の発表、抽選の結果） */
export type DraftEvent =
  | { kind: 'bids'; bids: { teamId: number; playerId: number }[] }
  /** 2位以降と育成の指名（playerId が null なら、指名を終えた） */
  | { kind: 'pick'; round: number; ikusei: boolean; teamId: number; playerId: number | null }
  | { kind: 'lottery'; playerId: number; teams: number[]; winnerId: number; winning: number; choices: Record<number, number>; user: boolean };

export interface DraftState {
  year: number;
  /** 球団設立の年の、最初のドラフト */
  firstYear?: boolean;
  /** 自球団が引くくじ（引くまで1位指名は止まる） */
  lottery?: DraftLottery | null;
  /** まだ画面で見せていない出来事 */
  events?: DraftEvent[];
  phase: 'scouting' | 'round1' | 'regular' | 'ikusei' | 'done';
  candidates: Player[];
  scout: Record<number, ScoutInfo>;
  /** 月ごとの視察の記録（"2027-05" → 視察した候補のID） */
  visitLog: Record<string, number[]>;
  picks: DraftPick[];
  /** 1位指名で、まだ交渉権が決まっていない球団 */
  round1Pending: number[];
  /** 抽選などの経過（画面表示用） */
  log: string[];
  /** 2位以降・育成の順番と、今の位置 */
  order: number[];
  turn: number;
  round: number;
  /** 指名を終えた球団（支配下・育成それぞれ） */
  passed: number[];
  /** AI球団の指名数の目標 [支配下, 育成] */
  aiTargets: Record<number, [number, number]>;
}

/** 表彰 */
export interface Award {
  league: 0 | 1;
  title: string;
  playerId: number;
  playerName: string;
  teamId: number;
  value: string;
}

/** 年ごとの記録 */
export interface YearRecord {
  year: number;
  /** リーグごとの順位（球団IDの順） */
  standings: [number[], number[]];
  championId: number | null;
  leagueWinners: [number | null, number | null];
  awards: Award[];
  /** 自球団の成績 */
  user: { w: number; l: number; t: number; rank: number; playoff?: 'division' | 'wild' } | null;
  /** 地区制の年の、地区優勝の球団 */
  divisionWinners?: number[];
  /** 自球団の、開幕前の予想順位 */
  predicted?: number;
  /** 球団ごとの勝敗 [勝, 敗, 分]（古いセーブの年にはない） */
  wl?: Record<number, [number, number, number]>;
}

/** 契約更改の1人分 */
export interface ContractTalk {
  playerId: number;
  /** 今の年俸と希望額（万円） */
  current: number;
  wish: number;
  /** 断られた回数 */
  refused: number;
  /** released は、交渉せずに自由契約にした選手 */
  /** option は、契約の延長を提案できる選手（しなくてもよい）。auto の left は、FA権を持ちFA交渉へ進む選手 */
  status: 'pending' | 'agreed' | 'left' | 'released' | 'retired' | 'option';
  auto?: boolean;
  /** 延長の提案を断られた（今の契約のまま） */
  kept?: boolean;
  /** この冬に、もう引退を勧めた */
  advised?: boolean;
  /** 合意した年俸 */
  salary: number | null;
}

/** FA権を持つ選手の、元の球団・旧年俸・補償のランク */
export interface FaInfo {
  from: number;
  salary: number;
  rank: 'A' | 'B' | 'C';
  /** 2度目以降のFA */
  again: boolean;
}

/** 契約の条件（お金は万円） */
export interface Terms {
  salary: number;
  years: number;
  bonus: number;
  /** 一軍確約 */
  firstTeam: boolean;
  /** 育成契約（自由契約の選手だけ） */
  ikusei?: boolean;
  /** 出来高払い */
  incentive?: Pick<Incentive, 'kind' | 'amount'>;
}

/** 助っ人・FAとの交渉 */
export interface Talk {
  playerId: number;
  name: string;
  kind: 'foreign' | 'fa' | 'free';
  terms: Terms;
  sent: string;
  /** 回答が届く日 */
  due: string;
  /** 条件を出した回数 */
  tries: number;
  /** 回答待ち・条件しだい・合意・終わり */
  status: 'waiting' | 'counter' | 'signed' | 'over';
  message: string;
  /** 回答を待つ間、使える資金から引いておく額 */
  hold: number;
  /** 回答が来た日、条件ごとの反応、決まった球団（決まっていなければなし） */
  closed?: string;
  marks?: ReplyMark[];
  to?: number;
}
/** 出した条件への反応（◎とても良い・○良い・△物足りない・×足りない） */
export interface ReplyMark { label: string; mark: '◎' | '○' | '△' | '×'; }

/** FA市場 */
export interface FaState {
  /** 条件を出す → 補償 → 終わり */
  phase: 'bid' | 'comp' | 'done';
  list: { playerId: number; wish: number; status: 'open' | 'signed'; to: number | null; salary: number | null }[];
  /** 残っている補償 */
  due: { playerId: number; from: number; to: number }[];
  /** 自球団のプロテクト */
  protect?: number[];
  log: string[];
}

/** 現役ドラフト */
export interface ActiveDraftState {
  /** 出す選手を決める → 投票 → 指名 → 終わり */
  phase: 'list' | 'vote' | 'pick' | 'done';
  /** 球団ごとの、出す選手 */
  lists: Record<number, number[]>;
  /** 球団ごとの、投票した選手 */
  votes: Record<number, number>;
  picks: { teamId: number; playerId: number; from: number }[];
  /** 今の番の球団 */
  turn: number | null;
}

/** オフシーズンの進み具合 */
/** オフの間にしかできないことの項目 */
export type OffTodoKey = 'coach' | 'park' | 'contract' | 'fans' | 'ticket' | 'return';

export interface OffseasonState {
  year: number;
  /** 球団設立の年（ドラフト → 戦力の整理 → キャンプ → 開幕。契約更改はない） */
  firstYear?: boolean;
  phase: 'draft' | 'contracts' | 'fa' | 'active' | 'roster' | 'camp';
  /** 今の日付（ドラフトの間と、古いセーブにはない） */
  date?: string;
  awards: Award[];
  /** 引退した選手（名前と年齢・成績の要約） */
  retired: { name: string; teamId: number; age: number; note: string }[];
  contracts: Record<number, ContractTalk>;
  /** 自由契約にした選手 */
  released: { name: string; teamId: number }[];
  /** 自球団の選手の、年度末の総合の変化 */
  growth?: { playerId: number; name: string; before: number; after: number }[];
  /** AI球団が自由契約にした選手（合同トライアウトの候補になる） */
  cutIds?: number[];
  /** 他球団が、年俸を減らすために譲りたい選手（金銭トレードの打診になる） */
  forSale?: number[];
  /** この冬に、育成から支配下に上げた選手（この冬は育成に戻せない） */
  promoted?: number[];
  /** 戦力の整理で、育成契約の提示を断った回数（選手ID → 回数） */
  ikuseiNo?: Record<number, number>;
  /** 自球団が自由契約にした選手（市場に出るが、自球団は獲り直せない） */
  ownCut?: number[];
  /** まだ画面で発表していない、交渉の結果 */
  events?: MarketEvent[];
  /** FA権を持つ選手（年度を締めたときの年俸と補償のランク） */
  faInfo?: Record<number, FaInfo>;
  fa?: FaState;
  active?: ActiveDraftState;
  /** 選手の扱いで離れたコア層のファン */
  fanLoss?: { text: string; lost: number }[];
  /** 秋の教育リーグ：選んだ選手と、終わった後の結果（results は自球団だけ。tired は疲れが残り、キャンプに出遅れる選手） */
  autumnPicks?: number[];
  autumn?: { results: AutumnResult[]; tired: { id: number; days?: number }[]; shown?: boolean };
  /** 海外リーグへの挑戦を希望している、自球団の選手 */
  abroad?: AbroadAsk[];
  /** 海外から帰ってくる選手（自由契約交渉の市場に出る） */
  returnees?: Abroad[];
  /** オフの準備で、完了を押した項目 */
  done?: OffTodoKey[];
}

/** 海外リーグにいる選手（from は最後にいた球団、left は行った年、salary は行く前の年俸、form は今年の活躍ぶり） */
export interface Abroad { player: Player; from: number; left: number; salary: number; form: string; }
/** 海外リーグへの挑戦の希望（free は、自分で決められる海外FA） */
export interface AbroadAsk { playerId: number; name: string; free: boolean; fee: number; status: 'open' | 'gone' | 'wait' | 'stay'; }

/** 秋の教育リーグの1人分の結果（up は伸びた能力） */
export interface AutumnResult {
  playerId: number;
  teamId?: number;
  name: string;
  kind: 'normal' | 'big' | 'tired';
  up: Record<string, number>;
  before: number;
  after: number;
  /** 前の版の記録だけにある（開幕に出遅れる日数） */
  days?: number;
}

/** 自球団のお金 */
export interface Finance {
  balance: number;
  ledger: { year: number; label: string; amount: number }[];
}

/** コーチ */
export interface Coach {
  id: number;
  name: string;
  kind: CoachKind;
  /** 育成力（ヘッドコーチは指導力。1〜100。画面ではランク） */
  skill: number;
  /** 得意な指導分野（ヘッドコーチはなし） */
  focus?: AbilityKey;
  /** ヘッドコーチの得意な方針 */
  style?: HeadStyle;
  age: number;
  salary: number;
  /** 元選手なら、選手のときのID・最後の球団・通算の実績 */
  ex?: { playerId: number; team: number; line: string };
}

/** 自球団の運営（施設など） */
export interface ClubState {
  /** 施設のレベル（1〜5） */
  facilities: Record<FacilityKey, number>;
  /** 今年のレベルの合計と日数（年度末の成長に、その年の平均レベルを使う） */
  facilityAcc: { days: number; sum: Record<FacilityKey, number>; facilityCost?: number; scoutCost?: number };
  /** コーチ（空いている枠はなし）と、その年の候補 */
  coaches?: Partial<Record<CoachKind, Coach>>;
  coachPool?: Coach[];
  nextCoachId?: number;
  /** 地域ごとのスカウトの人数と、最後に配置を変えた月 */
  scouts?: Record<RegionKey, number>;
  scoutMoved?: string;
  /** 強化指定選手と、今年指定していた月数 */
  focus?: number[];
  focusMonths?: Record<number, number>;
  /** 先月の伸び（能力1つにつき1件） */
  lastMonth?: { month: number; gains: { playerId: number; key: AbilityKey }[] };
}

/** 他球団の経営（画面には出さない）。施設やコーチは自球団と同じ形 */
export interface AiClub extends ClubState {
  policy: PolicyKey;
  owner?: OwnerState;
  /** 資金（万円） */
  balance: number;
  /** 今年の出入り（万円。支払いはマイナス） */
  flow: Record<'game' | 'sponsor' | 'salary' | 'costs' | 'draft' | 'market' | 'facility' | 'camp', number>;
}

/** オーナーの目標（target は順位・残高・ファンの人数・若手の人数） */
export interface OwnerGoal {
  kind: 'rank' | 'profit' | 'fans' | 'youth';
  target: number;
  /** 開幕のときの値 */
  from?: number;
}
export interface OwnerState {
  year: number;
  /** 信頼 0〜100 */
  trust: number;
  /** 今年の目標（判定が終わると空） */
  goals: OwnerGoal[];
  /** 最後に受けた緊急支援（year は、どの年のための支援か。inSeason は開幕の後に受けたもの） */
  support?: { year: number; amount: number; inSeason: boolean };
  /** 締めた年に残った利益（緊急支援と初年度の資金を除く）と、オーナーへの還元（オフの間だけ） */
  profit?: { year: number; amount: number };
  returned?: { year: number; amount: number; trust: [number, number] };
  /** 前の年の結果 */
  last?: { year: number; results: (OwnerGoal & { now: number; ok: boolean })[]; bonus: number; trust: [number, number] };
}

/** 月間MVP（kind は野手 B・投手 P） */
export interface MonthlyAward {
  month: number;
  league: 0 | 1;
  kind: 'B' | 'P';
  playerId: number;
  name: string;
  teamId: number;
  line: string;
}

export type Incentive = NonNullable<Player['incentive']>;

/** 選手からの相談 */
export type RequestKind = 'play' | 'start' | 'contract' | 'trade';
export interface PlayerRequest {
  id: number;
  playerId: number;
  name: string;
  kind: RequestKind;
  date: string;
  words: string;
  /** 返事待ち・約束した・果たした（終わった）・守れなかった・断った */
  status: 'open' | 'promised' | 'done' | 'broken' | 'refused';
  /** 約束の期限と、約束したときの成績の控え */
  due?: string;
  mark?: { days: number; pa: number; outs: number; starts: number };
}

/** GMの立場 */
export interface TenureState {
  /** 今年のオーナーからの警告 */
  warnings: string[];
  /** 解任されたら、その理由 */
  fired: string | null;
}

/** トレードの状態 */
export interface TradeState {
  /** 相手からの打診（月が変わると取り下げられる） */
  offers: { teamId: number; give: number[]; get: number[]; cash: number; sale?: boolean }[];
  /** 断られた回数（"2027-05:球団ID" または "off:球団ID"） */
  refused: Record<string, number>;
  /** 今年トレードで移籍した選手（年度を締めるときに空にする） */
  moved: number[];
}

/** 画面いっぱいに見せる出来事（見せたら消す） */
/** 球場の工事（done は使えるようになる年） */
export interface ParkWork {
  key: 'seat' | 'vision' | 'terrace' | 'fence' | 'turf' | 'roof';
  to?: string;
  name: string;
  done: number;
}
/** 球場の改修と新球場の記録（何もしていない球団にはない） */
export interface ParkState {
  /** 席種ごとの、増設した回数 */
  seats: Partial<Record<SeatKey, number>>;
  vision: number;
  works: ParkWork[];
  /** 大きな工事が終わって話題になる年 */
  freshYear?: number;
  roofUpkeep?: number;
  /** 新球場：座席の倍率、場所による来場の増え方、開場した年 */
  scale?: number;
  light?: number;
  opened?: number;
  /** 建てている新球場 */
  build?: { open: number; scale: number; light: number; site: SiteKey; stadium: Stadium };
  /** 分割払いの残り */
  loan?: { yearly: number; left: number };
}

/** ファンづくりの予定（月ごとのイベント、広告と地域活動の段階） */
export interface Promo {
  events: Partial<Record<number, EventKey>>;
  ad: number;
  local: number;
  /** 少年野球アカデミーの段階と、年ごとの記録（年 → その年の段階） */
  academy?: number;
  academyLog?: Record<number, number>;
}
/** 自球団の契約と値段（until はその年まで） */
export interface RevenueState {
  tv?: { kind: TvKind; until: number };
  sponsor?: { name: string; base: number; bonus: number; until: number };
  naming?: { name: string; short: string; yearly: number; until: number };
  seat: PriceKey;
  club: PriceKey;
  /** 球団ができて最初のシーズン（オーナーの設立支援金を受け取る年を数える） */
  founded?: number;
}

/** 2球団の因縁（heat は0〜100、causes は新しい順） */
export interface Rival {
  heat: number;
  causes: { date: string; text: string }[];
}
/** オールスターの出場選手（リーグごと）と結果 */
export interface AllstarLeague {
  voted: { id: number; votes: number }[];
  picked: number[];
  /** 球団推薦（球団ID → 選手ID） */
  club: Record<number, number>;
}
export interface AllstarState {
  leagues: [AllstarLeague, AllstarLeague];
  /** 画面のカードを閉じたか（出場選手の発表、試合の結果） */
  closed?: 'before' | 'after';
  games?: { date: string; park: string; teams: [string, string]; score: [number, number]; line: GameResult['line']; hits: [number, number]; errors: [number, number]; mvp: { id: number; name: string; teamId: number; line: string };
    /** 自球団の選手の成績（出なかった選手は out）。記録を取り始める前の試合にはない */
    own?: AllstarLine[] }[];
}
/** オールスターでの、1人1試合の成績 */
export interface AllstarLine {
  id: number;
  /** その日はけがをしていた */
  hurt?: true;
  /** 打数・安打・本塁打・打点・四死球・盗塁 */
  bat?: [number, number, number, number, number, number];
  /** アウトの数・被安打・奪三振・失点と、勝ち負け・セーブ */
  pitch?: [number, number, number, number, 'W' | 'L' | 'S' | null];
}

export interface Moment {
  kind: 'awake' | 'bloom' | 'misfit' | 'mvp' | 'farewell' | 'park' | 'abroad' | 'mentor';
  playerId: number;
  date: string;
  title: string;
  lines: string[];
  /** コーチの言葉 */
  say?: string;
}

/** FA・自由契約・助っ人の交渉の結果（ドラフトのように、画面で順に発表する） */
export interface MarketEvent {
  kind: 'fa' | 'free' | 'foreign';
  playerId: number;
  name: string;
  date: string;
  /** 条件を出した球団 */
  bidders: number[];
  /** 決まった球団。まだ決まっていなければ null */
  to: number | null;
  /** 自球団が条件を出していたか */
  mine: boolean;
  message?: string;
  /** 自球団の交渉なら、出した条件・反応・回答の種類・出した回数 */
  terms?: Terms;
  marks?: ReplyMark[];
  status?: Talk['status'];
  tries?: number;
}

/** 記録の1件（v は値。y は年度） */
export interface RecordEntry {
  id: number;
  name: string;
  t: number | null;
  v: number;
  y?: number;
}

/** 歴代の記録（年度を締めるたびに更新する） */
export interface RecordBook {
  /** 記録を取り始めた年 */
  from: number;
  /** この番号より前の選手は、過去の成績の推定が済んでいる */
  seen: number;
  /** シーズン記録・通算記録（全球団）と、自球団だけのもの。キーは 'hr' など */
  season: Record<string, RecordEntry[]>;
  career: Record<string, RecordEntry[]>;
  clubSeason: Record<string, RecordEntry[]>;
  clubCareer: Record<string, RecordEntry[]>;
  /** 自球団の1試合の記録 */
  game: Record<string, { v: number; name: string; date: string; opp: number }>;
  /** 自球団の選手の達成（新しい順） */
  feats: { date: string; text: string }[];
  /** 名選手の殿堂（引退したときの選手の控え） */
  hall: { year: number; player: Player; no?: number; retiredNo?: boolean }[];
  /** 殿堂に入れるか、まだ決めていない引退選手 */
  pending: { year: number; player: Player; no?: number }[];
}

export interface World {
  seed: number;
  rngState: number;
  config: LeagueConfig;
  teams: Team[];
  players: Player[];
  /** 使用済みの選手名（同名防止） */
  usedNames: string[];
  nextPlayerId: number;
  userTeamId: number;
  /** 開発用の「すぐ始める」で作った世界（自球団を選び直せる） */
  quickStart?: boolean;
  season: SeasonState;
  /** ドラフト（ポストシーズンの後） */
  draft?: DraftState | null;
  /** オフシーズン（年度を締めてから、翌年の開幕まで） */
  offseason?: OffseasonState | null;
  /** 年ごとの記録 */
  history?: YearRecord[];
  /** まだ見せていない出来事 */
  moments?: Moment[];
  /** 歴代の記録と殿堂 */
  records?: RecordBook;
  /** 自球団のお金 */
  finance?: Finance;
  /** 自由契約の選手の市場（合同トライアウト）。info は今年の年俸・関心のある球団・自球団が出した選手か、taken は他球団が獲った人数
   * （候補の選手ID。獲った選手は signed に残す） */
  tryout?: {
    pool: number[];
    signed: number[];
    info?: Record<number, { last: number; fans: number[]; own?: boolean; abroad?: { from: number; left: number } }>;
    taken?: Record<number, number>;
    log?: string[];
  };
  /** 自球団の運営（施設など） */
  club?: ClubState;
  /** 施設のレベルの段数（記録がなければ、5段階だったころのセーブ） */
  facilityScale?: number;
  /** 他球団の経営（球団ID → 記録。画面には出さない） */
  clubs?: Record<number, AiClub>;
  /** GMの立場（オーナーからの警告と解任） */
  tenure?: TenureState;
  /** 采配を合わせるかの案内に、返事をしたヘッドコーチのID */
  headSeen?: number;
  /** ヘッドコーチを用意したか */
  headReady?: boolean;
  /** 海外リーグにいる選手 */
  overseas?: Abroad[];
  /** 選手からの相談と約束 */
  requests?: PlayerRequest[];
  /** コーチになる元選手（from は候補に出る年） */
  alumni?: { from: number; coach: Coach }[];
  /** オーナーの目標と信頼 */
  owner?: OwnerState;
  /** 順位を予想する解説者の名前 */
  pundits?: string[];
  /** 飛ばす途中で止まる出来事の設定（初めの設定から変えたものだけ）と、シーズン終了まででも止まるか */
  stops?: Partial<Record<StopKey, boolean>> & { untilEnd?: boolean };
  /** 助っ人・FAとの交渉（選手ID → 交渉） */
  talks?: Record<number, Talk>;
  /** 球団ごとの、早くに手放した新人（y はその年。指名拒否の起きやすさに効く） */
  earlyCuts?: Record<number, { y: number; id: number; demoted?: boolean }[]>;
  /** 球団ごとの、その球団で引退した選手（y はその年。いるほど指名拒否が起きにくい） */
  retirees?: Record<number, { y: number; id: number }[]>;
  /** FA権を持つ全員がFA交渉に出る決まりが始まる年（この年の冬から） */
  faFrom?: number;
  /** 一軍確約を破った日 */
  broken?: string[];
  /** トレード */
  trade?: TradeState;
  /** 助っ人外国人の候補（毎年、年度を締めたときに作る。シーズン中の期限まで残る） */
  foreign?: { candidates: Player[]; scout: Record<number, ScoutInfo> };
  /** 球団ごとのファン */
  fans?: Record<number, Fans>;
  /** 球場の改修と新球場（球団ごと） */
  parks?: Record<number, ParkState>;
  /** 球団どうしの因縁（"小さいID-大きいID"） */
  rivals?: Record<string, Rival>;
  /** 自球団の収入の契約 */
  revenue?: RevenueState;
  /** ファンづくりの予定（球団ごと） */
  promos?: Record<number, Promo>;
  /** 今年の予定の案内に、返事をした年 */
  promoSeen?: number;
  /** 球団ごとの、人気選手の人気の合計 */
  fameSum?: Record<number, number>;
  /** 自球団のチケットの値段（円） */
  ticketPrices?: Record<SeatKey, number>;
}
