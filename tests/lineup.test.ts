import { describe, expect, it } from 'vitest';
import { FIRST_TEAM_MIN, FIRST_TEAM_SIZE } from '../src/config/league';
import { advanceDay, createWorld } from '../src/core/season/advance';
import { levelPlayers } from '../src/core/season/gameTeam';
import { assignDefense, fitAt, FIT_OK } from '../src/core/sim/lineup';
import type { FieldPos } from '../src/core/types';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: 60, interleague: { mode: 'none' as const, games: 0 }, dh: [true, false] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });

describe('自動の打順と守備', () => {
  it('8つの守備位置が1人ずつ（外野は3人）埋まり、打てる外野手を二塁などに置かない', () => {
    const w = createWorld(1, cfg(), 2027);
    for (const t of w.teams) {
      const fs = levelPlayers(w, t.id, 'first').filter((p) => p.mainPos !== 'P');
      // 外野手だけ、極端に打てるようにしても、内野の適任者を押しのけない
      for (const p of fs.filter((x) => x.mainPos === 'OF')) p.bat = { ...p.bat, contact: 95, power: 95 };
      const d = assignDefense(fs, true);
      expect(d.map((x) => x.pos).sort()).toEqual(['1B', '2B', '3B', 'C', 'DH', 'OF', 'OF', 'OF', 'SS']);
      expect(new Set(d.map((x) => x.player.id)).size).toBe(9);
      for (const x of d) if (x.pos !== 'DH') expect(x.player.posFit[x.pos]).toBeDefined();
    }
  });

  it('適任者がいなければ、ほかの位置の選手で必ず埋める', () => {
    const w = createWorld(2, cfg(), 2027);
    const of = w.players.filter((p) => p.mainPos === 'OF').slice(0, 9);
    expect(assignDefense(of, true).length).toBe(9);
    expect(assignDefense(of.slice(0, 8)).length).toBe(8);
    expect(assignDefense(of.slice(0, 5)).length).toBe(5);
  });

  it('シーズンを通して、適性の低い位置の先発はごくわずか。一軍の人数と守備位置も保つ', () => {
    let bad = 0;
    let n = 0;
    // 1つの世界だけだと、けがの重なりに左右されるので、3つの世界で見る（12の世界で測ると平均0.7%）
    for (const seed of [2, 3, 4]) {
      const w = createWorld(seed, cfg(), 2027);
      while (!w.season.finished) {
        const g = advanceDay(w, true)?.userGame;
        if (!g) continue;
        for (const s of [...g.away.lineup, ...g.home.lineup]) {
          if (s.pos === 'DH' || s.pos === 'P' || s.pos === 'PH') continue;
          n++;
          if (fitAt(s.player, s.pos as FieldPos) < FIT_OK) bad++;
        }
      }
      for (const t of w.teams) {
        const ps = levelPlayers(w, t.id, 'first');
        expect(ps.length).toBe(FIRST_TEAM_SIZE);
        expect(ps.filter((p) => p.mainPos === 'C').length).toBeGreaterThanOrEqual(FIRST_TEAM_MIN.C - 1);
      }
    }
    expect(bad / n).toBeLessThan(0.03);
  });
});
