import { describe, expect, it } from 'vitest';
import { FIRST_TEAM_SIZE } from '../src/config/league';
import { injure, healInjuries } from '../src/core/injury';
import { swapSlots, openLocker } from '../src/core/locker';
import { Rng } from '../src/core/rng';
import { advanceDay, advanceDays, createWorld } from '../src/core/season/advance';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: null, interleague: { mode: 'period' as const, games: 18 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });

describe('故障', () => {
  it('1シーズンの故障は、1球団あたり数人〜20人ほど。一軍の人数は保たれる', () => {
    const w = createWorld(1, cfg(), 2027);
    let started = 0;
    const seen = new Set<number>();
    while (!w.season.finished) {
      advanceDay(w);
      for (const p of w.players) {
        if (p.injury && !seen.has(p.id)) { seen.add(p.id); started++; }
        if (!p.injury) seen.delete(p.id);
      }
    }
    const per = started / w.teams.length;
    expect(per).toBeGreaterThan(4);
    expect(per).toBeLessThan(20);
    for (const t of w.teams) expect(w.season.firstTeam[t.id].length).toBe(FIRST_TEAM_SIZE);
  });

  it('故障した一軍の選手は試合に出ず、代わりの選手が登録される', () => {
    const w = createWorld(2, cfg(), 2027);
    advanceDays(w, 10);
    const id = w.season.firstTeam[w.userTeamId].find((x) => w.players.find((p) => p.id === x)!.mainPos === 'C')!;
    const p = w.players.find((x) => x.id === id)!;
    injure(w, new Rng(1), p, '2027-04-10');
    p.injury!.days = 60;
    const g = w.season.stats.first[id]?.bat.g ?? 0;
    advanceDays(w, 10);
    const reg = w.season.firstTeam[w.userTeamId];
    expect(reg.includes(id)).toBe(false);
    expect(reg.length).toBe(FIRST_TEAM_SIZE);
    expect(reg.filter((x) => w.players.find((q) => q.id === x)!.mainPos === 'C').length).toBeGreaterThanOrEqual(2);
    expect(w.season.stats.first[id]?.bat.g ?? 0).toBe(g);
    // ロッカーで一軍に戻そうとしても断られる
    const L = openLocker(w);
    expect(swapSlots(w, L, { k: 'farm', id }, { k: 'area', name: 'bench' }, '2027-05-01')).toContain('故障');
    healInjuries(w, 100, '2027-08-01');
    expect(p.injury).toBeUndefined();
  });
});
