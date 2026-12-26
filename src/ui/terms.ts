// 契約の条件を1行にする
import { MIN_SALARY_IKUSEI } from '../config/budget';
import { INCENTIVES } from '../config/relations';
import type { Terms } from '../core/season/types';
import { moneyLabel } from './money';

export const termsText = (t: Terms) => t.ikusei ? `育成契約（年俸${moneyLabel(MIN_SALARY_IKUSEI)}）` : `年俸${moneyLabel(t.salary)}・${t.years}年${t.bonus ? `・契約金${moneyLabel(t.bonus)}` : ''}${t.firstTeam ? '・一軍確約' : ''}${t.incentive ? `・出来高${moneyLabel(t.incentive.amount)}（${INCENTIVES[t.incentive.kind].label}）` : ''}`;
