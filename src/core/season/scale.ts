// 試合数が標準（143試合）と違う年のならし：1試合の客の入りやファンの増減、成長に要る出場数を、1年の合計が同じくらいになるようにそろえる
import { DEFAULT_GAMES } from '../../config/league';
import type { World } from './types';

/** 標準の試合数が、今年の試合数の何倍か（試合の少ない年ほど大きい）。試合数を直接決めた日程と、前の版で作った日程では1 */
export const seasonScale = (w: World): number => (w.season.schedule.planned ? DEFAULT_GAMES / w.season.schedule.games : 1);
