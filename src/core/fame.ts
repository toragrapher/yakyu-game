// 選手の人気：力・活躍・在籍で決まり、球団のグッズ・飲食の売上に効く（全球団同じ）
import { FAME } from '../config/revenue';
import { perfFactor } from './offseason/growth';
import { overall } from './ratings';
import type { World } from './season/types';
import type { Player } from './types';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** 今の力と活躍から見た、人気の行き先（0〜100） */
function target(w: World, p: Player): number {
  const o = overall(p);
  const played = p.level === 'first' && !!w.season.stats.first[p.id];
  const mvps = (p.mvps ?? []).filter((x) => x.y === w.season.year).length;
  const v = (o - FAME.from) * FAME.slope + (played ? (perfFactor(w, p) - 1) * FAME.perf : 0) + Math.min(FAME.yearMax, p.proYears) * FAME.perYear
    + mvps * FAME.mvp + (p.age <= FAME.youngAge && o >= FAME.youngOverall ? FAME.young : 0);
  // 中継ぎは目立ちにくく、二軍の選手は知られにくい
  return clamp(v * (p.role === 'RP' ? FAME.relief : 1) * (p.level === 'first' ? 1 : FAME.farm), 0, 100);
}
export const fameOf = (p: Player): number => p.fame ?? 0;
export const fameStars = (p: Player): number => 1 + FAME.stars.filter((x) => fameOf(p) >= x).length;

/** 球団ごとの人気（上位の合計）を数え直す。移籍や退団の後と、月ごとに呼ぶ */
export function refreshFame(w: World): void {
  const by = new Map<number, number[]>();
  for (const p of w.players) if (p.teamId != null && !p.retired) { p.fame ??= Math.round(target(w, p)); (by.get(p.teamId) ?? by.set(p.teamId, []).get(p.teamId)!).push(p.fame); }
  w.fameSum = Object.fromEntries([...by].map(([id, xs]) => [id, xs.sort((a, b) => b - a).slice(0, FAME.top).reduce((a, b) => a + b, 0)]));
}
/** 月が替わったとき */
export function monthlyFame(w: World): void {
  for (const p of w.players) if (p.teamId != null && !p.retired) { const t = target(w, p); p.fame = Math.round(p.fame == null ? t : p.fame + (t - p.fame) * FAME.move); }
  refreshFame(w);
}
/** グッズ・飲食の売上の倍率（リーグ平均が1） */
export function fameGoods(w: World, teamId: number): number {
  const s = w.fameSum;
  if (!s || s[teamId] == null) return 1;
  const all = w.teams.map((t) => s[t.id] ?? 0);
  const mean = all.reduce((a, b) => a + b, 0) / Math.max(1, all.length);
  return mean > 0 ? clamp(1 + FAME.goods * (s[teamId] / mean - 1), FAME.min, FAME.max) : 1;
}
