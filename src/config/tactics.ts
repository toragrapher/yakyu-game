// 采配方針とヘッドコーチの設定（仮置き。design.md 5.2）
import type { OffenseTactic, PitchingTactic } from '../core/types';

/** ヘッドコーチの得意な方針：攻撃4つと継投2つ（「標準」はなし） */
export type HeadStyle = Exclude<OffenseTactic, 'normal'> | Exclude<PitchingTactic, 'normal'>;

export const OFFENSE_NAME: Record<OffenseTactic, string> = { normal: '標準', slugging: '打て打て', speed: '機動力重視', small: 'スモールベースボール', defense: '守り勝つ' };
export const PITCHING_NAME: Record<PitchingTactic, string> = { normal: '標準', quickHook: '継投は早め', longStart: '先発引っ張り' };
export const STYLES: readonly HeadStyle[] = ['slugging', 'speed', 'small', 'defense', 'quickHook', 'longStart'];
/** 相性がよいとき、出ている選手の何が上がるか */
export const STYLE_EFFECT: Record<HeadStyle, string> = { slugging: '野手の長打', speed: '野手の走塁', small: '野手の巧打', defense: 'チームの守備', quickHook: '救援投手の球速・制球・変化', longStart: '先発投手の球速・制球・変化' };

/**
 * 相性の大きさ（1でおよそ年1勝分。TACTIC_COACH で能力のポイントに直す）。
 * 合うとき：指導力50で good、1ポイントごとに goodPerSkill 増える。合わないとき：bad 下がり、指導力が高いほど軽くなる
 */
export const HEAD_FIT = { good: 1, goodPerSkill: 0.02, goodMin: 0.3, bad: 1.2, badPerSkill: 0.01, badMin: 0.6 } as const;
/** ヘッドコーチの候補の数（方針が6つあるので、ほかの役割より多い） */
export const HEAD_CANDIDATES = 6;

/** 他球団の采配の選び方：方針を選んだときの見込みの勝ち数（主力がそろっているとき）と、好みの散らばり */
export const AI_TACTIC = { slugging: 1.5, speed: 0.8, small: 0.8, defense: 1, quickHook: 0.2, longStart: 0.2, noise: 0.7 } as const;
