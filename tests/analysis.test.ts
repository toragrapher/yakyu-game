import { describe, expect, it } from 'vitest';
import { compareLeague, draftBriefing, teamAxes } from '../src/core/analysis';
import { available, ensureDraftCandidates } from '../src/core/draft';
import { createWorld } from '../src/core/season/advance';
import { tradeGroup } from '../src/core/trade';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: 60, interleague: { mode: 'none' as const, games: 0 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });

describe('チーム分析', () => {
  it('リーグ平均は同じリーグの球団の平均で、順位も合う', () => {
    const w = createWorld(1, cfg(), 2027);
    const lg = w.teams.find((t) => t.id === w.userTeamId)!.league;
    const all = w.teams.filter((t) => t.league === lg).map((t) => teamAxes(w, t.id));
    for (const r of compareLeague(w)) {
      expect(r.average).toBeCloseTo(all.reduce((s, a) => s + a[r.key], 0) / 6, 6);
      expect(r.rank).toBe(all.filter((a) => a[r.key] > r.mine).length + 1);
      expect(r.mine).toBeGreaterThan(20);
      expect(r.mine).toBeLessThan(100);
    }
  });

  it('足りないポジションが補強の1番目になり、合う候補を3人挙げる', () => {
    const w = createWorld(2, cfg(), 2027);
    const d = ensureDraftCandidates(w);
    // 捕手を1人だけにする
    const cs = w.players.filter((p) => p.teamId === w.userTeamId && p.mainPos === 'C');
    for (const p of cs.slice(1)) p.teamId = null;
    const b = draftBriefing(w, d);
    expect(b.length).toBe(3);
    expect(b[0].group).toBe('C');
    expect(b[0].reasons.join('')).toContain('1人しかいません');
    const free = new Set(available(d).map((p) => p.id));
    for (const x of b) {
      expect(x.reasons.length).toBeGreaterThan(0);
      expect(x.candidates.length).toBe(3);
      for (const p of x.candidates) {
        expect(tradeGroup(p)).toBe(x.group);
        expect(free.has(p.id)).toBe(true);
      }
    }
  });
});
