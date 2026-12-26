// ストーブリーグの暦：段階の日付
import { OFF_CALENDAR, type OffPhase } from '../config/calendar';
import type { OffseasonState } from './season/types';

/** 「月-日」を、そのオフの日付にする（1月と2月は翌年） */
export const phaseDate = (off: Pick<OffseasonState, 'year'>, md: string) => `${off.year + (Number(md.slice(0, 2)) <= 6 ? 1 : 0)}-${md}`;
export const phaseFrom = (off: Pick<OffseasonState, 'year'>, phase: OffPhase) => phaseDate(off, OFF_CALENDAR[phase].from);
export const phaseTo = (off: Pick<OffseasonState, 'year'>, phase: OffPhase) => phaseDate(off, OFF_CALENDAR[phase].to);
