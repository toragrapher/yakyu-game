import { describe, expect, it } from 'vitest';
import { bClassStreak, judgeTenure, tenureRecord } from '../src/core/gameover';
import { createWorld } from '../src/core/season/advance';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: 60, interleague: { mode: 'none' as const, games: 0 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });
const world = (ranks: number[], balance = 0) => {
  const w = createWorld(1, cfg(), 2027);
  w.finance!.balance = balance;
  w.history = ranks.map((rank, i) => ({ year: 2027 + i, standings: [[], []], championId: rank === 1 ? w.userTeamId : null, leagueWinners: [null, null], awards: [], user: { w: 60, l: 80, t: 3, rank } }));
  return w;
};

describe('ゲームオーバー（GM解任）', () => {
  it('最初の5年は数えず、Bクラス4年目で警告、5年目で解任', () => {
    let w = world([6, 6, 6, 6, 6, 6, 6, 6]);
    expect(bClassStreak(w)).toBe(3);
    judgeTenure(w);
    expect(w.tenure).toEqual({ warnings: [], debtWarned: false, fired: null });
    w = world([6, 6, 6, 6, 6, 4, 5, 6, 4]);
    judgeTenure(w);
    expect(w.tenure!.fired).toBeNull();
    expect(w.tenure!.warnings.length).toBe(1);
    w = world([6, 6, 6, 6, 6, 4, 5, 6, 4, 4]);
    judgeTenure(w);
    expect(w.tenure!.fired).toContain('5年');
  });

  it('途中でAクラスに入れば、数え直す', () => {
    expect(bClassStreak(world([6, 6, 6, 6, 6, 6, 6, 3, 6, 6]))).toBe(2);
    expect(bClassStreak(world([6, 6, 6, 6, 6, 6, 3]))).toBe(0);
  });

  it('残高が−50億円を下回っても、前の年に警告を受けていなければ解任しない', () => {
    const w = world([1], -600000);
    judgeTenure(w);
    expect(w.tenure!.fired).toBeNull();
    expect(w.tenure!.debtWarned).toBe(true);
    judgeTenure(w);
    expect(w.tenure!.fired).toContain('赤字');
    const v = world([1], -300000);
    judgeTenure(v);
    v.finance!.balance = 1000;
    judgeTenure(v);
    expect(v.tenure).toEqual({ warnings: [], debtWarned: false, fired: null });
  });

  it('在任中の成績をまとめる', () => {
    expect(tenureRecord(world([1, 4, 2]))).toMatchObject({ years: 3, w: 180, l: 240, t: 9, best: 1, aClass: 2, champion: 1 });
  });
});
