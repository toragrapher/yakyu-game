import { describe, expect, it } from 'vitest';
import { SUPPORT_TRUST_LOSS } from '../src/config/owner';
import { bClassStreak, deficitForecast, judgeTenure, tenureRecord } from '../src/core/gameover';
import { supportAmount } from '../src/core/owner';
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
    expect(w.tenure).toEqual({ warnings: [], fired: null });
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

  it('赤字で年度を終えると、緊急支援で埋まれば続けられ、埋まらなければ解任', () => {
    const run = (balance: number, trust = 50, used = false) => {
      const w = world([1], balance);
      w.owner = { year: 2027, trust, goals: [], ...(used ? { support: { year: 2027, amount: 1, inSeason: true } } : {}) };
      judgeTenure(w);
      return w;
    };
    expect(run(0).tenure).toEqual({ warnings: [], fired: null });
    // 信頼50なら7億円まで埋まる。信頼は下がり、残高は0以上に戻る
    const saved = run(-60000);
    expect(saved.tenure!.fired).toBeNull();
    expect(saved.tenure!.warnings[0]).toContain('緊急支援');
    expect(saved.finance!.balance).toBe(supportAmount(50) - 60000);
    expect(saved.owner!.trust).toBe(50 - SUPPORT_TRUST_LOSS);
    // 信頼が薄いと、同じ赤字でも埋まらない。その年の支援を使い終えていても同じ
    expect(run(-60000, 10).tenure!.fired).toContain('赤字');
    // 目標の判定で信頼が下がった後でも、額は締める前の信頼で決まる
    const w = world([1], -60000);
    w.owner = { year: 2027, trust: 20, goals: [], last: { year: 2027, results: [], bonus: 0, trust: [50, 20] } };
    judgeTenure(w);
    expect(w.tenure!.fired).toBeNull();
    expect(w.finance!.balance).toBe(supportAmount(50) - 60000);
    expect(run(-100, 90, true).tenure!.fired).toContain('受け終えて');
  });

  it('シーズン中は、年度末が赤字になりそうなときだけ見込みを出す', () => {
    const w = world([], 0);
    w.owner = { year: 2027, trust: 50, goals: [] };
    w.finance!.balance = 9_000_000;
    expect(deficitForecast(w)).toBeNull();
    w.finance!.balance = -900_000;
    expect(deficitForecast(w)!.balance).toBeLessThan(0);
    expect(deficitForecast(w)!.support).toBe(supportAmount(50));
  });

  it('在任中の成績をまとめる', () => {
    expect(tenureRecord(world([1, 4, 2]))).toMatchObject({ years: 3, w: 180, l: 240, t: 9, best: 1, aClass: 2, champion: 1 });
  });
});
