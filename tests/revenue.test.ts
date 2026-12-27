import { describe, expect, it } from 'vitest';
import { SPONSOR_BASE } from '../src/config/budget';
import { AD, EVENTS, EVENT_GAMES, LOCAL, SHARE } from '../src/config/revenue';
import { fameGoods, monthlyFame, refreshFame } from '../src/core/fame';
import { annualCosts } from '../src/core/finance';
import { computeGate } from '../src/core/gate';
import { autoPromo, canPlanMonth, eventDates, eventOn, eventPower, monthlyPromo, setEvent, setLevel } from '../src/core/promo';
import {
  chooseSponsor, chooseTv, currentTv, leagueShare, namingOffers, openRevenue, pendingContracts, revenueItems, revenueTotal, sellNaming, setPrice, sponsorOffers, yearEndRevenue,
} from '../src/core/revenue';
import { parkProfile } from '../src/core/ballpark';
import { Rng } from '../src/core/rng';
import { advanceDays, createWorld } from '../src/core/season/advance';
import type { World } from '../src/core/season/types';
import { GAME_COST_MAX } from '../src/config/gate';
import { transferPlayers } from '../src/core/transfer';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: 60, interleague: { mode: 'none' as const, games: 0 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });
const world = (seed: number) => createWorld(seed, cfg(), 2027, 1);
const off = (w: World) => { w.offseason = { year: 2027, contracts: {} } as unknown as World['offseason']; return w; };
const open = (w: World, year: number) => { w.offseason = null; w.season.year = year; openRevenue(w); };
const sum = (xs: { amount: number }[]) => xs.reduce((a, x) => a + x.amount, 0);

describe('収入の種類', () => {
  it('平均的なファンの球団なら、合計は分ける前の基本額とほぼ同じ。分配金の合計はほぼ0', () => {
    const w = world(1);
    for (const t of w.teams) w.fans![t.id] = { core: 120000, light: 400000 };
    expect(Math.abs(revenueTotal(w, 2) - SPONSOR_BASE)).toBeLessThan(SPONSOR_BASE * 0.02);
    // 自球団は、選ばない「おまかせ」だと少し安く（5%以内）、標準の契約を選べばほぼ同じ
    const auto = revenueTotal(w, 1);
    expect(auto).toBeLessThan(SPONSOR_BASE);
    expect(auto).toBeGreaterThan(SPONSOR_BASE * 0.95);
    off(w);
    chooseTv(w, 'national');
    chooseSponsor(w, 1);
    expect(Math.abs(revenueTotal(w, 1) - SPONSOR_BASE)).toBeLessThan(SPONSOR_BASE * 0.04);
    w.fans![3] = { core: 200000, light: 700000 };
    w.fans![4] = { core: 80000, light: 250000 };
    expect(leagueShare(w, 3)).toBeLessThan(0);
    expect(leagueShare(w, 4)).toBeGreaterThan(0);
    expect(leagueShare(w, 3)).toBeGreaterThanOrEqual(-SHARE.cap);
    expect(Math.abs(w.teams.reduce((a, t) => a + leagueShare(w, t.id), 0))).toBeLessThan(2000);
  });

  it('契約はオフだけ選べて、期間中は変えられない。選ばなければ1年のおまかせになる', () => {
    const w = world(2);
    expect(chooseTv(w, 'local')).toContain('開幕までの間だけ');
    off(w);
    expect(pendingContracts(w)).toEqual(['放映権', 'スポンサー']);
    expect(chooseTv(w, 'national')).toBeNull();
    expect(chooseTv(w, 'net')).toContain('残っています');
    expect(pendingContracts(w)).toEqual(['スポンサー']);
    open(w, 2028);
    expect(w.revenue!.tv).toEqual({ kind: 'national', until: 2030 });
    expect(w.revenue!.sponsor!.until).toBe(2028);
    open(w, 2031);
    expect(w.revenue!.tv).toEqual({ kind: 'auto', until: 2031 });
    expect(currentTv(w)).toBeDefined();
  });

  it('成績連動のスポンサーは、3位以内のときだけ上乗せがある', () => {
    const w = off(world(3));
    expect(sponsorOffers(w)).toEqual(sponsorOffers(w));
    expect(chooseSponsor(w, 2)).toBeNull();
    const [a, b] = [sum(revenueItems(w, 1, 3)), sum(revenueItems(w, 1, 4))];
    expect(a - b).toBe(w.revenue!.sponsor!.bonus);
    expect(a).toBeGreaterThan(b);
  });

  it('命名権を売ると球場名が変わってファンが離れ、契約が終わると元に戻る。球場の広さは変わらない', () => {
    const w = off(world(4));
    const t = w.teams.find((x) => x.id === 1)!;
    const name = t.stadium.name;
    const shape = parkProfile(w, t);
    const fans = w.fans![1].core;
    const o = namingOffers(w)[0];
    expect(sellNaming(w, 0)).toBeNull();
    expect(t.stadium.name).toContain(o.short);
    expect(w.fans![1].core).toBeLessThan(fans);
    expect(parkProfile(w, t)).toEqual(shape);
    expect(revenueItems(w).some((x) => x.label.startsWith('命名権料'))).toBe(true);
    open(w, 2027 + o.years);
    expect(t.stadium.name).toContain(o.short);
    open(w, 2028 + o.years);
    expect(t.stadium.name).toBe(name);
    expect(t.stadium.base).toBeUndefined();
  });

  it('年間シートとファンクラブは、安いほど収入が減ってコア層が増える', () => {
    const run = (v: 'low' | 'high') => { const w = off(world(5)); setPrice(w, 'seat', v); setPrice(w, 'club', v); const r = revenueTotal(w); yearEndRevenue(w); return [r, w.fans![1].core]; };
    const [low, high] = [run('low'), run('high')];
    expect(low[0]).toBeLessThan(high[0]);
    expect(low[1]).toBeGreaterThan(high[1]);
  });
});

describe('ファンづくり', () => {
  it('イベントは月に3試合で、観客が増えて費用がかかる。始まった月は変えられない', () => {
    const w = world(6);
    const days = eventDates(w, 1, 5);
    expect(days).toHaveLength(EVENT_GAMES);
    const before = computeGate(w, new Rng(1), 1, 2, days[0]);
    expect(setEvent(w, 5, 'gift')).toBeNull();
    const after = computeGate(w, new Rng(1), 1, 2, days[0]);
    expect(after.attendance).toBeGreaterThan(before.attendance);
    // 催しの費用に、観客が増えた分の人手が加わる（上限まで）
    const event = Math.round(EVENTS.gift.cost / EVENT_GAMES);
    expect(after.cost - before.cost).toBeGreaterThanOrEqual(event);
    expect(after.cost).toBeLessThanOrEqual(event + GAME_COST_MAX);
    expect(after.event).toBe('gift');
    expect(eventOn(w, 1, '2027-06-05')).toBeNull();
    while (Number(w.season.schedule.days[w.season.dayIndex].date.slice(5, 7)) < 5) advanceDays(w, 1);
    expect(canPlanMonth(w, 5)).toBe(false);
    expect(setEvent(w, 5, null)).toContain('変えられません');
    expect(setLevel(w, 'ad', 1)).toContain('始まる前だけ');
  });

  it('合う月は強く、繰り返しとやりすぎは弱い', () => {
    const e = (events: object) => ({ events, ad: 0, local: 0 });
    expect(eventPower(e({ 7: 'fireworks' }), 7)).toBeGreaterThan(eventPower(e({ 5: 'fireworks' }), 5));
    expect(eventPower(e({ 4: 'gift', 5: 'gift' }), 5)).toBeLessThan(eventPower(e({ 5: 'gift' }), 5));
    const full = e({ 4: 'gift', 5: 'family', 6: 'uniform', 7: 'fireworks', 8: 'local' });
    expect(eventPower(full, 8)).toBeLessThan(eventPower(e({ 8: 'local' }), 8));
  });

  it('広告はライト層、地域活動はコア層を毎月増やし、費用は年度末にかかる', () => {
    const w = world(7);
    w.finance!.balance = 9000000;
    expect(setLevel(w, 'ad', 2)).toBeNull();
    expect(setLevel(w, 'local', 1)).toBeNull();
    const f = { ...w.fans![1] };
    monthlyPromo(w);
    expect([w.fans![1].light - f.light, w.fans![1].core - f.core]).toEqual([AD.light[2], LOCAL.core[1]]);
    const cost = Object.fromEntries(annualCosts(w).map((x) => [x.label, x.amount]));
    expect([cost['広告費'], cost['地域活動費']]).toEqual([AD.cost[2], LOCAL.cost[1]]);
    autoPromo(w);
    expect(Object.keys(w.promos![1].events).length).toBeGreaterThan(0);
  });
});

describe('選手の人気とグッズ', () => {
  it('人気選手を出すと自球団の売上が下がり、相手の売上が上がる', () => {
    const w = world(8);
    refreshFame(w);
    const star = w.players.filter((p) => p.teamId === 1 && !p.retired).sort((a, b) => b.fame! - a.fame!)[0];
    star.fame = 100;
    refreshFame(w);
    const [mine, other] = [fameGoods(w, 1), fameGoods(w, 2)];
    transferPlayers(w, [{ player: star, to: 2 }], '2027-05-01');
    expect(star.fame).toBeLessThan(100);
    expect(fameGoods(w, 1)).toBeLessThan(mine);
    expect(fameGoods(w, 2)).toBeGreaterThan(other);
    monthlyFame(w);
    expect(w.players.filter((p) => p.teamId != null).every((p) => p.fame! >= 0 && p.fame! <= 100)).toBe(true);
  });
});
