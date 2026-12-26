// リーグの水準：主力の能力の平均が、始まりの年の標準からどれだけ離れているか。
// 試合では、この分を全員の能力から同じだけ引く（リーグ全体が強くなっても、成績の平均が動かないように。球団どうしの力の差は変わらない）
import { LEAGUE_BASE, LEVEL_FIELDERS, LEVEL_PITCHERS, type LevelShift } from '../config/balance';
import { overall } from './ratings';
import type { World } from './season/types';

const BAT = ['contact', 'power', 'speed', 'defense'] as const;
const PITCH = ['velocity', 'control', 'breaking'] as const;

/** 今の主力（球団ごとに、総合の高い野手と投手）の能力の平均 */
export function leagueAverage(w: World): Record<keyof LevelShift, number> {
  const sum = Object.fromEntries([...BAT, ...PITCH].map((k) => [k, 0])) as Record<keyof LevelShift, number>;
  let [nb, np] = [0, 0];
  for (const t of w.teams) {
    const ps = w.players.filter((p) => p.teamId === t.id && !p.retired && p.contract === 'roster').map((p) => ({ p, v: overall(p) })).sort((a, b) => b.v - a.v).map((x) => x.p);
    for (const p of ps.filter((x) => !x.pitch).slice(0, LEVEL_FIELDERS)) { nb++; for (const k of BAT) sum[k] += p.bat[k]; }
    for (const p of ps.filter((x) => x.pitch).slice(0, LEVEL_PITCHERS)) { np++; for (const k of PITCH) sum[k] += p.pitch![k]; }
  }
  for (const k of BAT) sum[k] /= Math.max(1, nb);
  for (const k of PITCH) sum[k] /= Math.max(1, np);
  return sum;
}

/** 開幕のとき：その年の水準を決める（シーズン中は変えない） */
export function setLeagueLevel(w: World): void {
  const now = leagueAverage(w);
  w.season.level = Object.fromEntries((Object.keys(LEAGUE_BASE) as (keyof LevelShift)[]).map((k) => [k, Math.round((now[k] - LEAGUE_BASE[k]) * 10) / 10])) as unknown as LevelShift;
}
