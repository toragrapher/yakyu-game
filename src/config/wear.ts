// 勤続疲労と、起用の方針の設定（仮置き。2026-12-30 決定。design.md 4.6.2・5.2）

/** 勤続疲労（0〜100）。能力の数字は変えず、疲労のたまりやすさ・けがのしやすさ・けがの治る日数に効く */
export const WEAR = {
  /** 1試合の先発出場で増える量（捕手は catcher。途中出場は config/ops.ts の SUB_LOAD 倍） */
  fielder: 0.28, catcher: 0.36,
  /** 投手：1球ごとと、救援で1回登板するごと（肩を作る分） */
  perPitch: 0.015, relief: 0.4,
  /** 二軍の試合と、ポストシーズンの試合の倍率 */
  farm: 0.5, postseason: 3,
  /** 試合があってもなくても、1日ごとに抜ける量 */
  perDay: 0.05,
  /** オフに残る割合。keepAge 歳から、1歳ごとに perAge ずつ残りやすくなる（上限 keepMax） */
  keep: 0.45, keepAge: 28, perAge: 0.03, keepMax: 0.8,
  max: 100,
} as const;
/** 100のとき、疲労のたまり方・けがのしやすさ・けがの治る日数が、この割合だけ増える */
export const WEAR_EFFECT = { fatigue: 0.6, injury: 1, heal: 0.5 } as const;
/** 画面に出す段階：この値から */
export const WEAR_WORDS: readonly (readonly [number, string])[] = [[60, '重い'], [38, '多い'], [18, '少し'], [0, 'なし']];
/** 初めからいる選手と、この仕組みの前からのセーブ：この総合から上の選手は、年齢に応じてたまっている */
export const WEAR_START = { overall: 55, age: 22, perAge: 2, max: 30 } as const;

/** 起用の方針 */
export type UseKey = 'fixed' | 'normal' | 'rest';
export const USES: readonly UseKey[] = ['fixed', 'normal', 'rest'];
export const USE_NAME: Record<UseKey, string> = { fixed: 'メンバー固定', normal: '標準', rest: '休養を多めに' };
export const USE_NOTE: Record<UseKey, string> = {
  fixed: '疲れていても、いつもの顔ぶれで戦います。疲労と勤続疲労がたまりやすくなります。',
  normal: '自動のスタメンでは、疲れのたまった野手だけを休ませます。',
  rest: '疲れがたまる前に、主力を順番に休ませて控えを使います。中継ぎも続けて投げさせません。手で決めた打順でも、休む選手の枠だけを控えで埋め、次の試合で元に戻します。',
};
/** 休養を多めに：この疲労から、1試合にこの人数まで休ませる。中継ぎは、この疲労より上なら投げさせない */
export const USE_REST = { at: 8, perGame: 3, reliever: 25 } as const;
/** メンバー固定：中継ぎは、この疲労まで投げさせる */
export const USE_FIXED = { reliever: 50 } as const;
/** 他球団の選び方：主力の年齢と勤続疲労、控えの厚さのリーグ平均との差（ばらつきの何倍か）が、この値より大きければ標準から替える */
export const AI_USE_AT = 0.8;
