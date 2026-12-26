// 引退の基準
import { RETIRE_DROP_AGE, RETIRE_DROP_RATE, RETIRE_LOW_OVERALL, RETIRE_MAX_AGE } from '../../config/growth';
import type { Player } from '../types';

/** 引退するか（総合の値が低い、または総合の下がり方が大きい） */
export function shouldRetire(p: Player, before: number, after: number): boolean {
  if (p.age >= RETIRE_MAX_AGE) return true;
  for (const [age, min] of RETIRE_LOW_OVERALL) {
    if (p.age >= age) {
      if (after < min) return true;
      break;
    }
  }
  if (p.age >= RETIRE_DROP_AGE && before > 0 && (before - after) / before >= RETIRE_DROP_RATE) return true;
  return false;
}
