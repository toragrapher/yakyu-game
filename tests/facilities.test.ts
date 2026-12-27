import { describe, expect, it } from 'vitest';
import { INITIAL_FUNDS, STADIUM_COST } from '../src/config/budget';
import { RUNNING_COST, UPGRADE_COST } from '../src/config/facilities';
import { downgradeFacility, facilityCost, facilityGrowth, facilityLevel, noteFacilityDay, upgradeFacility } from '../src/core/facilities';
import { revenueTotal } from '../src/core/revenue';
import { annualCosts, availableFunds, expectedIncome, payMonthlySalary, payroll, remainingPayroll } from '../src/core/finance';
import { advanceDays, createWorld } from '../src/core/season/advance';
import { upgradeWorld } from '../src/core/upgrade';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: null, interleague: { mode: 'period' as const, games: 18 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });

describe('お金の土台', () => {
  it('初期資金は15億円。使える資金は見込みの収入を数え、残高を超えない', () => {
    const w = createWorld(1, cfg(), 2027);
    expect(INITIAL_FUNDS).toBe(150000);
    expect(w.finance!.balance).toBe(INITIAL_FUNDS);
    expect(expectedIncome(w)).toBeGreaterThan(0);
    expect(availableFunds(w)).toBeLessThanOrEqual(w.finance!.balance);
  });

  it('見込みの収入は、実際のホームゲームの黒字と大きく離れない', () => {
    const w = createWorld(2, cfg(), 2027);
    // スポンサーの基本額は必ず入るので、ホームゲームの分だけを比べる
    const guess = expectedIncome(w) - revenueTotal(w);
    advanceDays(w, 99999);
    const g = w.season.gate![w.userTeamId];
    const real = g.ticket + g.goods - g.cost;
    expect(guess / real).toBeGreaterThan(0.75);
    expect(guess / real).toBeLessThan(1.3);
    // 全試合が終われば、残りの見込みはスポンサーの基本額だけ
    expect(expectedIncome(w)).toBe(revenueTotal(w));
  });

  it('月払いになる前のセーブ：過ぎた月の分をまとめて払い、途中で出た選手の分も年度末に払う', () => {
    const w = createWorld(3, cfg(), 2027);
    advanceDays(w, 75);
    const full = payroll(w);
    const before = w.finance!.balance;
    const paid = w.season.paidMonths!;
    expect(paid).toBeGreaterThan(0);
    // 前の版の形にする（年俸をまだ1円も払っていない）
    for (const k of ['paidMonths', 'months', 'gameMoney', 'payFrom'] as const) delete w.season[k];
    w.season.leftPay = 1000;
    expect(Math.abs(remainingPayroll(w) - full - 1000)).toBeLessThanOrEqual(1);
    payMonthlySalary(w, w.season.schedule.days[w.season.dayIndex].date);
    expect(Math.abs(before - w.finance!.balance - (full * paid) / 7)).toBeLessThanOrEqual(paid);
  });

  it('古いセーブの途中の年は、球場運営費を残りの試合の分だけ払う', () => {
    const w = createWorld(4, cfg(), 2027);
    advanceDays(w, 80);
    delete w.club;
    upgradeWorld(w);
    expect(w.club).toBeTruthy();
    const c = annualCosts(w).find((x) => x.label === '球場運営費')!.amount;
    expect(c).toBeGreaterThan(0);
    expect(c).toBeLessThan(STADIUM_COST * 0.7);
  });
});

describe('球団施設', () => {
  it('上げると工事費を払い、運用費が増える。足りなければ上げられない', () => {
    const w = createWorld(5, cfg(), 2027);
    w.finance!.balance = 1000000;
    const bal = w.finance!.balance;
    const cost = facilityCost(w);
    expect(upgradeFacility(w, 'batting')).toBeNull();
    expect(w.finance!.balance).toBe(bal - UPGRADE_COST[0]);
    expect(facilityCost(w) - cost).toBe(RUNNING_COST[1] - RUNNING_COST[0]);
    w.finance!.balance = 0;
    expect(upgradeFacility(w, 'batting')).not.toBeNull();
    expect(downgradeFacility(w, 'batting')).toBeNull();
    expect(facilityLevel(w, 'batting')).toBe(1);
    expect(downgradeFacility(w, 'batting')).not.toBeNull();
  });

  it('成長には年平均のレベルが効く（締める直前に上げても、ほとんど変わらない）', () => {
    const w = createWorld(6, cfg(), 2027);
    const p = w.players.find((x) => x.teamId === w.userTeamId && x.mainPos !== 'P' && x.age > 25)!;
    for (let i = 0; i < 99; i++) noteFacilityDay(w);
    w.club!.facilities.batting = 9;
    noteFacilityDay(w);
    expect(facilityGrowth(w, p)).toBeLessThan(1.02);
    for (let i = 0; i < 1000; i++) noteFacilityDay(w);
    expect(facilityGrowth(w, p)).toBeGreaterThan(1.2);
    // ほかの球団には効かない
    const other = w.players.find((x) => x.teamId !== w.userTeamId)!;
    expect(facilityGrowth(w, other)).toBe(1);
  });
});
