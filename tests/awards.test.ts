import { describe, expect, it } from 'vitest';
import { computeAwards } from '../src/core/offseason/awards';
import { advanceDays, createWorld } from '../src/core/season/advance';
import { emptyBat, emptySeason } from '../src/core/season/stats';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: 60, interleague: { mode: 'none' as const, games: 0 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });

describe('新人王', () => {
  it('助っ人は、来日1年目でどれだけ活躍しても新人王にならない。MVPや本塁打王には選ばれる', () => {
    const w = createWorld(71, cfg(), 2027, 1);
    advanceDays(w, 5);
    const [star, rookie] = w.players.filter((p) => p.teamId === 1 && !p.pitch && p.contract === 'roster');
    for (const p of w.players) p.proYears = Math.max(1, p.proYears);
    Object.assign(star, { foreign: true, proYears: 0 });
    Object.assign(rookie, { foreign: false, proYears: 0 });
    const line = (hr: number) => ({ ...emptySeason(), bat: { ...emptyBat(), g: 60, pa: 260, ab: 230, h: 90, d: 10, hr, rbi: hr * 2, bb: 30 } });
    w.season.stats.first[star.id] = line(40);
    w.season.stats.first[rookie.id] = line(5);
    const lg = w.teams.find((t) => t.id === 1)!.league;
    const who = (title: string) => computeAwards(w).find((a) => a.league === lg && a.title === title)?.playerId;
    expect(who('新人王')).toBe(rookie.id);
    expect([who('MVP'), who('本塁打王')]).toEqual([star.id, star.id]);
    // 新人の日本人選手がいなければ、その年は該当者なし
    rookie.proYears = 1;
    expect(who('新人王')).toBeUndefined();
  });
});
