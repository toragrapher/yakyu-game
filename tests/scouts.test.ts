import { describe, expect, it } from 'vitest';
import { PREFECTURES } from '../src/config/prefectures';
import { REGIONS, SCOUT_SALARY } from '../src/config/scouts';
import { scoutReport, widthFactor } from '../src/core/draft';
import { annualCosts } from '../src/core/finance';
import { canMoveScouts, regionOf, setScouts } from '../src/core/scouts';
import { advanceDays, createWorld } from '../src/core/season/advance';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: null, interleague: { mode: 'period' as const, games: 18 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });

describe('スカウト配置', () => {
  it('すべての都道府県が、どれか1つの地域に入る', () => {
    for (const p of PREFECTURES) expect(REGIONS.filter((r) => r.prefs.includes(p.name)).length).toBe(1);
  });

  it('増やすと、その地域の候補の幅が狭まる。1か月に1回だけ変えられる', () => {
    const w = createWorld(1, cfg(), 2027);
    const p = w.draft!.candidates.find((c) => regionOf(c.birthPref) === 'kanto')!;
    const size = () => scoutReport(w.draft!, p, widthFactor(w, p)).abilities.reduce((s, a) => s + a.range[1] - a.range[0], 0);
    const before = size();
    const plan = { ...w.club!.scouts!, kanto: 3 };
    expect(setScouts(w, plan, 0)).not.toBeNull();
    expect(setScouts(w, plan, 1e9)).toBeNull();
    expect(size()).toBeLessThan(before);
    expect(canMoveScouts(w)).toBe(false);
    expect(setScouts(w, plan, 1e9)).not.toBeNull();
    advanceDays(w, 12);
    expect(canMoveScouts(w)).toBe(true);
    expect(setScouts(w, { ...plan, kanto: 9 }, 1e9)).not.toBeNull();
  });

  it('年度の終わりに減らしても、それまでの年俸は払う', () => {
    const w = createWorld(2, cfg(), 2027);
    advanceDays(w, 99999);
    const cost = () => annualCosts(w).find((x) => x.label === 'スカウトの年俸')!.amount;
    expect(cost()).toBe(3 * SCOUT_SALARY);
    w.club!.scouts!.kanto = 0;
    expect(cost()).toBe(3 * SCOUT_SALARY);
  });
});
