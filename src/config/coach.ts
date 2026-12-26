// コーチと育成の設定（仮置き。2026-12-26 決定）
import type { AbilityKey } from './camp';

export type CoachKind = 'batting' | 'pitching' | 'fielding' | 'battery' | 'farm' | 'head';

export interface CoachDef {
  kind: CoachKind;
  name: string;
  note: string;
  /** 得意な指導分野の候補 */
  focus: readonly AbilityKey[];
}

export const COACH_DEFS: readonly CoachDef[] = [
  { kind: 'batting', name: '打撃コーチ', note: '野手の巧打・長打', focus: ['contact', 'power'] },
  { kind: 'pitching', name: '投手コーチ', note: '投手の全能力', focus: ['velocity', 'control', 'breaking', 'stamina'] },
  { kind: 'fielding', name: '守備走塁コーチ', note: '野手の走塁・守備', focus: ['speed', 'defense'] },
  { kind: 'battery', name: 'バッテリーコーチ', note: '捕手の守備、投手の制球', focus: ['defense', 'control'] },
  { kind: 'farm', name: '二軍コーチ', note: '二軍にいる選手の全能力', focus: ['contact', 'power', 'speed', 'defense', 'velocity', 'control', 'breaking', 'stamina'] },
  // ヘッドコーチは選手を伸ばさず、采配の方針に効く（得意な方針は tactics.ts）
  { kind: 'head', name: 'ヘッドコーチ', note: '采配の方針との相性', focus: [] },
];

/** 育成力の平均と散らばり（候補）、最初からいるコーチの範囲 */
export const COACH_SKILL_MEAN = 56;
export const COACH_SKILL_SD = 14;
export const COACH_FIRST_SKILL: [number, number] = [44, 54];
/** 毎年の候補の数（役割ごと） */
export const COACH_CANDIDATES = 4;
/** 年俸（万円）：育成力50で SALARY、25上がるごとに約2.7倍 */
export const COACH_SALARY = 3000;
export const COACH_SALARY_SCALE = 25;

/** 育成力50を基準に、1ポイントごとの伸びの倍率の増減（得意な分野とそれ以外） */
export const COACH_EFFECT_FOCUS = 0.012;
export const COACH_EFFECT_OTHER = 0.006;
/** コーチがいない枠は、育成力がこの値のコーチと同じ扱い */
export const COACH_VACANT_SKILL = 25;

/** シーズン中の月ごとの伸び：ピーク前の選手の能力1つが +1 になる確率 */
export const MONTHLY_GAIN_CHANCE = 0.14;

/** 強化指定選手：人数、月ごとの伸びの倍率、年度末の伸びの上乗せ（この月数で満額） */
export const FOCUS_PLAYERS = 3;
export const FOCUS_MONTHLY = 1.6;
export const FOCUS_YEARLY = 0.3;
export const FOCUS_FULL_MONTHS = 5;
