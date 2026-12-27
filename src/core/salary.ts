// 年俸の目安
import {
  MAX_SALARY, MIN_SALARY_IKUSEI, MIN_SALARY_ROSTER, ROOKIE_SALARY_FACTOR,
  SALARY_BASE, SALARY_PIVOT, SALARY_SCALE,
} from '../config/budget';
import { FOREIGN_MAX_SALARY, FOREIGN_MIN_SALARY, FOREIGN_SALARY_RATE } from '../config/foreign';
import { overall } from './ratings';
import type { Player } from './types';

/** 助っ人の年俸の相場（万円、100万円単位） */
export function foreignSalary(ov: number): number {
  const s = FOREIGN_SALARY_RATE * SALARY_BASE * Math.exp((ov - SALARY_PIVOT) / SALARY_SCALE);
  return Math.round(Math.max(FOREIGN_MIN_SALARY, Math.min(FOREIGN_MAX_SALARY, s)) / 100) * 100;
}

/** 能力と在籍年数から見た年俸の相場（万円、10万円単位）。ov を渡すと、その総合だった場合の相場 */
export function salaryFor(p: Player, ov = overall(p)): number {
  if (p.contract === 'ikusei') return MIN_SALARY_IKUSEI;
  if (p.foreign) return foreignSalary(ov);
  let s = MIN_SALARY_ROSTER + SALARY_BASE * Math.exp((ov - SALARY_PIVOT) / SALARY_SCALE);
  if (p.proYears < ROOKIE_SALARY_FACTOR.length) s *= ROOKIE_SALARY_FACTOR[p.proYears];
  s = Math.max(MIN_SALARY_ROSTER, Math.min(MAX_SALARY, s));
  return Math.round(s / 10) * 10;
}
