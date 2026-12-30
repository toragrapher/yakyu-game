// オールスターと因縁の対戦の設定（仮置き。design.md 5.7・7.6）

// ---------- オールスター ----------
/** この日（月-日）以降の最初の火曜・水曜に行う（その週の火〜木は、公式戦を休む） */
export const ALLSTAR_FROM = '07-20';
/** ファン投票の結果を発表する月（月が替わるとき） */
export const ALLSTAR_VOTE_MONTH = 7;
/** ファン投票で選ぶ人数（役割・守備位置ごと。DHは残りの野手の最多得票） */
export const ALLSTAR_VOTED = { SP: 1, RP: 1, CL: 1, C: 1, '1B': 1, '2B': 1, '3B': 1, SS: 1, OF: 3 } as const;
/** 成績による推薦の人数。このほかに、各球団が1人ずつ推薦する */
export const ALLSTAR_PICKED = { SP: 4, RP: 2, C: 1, IF: 2, OF: 1 } as const;
/** 試合の日に、出られる選手がこの人数に足りなければ、補充の選手を加える */
export const ALLSTAR_NEED = { fielders: 9, pitchers: 4 } as const;
/** 1人が投げる球数の目安（多くの投手が出られるように、短い回で代わる） */
export const ALLSTAR_PITCHES = { starter: 34, relief: 16 } as const;
/** 得票：人気と今年の成績の重み、球団のファンの多さの重み */
export const VOTE = { fame: 1, perf: 90, fans: 0.35, scale: 55 } as const;
/** 出た選手の疲労（野手は出場、投手は球数 × perPitch）、選ばれた選手の人気と愛着、MVPの人気 */
export const ALLSTAR_FATIGUE = { fielder: 4, perPitch: 0.15 } as const;
export const ALLSTAR_REWARD = { fame: 5, attachment: 2, mvpFame: 10 } as const;
/** 結果をメインに出しておく日数（「閉じる」を押せば、すぐ消える） */
export const ALLSTAR_DAYS = 3;

// ---------- 因縁の対戦 ----------
/** 因縁の強さ（0〜100）が増える出来事 */
export const RIVAL_HEAT = {
  /** 月替わりに、同じリーグの2位以内どうしで、ゲーム差がこれ以内 */
  race: 12, raceGap: 3, raceFrom: 7,
  /** 7回以降に3点差以上をひっくり返した／9回以降のサヨナラ */
  comeback: 7, comebackRuns: 3, walkoff: 3,
  /** 人気（★4以上）の選手がFAで移った */
  fa: 26, faFame: 54,
  /** ポストシーズンで戦った */
  postseason: 16, championship: 12,
  /** 本拠地の都道府県が同じ（毎年） */
  neighbor: 14,
} as const;
/** 年が替わると、この割合だけ残る */
export const RIVAL_KEEP = 0.6;
/** 「因縁の相手」「宿敵」になる強さ */
export const RIVAL_LEVELS = [36, 62] as const;
export const RIVAL_NAMES = ['', '因縁の対戦', '宿敵との対戦'] as const;
/** 段階ごとの、ライト層の来場・ビジター席の来場・勝敗でファンが動く大きさの倍率 */
export const RIVAL_EFFECT = { crowd: [1, 1.1, 1.18], visitors: [1, 1.25, 1.5], fans: [1, 1.6, 2.2] } as const;
