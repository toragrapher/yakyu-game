// 3年後の戦力図：今いる選手だけで、来年と3年後の主力がどうなるかの見込み。
// 成長と衰えは offseason/growth.ts と同じ決まりを、ぶれなしで使う。見込みの総合は能力の上限に左右されるので、画面ではランクだけを出す
import { FA_DAYS_PER_YEAR } from '../config/fa';
import { PEAK_AGES } from '../config/generate';
import { RETIRE_LOW_OVERALL } from '../config/growth';
import { STEADY_FACTOR } from '../config/growth';
import { DROP_WARN, HEIR_OVERALL, OUTLOOK_GAIN, OUTLOOK_OLD, OUTLOOK_RETIRE, OUTLOOK_YEARS, SLOTS, type SlotKey } from '../config/outlook';
import { declinePerYear } from './ageing';
import { faYearsLeft, hasFaRight } from './fa';
import { batterOverall, overall, pitcherOverall } from './ratings';
import type { World } from './season/types';
import type { BatAbilities, FieldPos, PitchAbilities, Player } from './types';

/** years 年後の、見込みの総合（引退していそうなら null）。pos は、その守備位置で見るとき */
export function projected(p: Player, years: number, pos?: FieldPos): number | null {
  const q = { age: p.age, growthType: p.growthType } as Player;
  const cur = { ...((p.pitch ?? p.bat) as unknown as Record<string, number>) };
  const cap = (p.pitchCap ?? p.batCap) as unknown as Record<string, number>;
  const steady = p.growthType === 'steady' ? STEADY_FACTOR : 1;
  const value = () => (p.pitch ? pitcherOverall(cur as unknown as PitchAbilities, p.role!) : batterOverall(cur as unknown as BatAbilities, pos ?? (p.mainPos as FieldPos)));
  for (let i = 0; i < years; i++) {
    const [from] = PEAK_AGES[p.growthType];
    for (const k of Object.keys(cur)) {
      if (q.age < from) cur[k] = Math.max(cur[k], Math.min(cap[k], cur[k] + OUTLOOK_GAIN * steady));
      else cur[k] = Math.max(1, cur[k] - declinePerYear(q, k));
    }
    q.age++;
    const low = RETIRE_LOW_OVERALL.find(([age]) => q.age >= age)?.[1] ?? 0;
    if (q.age >= OUTLOOK_RETIRE || value() < low) return null;
  }
  return value();
}

export type OutlookMark = 'old' | 'fa' | 'new';
export interface OutlookRow { p: Player; value: number; marks: OutlookMark[]; }
export interface SlotOutlook {
  key: SlotKey;
  label: string;
  count: number;
  /** 今・来年・3年後の主力（見込みの高い順。人数が足りなければ短い） */
  years: OutlookRow[][];
  /** 3年後の心配 */
  worry: 'none' | 'empty' | 'drop' | 'old' | null;
}

const slotOf = (p: Player): SlotKey => (p.mainPos === 'P' ? (p.role === 'SP' ? 'SP' : 'RP') : (p.mainPos as SlotKey));
/** years 年後までに、FA権を取っていそうか */
const faSoon = (p: Player, years: number) => hasFaRight(p) || (!p.foreign && p.contract === 'roster' && p.faDays != null && faYearsLeft(p) * FA_DAYS_PER_YEAR <= years * FA_DAYS_PER_YEAR);

/** 自球団の戦力図。助っ人は契約が短いので、今の主力にだけ数える */
export function rosterOutlook(w: World): SlotOutlook[] {
  const mine = w.players.filter((p) => p.teamId === w.userTeamId && !p.retired);
  return SLOTS.map(({ key, label, count }) => {
    const all = mine.filter((p) => slotOf(p) === key);
    const nowTop = new Set<number>();
    const years = OUTLOOK_YEARS.map((n) => {
      const rows = all.filter((p) => n === 0 || !p.foreign).flatMap((p) => { const value = n ? projected(p, n) : overall(p); return value == null ? [] : [{ p, value }]; })
        .sort((a, b) => b.value - a.value).slice(0, count);
      if (!n) for (const r of rows) nowTop.add(r.p.id);
      return rows.map((r): OutlookRow => ({ ...r, marks: n ? [...(r.p.age + n >= OUTLOOK_OLD ? ['old' as const] : []), ...(faSoon(r.p, n) ? ['fa' as const] : []), ...(nowTop.has(r.p.id) ? [] : ['new' as const])] : [] }));
    });
    const mean = (rows: OutlookRow[]) => (rows.length ? rows.reduce((s, r) => s + r.value, 0) / count : 0);
    const last = years.at(-1)!;
    const worry = last.length < count ? 'empty' : mean(last) < HEIR_OVERALL ? 'none' : mean(years[0]) - mean(last) >= DROP_WARN ? 'drop' : last.filter((r) => r.marks.includes('old')).length * 2 > count ? 'old' : null;
    return { key, label, count, years, worry };
  });
}
export const WORRY_TEXT: Record<NonNullable<SlotOutlook['worry']>, string> = { empty: '人数が足りなくなりそうです', none: '後継ぎがいません', drop: '力が大きく落ちそうです', old: '主力の多くが35歳以上になります' };
