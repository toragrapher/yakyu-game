import { describe, expect, it } from 'vitest';
import { MIN_SALARY_ROSTER } from '../src/config/budget';
import { CONTRACT } from '../src/config/contract';
import { refreshForeignPool } from '../src/core/foreign';
import { wishOf, wishView } from '../src/core/negotiation';
import { computeWish, maxRaise } from '../src/core/offseason/contract';
import { emptyBat, emptySeason } from '../src/core/season/stats';
import { Rng } from '../src/core/rng';
import { createWorld } from '../src/core/season/advance';
import type { World } from '../src/core/season/types';
import { stepMoney, stepOf } from '../src/ui/moneyInput';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: 60, interleague: { mode: 'none' as const, games: 0 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });

describe('年俸の上がり方', () => {
  it('今の年俸が高い選手ほど、1年で上がる幅の上限が小さい。間の額はなめらかにつながる', () => {
    const at = [440, 1000, 2000, 3000, 5000, 10000, 15000, 30000, 60000].map(maxRaise);
    at.forEach((x, i) => { if (i) expect(x).toBeLessThanOrEqual(at[i - 1]); });
    expect(maxRaise(10000)).toBeCloseTo(1.45);
    expect(maxRaise(10001)).toBeCloseTo(maxRaise(10000), 3);
    expect(at.at(-1)).toBe(1.25);
  });

  it('大活躍した主力でも、希望額は上限までしか上がらない', () => {
    const w = createWorld(3, cfg(), 2027);
    const p = w.players.find((x) => x.teamId === w.userTeamId && x.mainPos !== 'P' && !x.foreign)!;
    for (const k of ['contact', 'power', 'speed', 'defense'] as const) p.bat[k] = 95;
    p.proYears = 8;
    w.season.stats.first[p.id] = { ...emptySeason(), bat: { ...emptyBat(), g: 140, pa: 600, ab: 540, h: 200, hr: 45 } };
    for (const now of [500, 3000, 12000, 30000]) {
      p.salary = now;
      const wish = computeWish(w, p);
      expect(wish).toBeGreaterThan(now);
      expect(wish).toBeLessThanOrEqual(now * maxRaise(now) + CONTRACT.wishMaxAdd + 10);
    }
  });
});

describe('金額の上げ下げのボタン', () => {
  it('額が大きいほど大きく動き、きりのよい額にそろい、上げて下げると元に戻る', () => {
    expect([440, 1500, 5000, 12000, 50000].map(stepOf)).toEqual([20, 50, 100, 500, 1000]);
    expect(stepMoney(440, 1)).toBe(460);
    expect(stepMoney(3180, 1)).toBe(3200);
    expect(stepMoney(3180, -1)).toBe(3100);
    for (const v of [440, 980, 1000, 2950, 3000, 9900, 10000, 29500, 30000]) expect(stepMoney(stepMoney(v, 1), -1)).toBe(v);
  });
  it('下限と上限を超えない', () => {
    expect(stepMoney(440, -1, 440)).toBe(440);
    expect(stepMoney(450, -1, 440)).toBe(440);
    expect(stepMoney(995, 1, 0, 1000)).toBe(1000);
  });
});

describe('希望額の表示', () => {
  it('支配下の下限より低い額は、希望の幅に出ない', () => {
    const w = createWorld(5, cfg(), 2027) as World;
    refreshForeignPool(w, new Rng(3));
    const pool = w.players.filter((p) => p.teamId === 2 && !p.foreign).slice(0, 10);
    for (const p of pool) { p.teamId = null; p.salary = MIN_SALARY_ROSTER; }
    w.offseason = { year: 2027, phase: 'roster', date: '2027-12-20', contracts: {}, awards: [], retired: [], released: [] } as unknown as World['offseason'];
    w.tryout = { pool: pool.map((p) => p.id), signed: [] };
    for (const p of pool) {
      const [lo, hi] = wishView(w, p.id).salary;
      expect(lo).toBeGreaterThanOrEqual(MIN_SALARY_ROSTER);
      expect(lo).toBeLessThanOrEqual(wishOf(w, p.id).salary);
      expect(hi).toBeGreaterThanOrEqual(wishOf(w, p.id).salary);
    }
  });
});
