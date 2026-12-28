import { describe, expect, it } from 'vitest';
import { FOUNDING_SUPPORT, STADIUM_COST } from '../src/config/budget';
import { FACILITIES, FACILITY_MAX, RUNNING_COST, UPGRADE_COST } from '../src/config/facilities';
import { BASE_MOVE, BASE_RANGE, GAME_COST_MAX, INITIAL_LIGHT_FANS, NEW_CLUB_FANS } from '../src/config/gate';
import { STAR_OVERALL, TRADE_CASH_FREE, TRADE_CASH_SHARE, TRADE_POINTS_PER_OKU } from '../src/config/trade';
import { stadiumRent } from '../src/core/ballpark';
import { facilityLevel, noteFacilityDay, upgradeFacility } from '../src/core/facilities';
import { autoPick, chooseMethod, finishFounding, startFounding } from '../src/core/founding';
import { computeGate, yearEndFans } from '../src/core/gate';
import { overall } from '../src/core/ratings';
import { foundingSupport, revenueItems } from '../src/core/revenue';
import { Rng } from '../src/core/rng';
import { createWorld } from '../src/core/season/advance';
import type { World } from '../src/core/season/types';
import { aiJudge, cashValue, corePlayers, isBigName, isKeyPlayer, offseasonTradeOffers, salePrice, tradeBlocked } from '../src/core/trade';
import { rosterOf } from '../src/core/transfer';
import { upgradeWorld } from '../src/core/upgrade';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: 60, interleague: { mode: 'none' as const, games: 0 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });
const founded = (): World => {
  const f = startFounding(11, 2027, cfg(), 0, {
    name: '湘南シーガルズ', shortName: '湘南', homePref: '神奈川県',
    stadium: { name: '湘南スタジアム', size: 'normal', fence: 'normal', terrace: false, dome: false, turf: 'natural', seaside: true },
    logo: { shape: 'shield', motif: 'wave', text: 'S', main: '#0b3d91', sub: '#f2a900' }, colorMain: '#0b3d91', colorSub: '#f2a900',
  });
  chooseMethod(f, 'expansion');
  autoPick(f);
  return finishFounding(f);
};

describe('新しい球団のファンとお金', () => {
  it('自球団だけ約15万人から始まり、設立から数年だけ支援金が入る', () => {
    const w = founded();
    const me = w.fans![w.userTeamId];
    expect([me.core, me.light, me.base]).toEqual([NEW_CLUB_FANS.core, NEW_CLUB_FANS.light, NEW_CLUB_FANS.light]);
    for (const t of w.teams) if (t.id !== w.userTeamId) expect(w.fans![t.id].core + w.fans![t.id].light).toBeGreaterThan(300000);
    const got: (number | undefined)[] = [];
    for (let y = 0; y < FOUNDING_SUPPORT.length + 1; y++) {
      w.offseason = null;
      w.season.year = 2027 + y;
      got.push(foundingSupport(w)?.amount);
      expect(revenueItems(w).some((x) => x.label.includes('設立支援金'))).toBe(y < FOUNDING_SUPPORT.length);
    }
    expect(got).toEqual([...FOUNDING_SUPPORT, undefined]);
    // ほかの球団と、前の版のセーブには入らない
    w.season.year = 2027;
    expect(revenueItems(w, 2).some((x) => x.label.includes('設立支援金'))).toBe(false);
    delete w.revenue!.founded;
    expect(foundingSupport(w)).toBeNull();
  });

  it('ファンの少ない球団は、試合運営コストと球場運営費が安い。平均より多くても増えない', () => {
    const w = createWorld(3, cfg(), 2027);
    const cost = (core: number, light: number) => { w.fans![1] = { core, light }; return [computeGate(w, new Rng(1), 1, 2, '2027-06-05').cost, stadiumRent(w, 1)]; };
    const small = cost(30000, 120000);
    const big = cost(400000, 2000000);
    expect(small[0]).toBeLessThan(GAME_COST_MAX * 0.75);
    expect(small[1]).toBeLessThan(STADIUM_COST * 0.4);
    expect(big).toEqual([GAME_COST_MAX, STADIUM_COST]);
  });

  it('人気の土台は、その年の人気へ少しずつ動き、下限と上限を超えない。記録のないセーブは平均から始まる', () => {
    const w = createWorld(4, cfg(), 2027);
    w.fans![1] = { core: 100000, light: 440000, base: 340000 };
    w.fans![2] = { core: 30000, light: 120000, base: 120000 };
    w.fans![3] = { core: 200000, light: 2000000, base: 450000 };
    w.fans![4] = { core: 100000, light: INITIAL_LIGHT_FANS };
    yearEndFans(w);
    expect(w.fans![1].base).toBe(340000 + 100000 * BASE_MOVE);
    expect(w.fans![2].base).toBe(BASE_RANGE[0]);
    expect(w.fans![2].light).toBeLessThan(BASE_RANGE[0]);
    expect(w.fans![2].light).toBeGreaterThan(120000);
    expect(w.fans![3].base).toBe(BASE_RANGE[1]);
    expect(w.fans![4].base).toBe(INITIAL_LIGHT_FANS);
  });
});

describe('金銭トレード', () => {
  const PT = TRADE_POINTS_PER_OKU;
  it('金銭は、相手が出す選手の価値の一部までしか数えない。受け取る金銭はそのまま', () => {
    expect(cashValue(5000, 20)).toBeCloseTo(PT / 2);
    expect(cashValue(30000, 20)).toBe(TRADE_CASH_FREE);
    expect(cashValue(30000, 600)).toBe(600 * TRADE_CASH_SHARE);
    expect(cashValue(30000, 20, true)).toBe(20 * TRADE_CASH_SHARE);
    expect(cashValue(-10000, 600)).toBe(-PT);
  });

  it('控えの選手と金銭だけでは、力のある選手を獲れない。理由も伝える', () => {
    const w = createWorld(5, cfg(), 2027);
    const free = (id: number) => rosterOf(w, id).filter((p) => !tradeBlocked(w, p) && !p.injury && !p.foreign).sort((a, b) => overall(b) - overall(a));
    const junk = free(w.userTeamId).at(-1)!;
    const all = w.teams.filter((t) => t.id !== w.userTeamId).flatMap((t) => free(t.id)).filter((p) => overall(p) >= 72);
    expect(all.length).toBeGreaterThan(20);
    const why = all.map((p) => aiJudge(w, { teamId: p.teamId!, give: [junk.id], get: [p.id], cash: 30000 }));
    expect(why.filter((x) => x === null).length).toBeLessThan(all.length * 0.05);
    expect(why.some((x) => x?.includes('金銭だけでは'))).toBe(true);
  });

  // 300回を一度に行うと、公開のときの遅い機械で時間切れになるので、同じ世界の続きとして100回ずつに分ける
  describe('主力を金銭だけで譲る話は、めったに来ない。来るのは控えで、力に見合った額になる', () => {
    const w = createWorld(6, cfg(), 2027);
    const others = w.teams.filter((t) => t.id !== w.userTeamId);
    const list = others.flatMap((t) => rosterOf(w, t.id)).filter((p) => !p.foreign && overall(p) >= 60);
    w.offseason = { year: 2027, phase: 'roster', contracts: {}, forSale: list.map((p) => p.id) } as unknown as World['offseason'];
    const rng = new Rng(8);
    let any = 0;
    let big = 0;
    it('主力は目玉の選手として扱う', () => { for (const p of corePlayers(w, 2)) expect(isBigName(w, p)).toBe(true); });
    for (const part of [1, 2, 3]) it(`金銭は力に見合った額（100回ずつ・${part}/3）`, () => { for (let i = 0; i < 100; i++) {
      offseasonTradeOffers(w, rng);
      const o = w.trade!.offers.find((x) => x.sale);
      if (!o) continue;
      any++;
      const p = w.players.find((x) => x.id === o.get[0])!;
      expect(o.cash).toBe(salePrice(p));
      if (isKeyPlayer(w, p)) big++;
      if (overall(p) >= STAR_OVERALL + 5) expect(o.cash).toBeGreaterThan(20000);
    } });
    it('300回のうち、話が来る回数と、主力が出る回数', () => {
      expect(any).toBeGreaterThan(45);
      expect(any).toBeLessThan(110);
      expect(big).toBeLessThan(16);
    });
  });
});

describe('施設の10段階', () => {
  it('どの表も10段階あり、工事費と運用費は上がるほど高い', () => {
    expect(UPGRADE_COST).toHaveLength(FACILITY_MAX - 1);
    expect(RUNNING_COST).toHaveLength(FACILITY_MAX);
    for (const t of [UPGRADE_COST, RUNNING_COST]) t.forEach((x, i) => { if (i) expect(x).toBeGreaterThan(t[i - 1]); });
    for (const f of FACILITIES) { expect(f.effect).toHaveLength(FACILITY_MAX); expect(new Set(f.effect).size).toBe(FACILITY_MAX); }
    const w = createWorld(7, cfg(), 2027);
    w.finance!.balance = 1e8;
    for (let i = 1; i < FACILITY_MAX; i++) expect(upgradeFacility(w, 'medical')).toBeNull();
    expect(facilityLevel(w, 'medical')).toBe(10);
    expect(upgradeFacility(w, 'medical')).toContain('最高');
  });

  it('5段階だったころのセーブは、全球団を1回だけ読み替える（Lv5→Lv9、年の途中の平均も同じ効果）', () => {
    const w = createWorld(8, cfg(), 2027);
    delete w.facilityScale;
    w.club!.facilities.batting = 5;
    w.clubs![2].facilities.farm = 3;
    for (let i = 0; i < 10; i++) noteFacilityDay(w);
    upgradeWorld(w);
    upgradeWorld(w);
    expect(w.club!.facilities.batting).toBe(9);
    expect(w.club!.facilities.pitching).toBe(1);
    expect(w.club!.facilityAcc.sum.batting / w.club!.facilityAcc.days).toBe(9);
    expect(w.clubs![2].facilities.farm).toBe(5);
  });
});
