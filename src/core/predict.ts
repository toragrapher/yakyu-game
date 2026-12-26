// 開幕前の順位予想：3人の解説者が、戦力と前の年の成績から予想する。シーズンが終わったら答え合わせをする
import { PUNDIT_LAST, PUNDIT_NOISE, PUNDIT_WEIGHTS, PUNDITS } from '../config/owner';
import { teamAxesOverall } from './power';
import { NameRegistry } from './names';
import { Rng } from './rng';
import { standingsTable } from './season/standings';
import type { World } from './season/types';

/** 開幕のとき：予想を作る（試合の乱数には影響しない） */
export function makePredictions(w: World): void {
  const rng = new Rng((w.seed ^ Math.imul(w.season.year, 2654435761) ^ 0x9d1c) >>> 0);
  if (!w.pundits) {
    const names = new NameRegistry(w.usedNames);
    const nameRng = new Rng((w.seed ^ 0x5a11) >>> 0);
    w.pundits = Array.from({ length: PUNDITS }, () => { const n = names.create(nameRng); return `${n.familyName} ${n.givenName}`; });
    w.usedNames = names.toArray();
  }
  const last = (w.history ?? []).at(-1);
  const lastPct = (id: number) => { const r = last?.year === w.season.year - 1 ? last.wl?.[id] : undefined; return r && r[0] + r[1] ? r[0] / (r[0] + r[1]) - 0.5 : 0; };
  const base = new Map(w.teams.map((t) => {
    const a = teamAxesOverall(w, t.id);
    return [t.id, a.bat * PUNDIT_WEIGHTS.bat + a.sp * PUNDIT_WEIGHTS.sp + a.rp * PUNDIT_WEIGHTS.rp + lastPct(t.id) * PUNDIT_LAST];
  }));
  const order = (lg: 0 | 1, noise: number) => w.teams.filter((t) => t.league === lg).map((t) => ({ id: t.id, s: base.get(t.id)! + rng.normal(0, noise) })).sort((a, b) => b.s - a.s).map((x) => x.id);
  w.season.predictions = w.pundits.map((name) => ({ name, order: [order(0, PUNDIT_NOISE), order(1, PUNDIT_NOISE)] }));
}

/** 予想の平均の順位（1始まりの整数。予想がなければ真ん中） */
export function predictedRank(w: World, teamId: number): number {
  const lg = w.teams.find((t) => t.id === teamId)!.league;
  const ids = w.teams.filter((t) => t.league === lg).map((t) => t.id);
  const ps = w.season.predictions;
  if (!ps?.length) return Math.ceil(ids.length / 2);
  const mean = (id: number) => ps.reduce((s, p) => s + p.order[lg].indexOf(id), 0) / ps.length;
  return ids.map((id) => ({ id, m: mean(id) })).sort((a, b) => a.m - b.m || a.id - b.id).findIndex((x) => x.id === teamId) + 1;
}

/** 答え合わせ：解説者ごとの、順位を当てた球団の数と、ずれの合計（ずれの小さい順） */
export function checkPredictions(w: World): { name: string; hits: number; off: number }[] {
  const real = ([0, 1] as const).map((lg) => standingsTable(w, 'first', lg).map((r) => r.teamId));
  return (w.season.predictions ?? []).map((p) => {
    let hits = 0;
    let off = 0;
    for (const lg of [0, 1] as const) p.order[lg].forEach((id, i) => { const d = Math.abs(real[lg].indexOf(id) - i); off += d; if (!d) hits++; });
    return { name: p.name, hits, off };
  }).sort((a, b) => a.off - b.off || b.hits - a.hits);
}
