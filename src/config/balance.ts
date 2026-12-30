// 試合シミュレーションの調整用の数値（提案）。
import type { OrderFit } from '../core/types';

// 打高・打低の強さはここで変える。変えたら必ず `npm run balance` を回す。

/** 能力の基準値：この値の打者と投手が対戦すると、下の基準確率どおりになる */
export const PIVOT = 67;

/** 1打席の結果の基準確率（リーグ平均の打者と投手） */
export const BASE_RATES = {
  K: 0.185, // 三振
  BB: 0.08, // 四球
  HBP: 0.008, // 死球
  S: 0.16, // 単打
  D: 0.031, // 二塁打
  T: 0.004, // 三塁打
  HR: 0.023, // 本塁打
  // 残りが凡打
};

/** 打高・打低の全体係数（1より大きいと増える） */
export const GLOBAL = {
  hit: 1.188, // 単打・二塁打・三塁打
  hr: 0.915, // 本塁打
  k: 1.04, // 三振
  bb: 0.755, // 四球
  /** 能力差の効き方の強さ（下の ELASTICITY 全体に掛ける）。大きいと強い選手・弱い選手の差が開く */
  spread: 0.7,
};

/**
 * 能力が基準値より10上がるごとに、確率を何倍にするか（e の何乗か）。
 * 例：HR の power 0.32 → 長打が10高いと本塁打は約1.38倍。
 */
export const ELASTICITY = {
  K: { contact: -0.18, power: 0.06, velocity: 0.16, breaking: 0.1 },
  BB: { contact: 0.05, power: 0.08, control: -0.25 },
  HBP: { control: -0.15 },
  S: { contact: 0.12, speed: 0.04, velocity: -0.04, breaking: -0.07, defense: -0.05 },
  D: { contact: 0.065, power: 0.06, speed: 0.03, breaking: -0.07, defense: -0.04 },
  T: { power: 0.05, speed: 0.3, defense: -0.04 },
  HR: { contact: 0.03, power: 0.8, velocity: -0.06, breaking: -0.06, control: -0.05 },
};

/**
 * 能力の頭打ち：この値を超えた分は効き方を弱める（極端な成績を防ぐ）。
 * 有効な能力 ＝ 始まり ＋ (能力 − 始まり) × 倍率（能力ごと）
 */
export const SOFT_CAP: Record<string, { start: number; factor: number }> = {
  contact: { start: 68, factor: 0.1 },
  power: { start: 82, factor: 0.5 },
  speed: { start: 80, factor: 0.6 },
  velocity: { start: 73, factor: 0.42 },
  control: { start: 73, factor: 0.42 },
  breaking: { start: 73, factor: 0.42 },
};

/** 調子（1〜5）が1段階ずれるごとに、能力を何ポイント上下させるか */
export const CONDITION_POINTS = 2;
/** 打順適性が合わないときに巧打・長打から引くポイント */
export const ORDER_MISFIT_POINTS = 3;
/** 打順適性ごとの「合う打順」（0＝1番） */
export const ORDER_FIT_SLOTS: Record<OrderFit, readonly number[]> = {
  leadoff: [0, 1, 8],
  second: [0, 1, 2],
  cleanup: [2, 3, 4],
  middle: [2, 3, 4, 5, 6],
  lower: [5, 6, 7, 8],
};

/** 疲労（0〜100）1あたりに能力から引くポイント */
export const FATIGUE_POINTS = 0.1;

/** 左右の相性（同じ側どうし：右投手対右打者など）。打者側の確率の倍率（e の何乗か） */
export const PLATOON_SAME_SIDE = { hit: -0.06, hr: -0.08, k: 0.08 };

/** 采配方針と相性のよい選手への上乗せ（能力ポイント） */
export const TACTIC_FIT = {
  slugging: { threshold: 70, power: 1.5 }, // 打て打て：長打の高い選手
  speed: { threshold: 70, speed: 3 }, // 機動力重視：走塁の高い選手
  small: { threshold: 65, contact: 2 }, // スモール：巧打の高い選手
  defense: { team: 3 }, // 守り勝つ：チームの守備
};

/** ヘッドコーチとの相性1あたりに、その方針の能力へ足すポイント。1でおよそ年1勝分になるように、各方針9万試合で測って決めた */
export const TACTIC_COACH = { slugging: 1, speed: 3, small: 2.4, defense: 3.2, quickHook: 2.4, longStart: 1.1 };

/** 盗塁 */
export const STEAL = {
  minSpeed: 45, // これ未満の走者は走らない
  attemptBase: 0.07, // 二塁が空いている一塁走者が、1打席の前に走る確率（走塁が基準値のとき）
  attemptElasticity: 0.5, // 走塁10ごと
  thirdFactor: 0.12, // 三盗は二盗の何倍走るか
  successBase: 0.7,
  successPerSpeed: 0.006, // 走塁1ごとの成功率の増減
  successPerCatcher: -0.004, // 捕手の守備1ごと
  speedTactic: 1.3, // 機動力重視のときの企図の倍率
  smallTactic: 1.2,
  sluggingTactic: 0.85,
};

/** 送りバント */
export const BUNT = {
  success: 0.85,
  smallTactic: 0.8, // スモールのとき、条件を満たした打席で送る確率
  normal: 0.55,
  pitcher: 0.85, // 投手の打席
  maxPower: 64, // 長打がこれ以下の打者だけが送る（投手を除く）
};

/** 凡打の内訳と進塁 */
export const IN_PLAY = {
  groundBase: 0.5, // 凡打のうちゴロの割合
  groundPerPower: -0.005, // 長打1ごと
  doublePlay: 0.5, // 一塁走者あり・2アウト未満のゴロで併殺になる確率
  doublePlayPerSpeed: -0.004, // 打者の走塁1ごと
  doublePlayPerDefense: 0.003, // チーム守備1ごと
  error: 0.022, // 凡打が失策になる確率
  errorElasticity: -0.25, // チーム守備10ごと
  sacFly: 0.45, // 三塁走者が犠飛で還る確率（フライ・2アウト未満）
  groundScore: 0.5, // 三塁走者がゴロの間に還る確率（2アウト未満）
  advanceOnOut: 0.4, // 二塁走者が凡打で三塁へ進む確率
};

/** ヒットでの進塁（基準）。走者の走塁1ごとに perSpeed ずつ増減 */
export const ADVANCE = {
  singleSecondScores: 0.45, // 単打で二塁走者が還る
  singleFirstToThird: 0.2, // 単打で一塁走者が三塁まで
  doubleFirstScores: 0.3, // 二塁打で一塁走者が還る
  perSpeed: 0.008,
};

/** 投球数（打席の結果ごとの平均） */
export const PITCHES = { K: 4.8, BB: 5.6, HBP: 3.0, inPlay: 3.4, bunt: 2.0, sd: 1.3 };

/** 継投 */
export const PITCHING = {
  starterLimitBase: 62, // 先発の球数の目安 ＝ base ＋ 体力 × perStamina
  starterLimitPerStamina: 0.58,
  relieverLimitBase: 14,
  relieverLimitPerStamina: 0.3,
  quickHook: -12, // 継投は早め
  longStart: 10, // 先発引っ張り
  fatigueStart: 0.75, // 目安の何割を超えると球威が落ち始めるか
  fatiguePointsPerPitch: 0.3, // 超えた1球ごとに能力から引くポイント
  shelledRuns: 6, // この失点で降板
  earlyShelledRuns: 4, // 4回までにこの失点で降板
  maxInnings: 12, // 延長は12回まで（引き分けあり）
  pinchHitInning: 7, // DHなしで、この回以降は投手の打席に代打を送る
  /** 先発の勝利投手の条件（アウト数） */
  starterWinOuts: 15,
};

/** 球場の補正（本塁打・二塁打・単打の倍率） */
export const PARK = {
  size: { small: { hr: 1.06, d: 0.98 }, normal: { hr: 1.0, d: 1.0 }, large: { hr: 0.94, d: 1.03 } },
  fence: { low: { hr: 1.04, d: 0.98 }, normal: { hr: 1.0, d: 1.0 }, high: { hr: 0.94, d: 1.05 } },
  terrace: { hr: 1.05 },
  artificialTurf: { s: 1.02, d: 1.01 },
};

/** 天候の補正 */
export const WEATHER = {
  /** 月ごとの気温の目安（3〜10月）。寒冷地・温暖地はずらす */
  monthTemp: { 3: 10, 4: 15, 5: 20, 6: 23, 7: 28, 8: 29, 9: 25, 10: 18 } as Record<number, number>,
  coldShift: -4,
  warmShift: 2,
  nightShift: -3,
  tempSd: 3,
  domeTemp: 22,
  hrPerDegree: 0.004, // 気温1度ごとの本塁打の増減（20度基準）
  maxWind: 7, // 風速の上限（m/秒、海沿いは1.5倍）
  seasideFactor: 1.5,
  hrPerWind: 0.02, // 追い風1m/秒ごとの本塁打の増加（向かい風は減少）
};

/**
 * 守備位置・投手の役割の適性（0〜100。本職は100）：この値以上なら「守れる」。
 * 下回ると、その試合だけ巧打・長打・走塁が、base ＋ 下回った分 × per だけ下がる
 */
export const FIT = { ok: 60, so: 40, base: 1.5, per: 0.15 } as const;
/**
 * 投手の役割の適性（値 ＝ (能力 − 50) × slope ＋ at50）。先発は体力、中継ぎと抑えは速球と変化球の高い方で決まる。抑えは中継ぎもそのままできる。
 * 一軍の投手で、中継ぎが先発を「○」でできるのは1割ほど（体力80から）、先発が中継ぎを「○」でできるのは1〜2割（78から）になるように決めた
 */
export const ROLE_FIT = {
  clToRp: 100,
  toSp: { slope: 2, at50: 0, range: [5, 75] as [number, number] },
  spToRp: { slope: 1.6, at50: 15, range: [20, 75] as [number, number] },
  spToCl: { slope: 1.6, at50: 0, range: [10, 65] as [number, number] },
  toCl: { slope: 2, at50: 10, range: [15, 80] as [number, number] },
} as const;
/** 本職でない役割で投げたときに下がるポイント：○は、100を下回った分 × ok。△と×は、base ＋ FIT.ok を下回った分 × per（野手より大きい） */
export const ROLE_DROP = { ok: 0.12, base: 5, per: 0.25 } as const;

/** リーグの水準（leagueLevel.ts）：能力ごとに、全員から引くポイント */
export interface LevelShift { contact: number; power: number; speed: number; defense: number; velocity: number; control: number; breaking: number; }
/** 水準を見る主力の人数（1球団あたり、総合の高い順） */
export const LEVEL_FIELDERS = 10;
export const LEVEL_PITCHERS = 11;
/** 始まりの年の、主力の能力の平均（40の世界で測った値）。成績の目標範囲は、この水準で合わせてある */
export const LEAGUE_BASE: LevelShift = { contact: 68, power: 68.9, speed: 67.6, defense: 69.8, velocity: 70.9, control: 67.6, breaking: 67.7 };
