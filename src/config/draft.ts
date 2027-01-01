// ドラフトの設定（提案・仮置き）
import type { Career } from '../core/types';

/** 候補の人数（球団数 × この数） */
export const CANDIDATES_PER_TEAM = 12;

/** 経歴ごとの割合と年齢 */
export const CAREER_MIX: readonly { career: Career; weight: number; age: [number, number] }[] = [
  { career: 'highSchool', weight: 45, age: [18, 18] },
  { career: 'college', weight: 35, age: [22, 22] },
  { career: 'industrial', weight: 20, age: [23, 26] },
];

/** 有望な候補の人数（1球団あたり）と素材の良さ（能力上限の補正）。毎年必ずこの人数を用意し、1人に人気が偏らないようにする */
export const PROSPECT_QUOTA: readonly { capShift: number; perTeam: number }[] = [
  { capShift: 7, perTeam: 1 }, // 目玉
  { capShift: 4, perTeam: 1.25 }, // 上位候補
];
/**
 * 新人の今の力（即戦力）の抑え方：総合が soft を超えた分は、rate 倍に縮める（将来性はそのまま）。
 * rare の確率で縮めない選手が出る（即戦力Aの新人は、12球団で30年に1人ほど）
 * seen は、報告に出す即戦力の幅の上端（ここより上の力が本当にある選手は、世間でも評判なので、その値まで見える）
 */
export const ROOKIE_NOW = { soft: 56, rate: 0.4, rare: 0.03, seen: 69 } as const;
/** 残りの候補の素材の良さと、その出やすさ */
export const PROSPECT_TIERS: readonly { capShift: number; weight: number }[] = [
  { capShift: -5, weight: 25 },
  { capShift: -12, weight: 40 },
  { capShift: -14, weight: 35 }, // 育成候補
];
/**
 * 他球団の1位入札：競合しそうな選手を避ける度合い。
 * spread は人気の偏りの見積もり（評価がこのポイント高いごとに、人気が約2.7倍）、boldness は球団ごとの強気さの幅（小さいほど競合を気にしない）
 */
export const BID_SPREAD = 3.5;
export const BID_CAUTION: [number, number] = [0.3, 1.5];
/** 1位の競合のくじ：いちばん早く選ぶ球団の当たりやすさの上乗せ（いちばん遅い球団を1とする。間の球団は均等に下がる） */
export const LOTTERY_EDGE = 0.25;
/** ポジションの割合（投手が多め） */
export const DRAFT_POSITION_WEIGHTS: readonly [string, number][] = [
  ['P:SP', 30], ['P:RP', 18], ['C', 8], ['1B', 4], ['2B', 6], ['3B', 5], ['SS', 8], ['OF', 21],
];

/** スカウト：1か月の視察回数（同じ月に同じ選手は1回まで）と、能力の幅（ポイント）。視察するほど、見えた能力の幅が狭くなる */
export const SCOUT_VISITS_PER_MONTH = 3;
export const SCOUT_BASE_WIDTH = 28;
export const SCOUT_MIN_WIDTH = 8;
/** 視察のない相手（助っ人・トレードの相手）の、いちばん狭い幅 */
export const REPORT_MIN_WIDTH = 4;
/** 視察1回でわかってくる能力の数（4つのうち。毎回この範囲で決まる） */
export const SCOUT_SEEN: [number, number] = [1, 3];
/** 視察で見えた能力の幅が、1回で何割になるか（その能力の将来性も同じだけ狭まる） */
export const SCOUT_NARROW_RATE = 0.75;

/** 指名の上限（支配下）と、育成の上限 */
export const MAX_REGULAR_PICKS = 10;
export const MAX_IKUSEI_PICKS = 6;
/** AI球団の指名数（支配下は最小〜最大、育成は最大） */
export const AI_REGULAR_PICKS: [number, number] = [5, 8];
export const AI_IKUSEI_PICKS_MAX = 4;
/** AIの見る目のぶれ（評価に足す乱数の大きさ） */
export const AI_EVAL_NOISE = 4;
/** 他球団の指名：人数の足りないポジションの上乗せと、弱いポジションの上乗せ（リーグ平均との差による。最大で約±25%の分） */
export const AI_NEED_COUNT = 3;
export const AI_NEED_STRENGTH = 16;
/** お金がなくても指名する人数（支配下） */
export const AI_MIN_PICKS = 3;

/** 契約金と年俸（万円）。指名の巡ごと、最後の値はそれ以降すべて */
export const SIGNING_BONUS = [10000, 7000, 5000, 4000, 3000, 2500];
export const ROOKIE_SALARY = [1600, 1300, 1100, 1000, 900, 800];
export const IKUSEI_BONUS = 300;
export const IKUSEI_SALARY = 300;

/** 指名拒否：ドラフトで獲った選手を、入団からこの年数のうちに自由契約や育成落ちにすると数える。何年前まで覚えているか */
export const EARLY_CUT_YEARS = 3;
export const EARLY_CUT_MEMORY = 3;
/** 指名した選手が入団を拒否する確率：ふだん、早くに手放した1人ごと、上限 */
export const REFUSE_BASE = 0.01;
export const REFUSE_PER_CUT = 0.04;
export const REFUSE_MAX = 0.4;
/** 育成落ちは、自由契約の何人分と数えるか */
export const REFUSE_DEMOTE_SHARE = 0.25;
/** その球団で引退した選手1人ごとに、拒否の確率が下がる割合と、下がっても残る割合（上の年数の分だけ覚えている） */
export const REFUSE_PER_RETIRE = 0.02;
export const REFUSE_RETIRE_MIN = 0.8;
/** 評判の言葉が変わる人数 */
export const REPUTATION = { normal: 1, bad: 4 } as const;
