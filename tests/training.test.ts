import { describe, expect, it } from 'vitest';
import { COACH_DEFS, FOCUS_PLAYERS } from '../src/config/coach';
import { Rng } from '../src/core/rng';
import { advanceDays, createWorld } from '../src/core/season/advance';
import { coachCost, coachFactor, fireCoach, growthBoost, hireCoach, monthlyTraining, toggleFocus } from '../src/core/training';
import type { World } from '../src/core/season/types';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: null, interleague: { mode: 'period' as const, games: 18 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });
const total = (w: World, teamId: number) => w.players.filter((p) => p.teamId === teamId).reduce((s, p) => s + Object.values(p.pitch ?? p.bat).reduce((a: number, b: number) => a + b, 0), 0);

describe('コーチと育成', () => {
  it('最初から5人のコーチと候補がいて、替えられるのはストーブリーグだけ', () => {
    const w = createWorld(1, cfg(), 2027);
    expect(Object.keys(w.club!.coaches!).length).toBe(COACH_DEFS.length);
    expect(coachCost(w)).toBeGreaterThan(0);
    const c = w.club!.coachPool![0];
    expect(hireCoach(w, c.id, 1e9)).not.toBeNull();
    w.offseason = { year: 2027, phase: 'roster', awards: [], retired: [], contracts: {}, released: [] };
    expect(hireCoach(w, c.id, 1e9)).toBeNull();
    expect(w.club!.coaches![c.kind]!.id).toBe(c.id);
    expect(fireCoach(w, c.kind)).toBeNull();
    expect(w.club!.coaches![c.kind]).toBeUndefined();
  });

  it('育成力の高いコーチほど伸びやすく、得意な分野はさらに伸びる。ほかの球団はその球団のコーチで決まる', () => {
    const w = createWorld(2, cfg(), 2027);
    const p = w.players.find((x) => x.teamId === w.userTeamId && x.mainPos === 'OF' && x.level === 'first')!;
    w.club!.coaches!.batting = { id: 999, name: '試験 太郎', kind: 'batting', skill: 90, focus: 'power', age: 50, salary: 1 };
    expect(coachFactor(w, p, 'power')).toBeGreaterThan(coachFactor(w, p, 'contact'));
    expect(coachFactor(w, p, 'contact')).toBeGreaterThan(1);
    delete w.club!.coaches!.batting;
    expect(coachFactor(w, p, 'contact')).toBeLessThan(1);
    // 自球団のコーチは、ほかの球団の選手に影響しない
    const other = w.players.find((x) => x.teamId !== w.userTeamId && x.mainPos === 'OF')!;
    const before = growthBoost(w, other, 'power');
    w.club!.coaches!.batting = { id: 999, name: '試験 太郎', kind: 'batting', skill: 90, focus: 'power', age: 50, salary: 1 };
    expect(growthBoost(w, other, 'power')).toBe(before);
  });

  it('月が替わると若手が伸び、能力上限は超えない', () => {
    const w = createWorld(3, cfg(), 2027);
    const before = total(w, w.userTeamId);
    advanceDays(w, 40);
    expect(total(w, w.userTeamId)).toBeGreaterThan(before);
    expect(w.club!.lastMonth).toBeTruthy();
    const over = (p: World['players'][number]) => (p.pitch ? (['velocity', 'control', 'breaking', 'stamina'] as const).some((k) => p.pitch![k] > p.pitchCap![k]) : false);
    const young = w.players.filter((p) => p.age < 21);
    expect(young.some(over)).toBe(false);
  });

  it('強化指定は3人まで。指定した選手はよく伸びる', () => {
    const w = createWorld(4, cfg(), 2027);
    const mine = w.players.filter((p) => p.teamId === w.userTeamId && p.age <= 20);
    for (let i = 0; i < FOCUS_PLAYERS; i++) expect(toggleFocus(w, mine[i].id)).toBeNull();
    expect(toggleFocus(w, mine[FOCUS_PLAYERS].id)).not.toBeNull();
    const k = mine[0].pitch ? 'velocity' : 'power';
    const base = growthBoost(w, mine[0], k);
    for (let m = 0; m < 5; m++) monthlyTraining(w, new Rng(m), `2027-0${m + 4}-01`);
    expect(growthBoost(w, mine[0], k)).toBeGreaterThan(base * 1.25);
    expect(toggleFocus(w, mine[0].id)).toBeNull();
    expect(toggleFocus(w, mine[FOCUS_PLAYERS].id)).toBeNull();
  });
});
