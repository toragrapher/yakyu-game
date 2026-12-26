// 能力の推移：毎年の開幕（全選手）と、今シーズンの月ごと（自球団）に、4つの能力と総合を控える
import { abilitiesOf, ABILITY_NAME } from './abilities';
import type { AbilityKey } from '../config/camp';
import { overall } from './ratings';
import type { World } from './season/types';
import type { AbilityPoint, Player } from './types';

/** 開幕の控えに使う月 */
const OPENING_MONTH = 3;
const point = (year: number, month: number, p: Player): AbilityPoint => [year * 100 + month, ...Object.values(abilitiesOf(p)).map(Math.round), Math.round(overall(p))] as AbilityPoint;
const push = (p: Player, x: AbilityPoint) => {
  const log = (p.log ??= []);
  if (log.at(-1)?.[0] === x[0]) log[log.length - 1] = x;
  else log.push(x);
};

/** 開幕のとき：前の年までの月ごとの控えを片付けて、今年の開幕の能力を残す */
export function logOpening(w: World): void {
  for (const p of w.players) {
    if (p.teamId == null || p.retired) continue;
    if (p.log) p.log = p.log.filter((x) => x[0] % 100 === OPENING_MONTH);
    push(p, point(w.season.year, OPENING_MONTH, p));
  }
}

/** 月が替わったとき（成長と覚醒の後）：自球団の選手の能力を残す */
export function logMonth(w: World, date: string): void {
  for (const p of w.players) if (p.teamId === w.userTeamId && !p.retired) push(p, point(w.season.year, Number(date.slice(5, 7)), p));
}

/** 控えができる前のセーブ：今の能力から始める */
export function initAbilityLog(w: World): void {
  const s = w.season;
  const day = s.schedule.days[Math.min(s.dayIndex, s.schedule.days.length - 1)].date;
  const month = s.dayIndex === 0 ? OPENING_MONTH : Number(day.slice(5, 7));
  for (const p of w.players) if (p.teamId != null && !p.retired && !p.log) push(p, point(s.year, month, p));
}

export interface AbilityTrend {
  /** 控えの日付の説明（例：「2028年 開幕」「2028年 6月」「今」）と、横の位置（年を1とする） */
  labels: string[];
  at: number[];
  rows: { name: string; values: number[] }[];
}

/** 能力の推移（最後の点は今の能力） */
export function abilityTrend(w: World, p: Player): AbilityTrend {
  const log = p.log ?? [];
  const names = [...Object.keys(abilitiesOf(p)).map((k) => ABILITY_NAME[k as AbilityKey]), '総合'];
  // オフは年度を締めて成長が済んでいるので、翌年の開幕の少し前に置く
  const s = w.season;
  const day = s.schedule.days[Math.min(s.dayIndex, s.schedule.days.length - 1)].date;
  const pos = (y: number, m: number) => y + (m - OPENING_MONTH) / 12;
  const nowAt = w.offseason && !w.offseason.firstYear ? w.offseason.year + 0.85 : pos(s.year, Math.max(OPENING_MONTH, Number(day.slice(5, 7)) + Number(day.slice(8)) / 31));
  const now = point(0, 0, p);
  const list = log.map((x) => ({ x, at: pos(Math.floor(x[0] / 100), x[0] % 100), label: `${Math.floor(x[0] / 100)}年 ${x[0] % 100 === OPENING_MONTH ? '開幕' : `${x[0] % 100}月`}` }));
  const last = list.at(-1);
  list.push({ x: now, at: Math.max(nowAt, (last?.at ?? 0) + 0.02), label: '今' });
  return { labels: list.map((x) => x.label), at: list.map((x) => x.at), rows: names.map((name, i) => ({ name, values: list.map((x) => x.x[i + 1]) })) };
}
