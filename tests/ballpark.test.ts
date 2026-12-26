import { describe, expect, it } from 'vitest';
import { FRESH_WORK, GOURMET, NEW_PARK, SEAT_WORK, VISION } from '../src/config/ballpark';
import { STADIUM_COST } from '../src/config/budget';
import { SEATS } from '../src/config/gate';
import { PREFECTURES } from '../src/config/prefectures';
import { aiPark, hrFactor, loanPaid, openParks, orderPark, orderWork, parkLight, parkOf, parkProfile, parkUpkeep, planCost, seatsOf, stadiumRent, workOptions, type ParkPlan } from '../src/core/ballpark';
import { annualCosts } from '../src/core/finance';
import { computeGate, estimateParkGain } from '../src/core/gate';
import { Rng } from '../src/core/rng';
import { advanceDays, createWorld } from '../src/core/season/advance';
import type { World } from '../src/core/season/types';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: 60, interleague: { mode: 'none' as const, games: 0 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });
/** オフの状態（2027年を終えたところ）で、お金に余裕がある世界 */
const world = (seed: number) => {
  const w = createWorld(seed, cfg(), 2027, 1);
  w.offseason = { year: 2027, contracts: {} } as unknown as World['offseason'];
  w.finance!.balance = 5000000;
  w.fans![1] = { core: 400000, light: 2000000 };
  return w;
};
const mine = (w: World) => w.teams.find((t) => t.id === 1)!;
/** 次の年の開幕を迎える */
const open = (w: World, year: number) => { w.offseason = null; w.season.year = year; openParks(w); };
const cap = (w: World, k: string) => seatsOf(w, 1).find((s) => s.key === k)!.capacity;
const PLAN: ParkPlan = { name: '試験スタジアム', site: 'bay', scale: 'grand', size: 'large', fence: 'high', turf: 'natural', terrace: false, dome: false };

describe('球場の改修', () => {
  it('頼めるのはオフだけ。工事費をその場で払い、小さな工事は次の開幕、座席と屋根はその次の年に終わる', () => {
    const w = world(1);
    const st = mine(w).stadium;
    Object.assign(st, { terrace: false, dome: false, fence: 'normal', turf: 'natural' });
    const before = w.finance!.balance;
    expect(orderWork(w, 'terrace')).toBeNull();
    expect(orderWork(w, 'fence', 'high')).toBeNull();
    expect(orderWork(w, 'seat', 'S')).toBeNull();
    expect(orderWork(w, 'roof')).toBeNull();
    expect(orderWork(w, 'seat', 'S')).toBe('工事中です');
    expect(w.finance!.balance).toBeLessThan(before);
    expect(st.terrace).toBe(false);
    open(w, 2028);
    expect([st.terrace, st.fence, st.dome, cap(w, 'S')]).toEqual([true, 'high', false, SEATS[0].capacity]);
    expect(orderWork(w, 'vision')).toContain('開幕までの間だけ');
    // シーズン中に見る一覧は、次のオフに頼んだときの年を出す
    expect(workOptions(w).find((x) => x.key === 'vision')!.done).toBe(2029);
    expect(parkUpkeep(w, 1)).toBe(0);
    open(w, 2029);
    expect([st.dome, cap(w, 'S')]).toEqual([true, SEATS[0].capacity + SEAT_WORK.S.add]);
    expect(parkUpkeep(w, 1)).toBeGreaterThan(SEAT_WORK.S.upkeep);
    expect(annualCosts(w).some((x) => x.label === '球場の改修の維持費')).toBe(true);
    expect(parkLight(w, 1)).toBeCloseTo(1 + FRESH_WORK);
    open(w, 2030);
    expect(parkLight(w, 1)).toBe(1);
  });

  it('お金が足りなければ頼めず、上限を超えて増やせない', () => {
    const w = world(2);
    w.finance!.balance = 1000;
    expect(orderWork(w, 'vision')).toContain('足りません');
    w.finance!.balance = 5000000;
    (w.parks ??= {})[1] = { seats: { OV: SEAT_WORK.OV.max }, vision: VISION.max, works: [] };
    expect(orderWork(w, 'seat', 'OV')).toContain('増やせません');
    expect(orderWork(w, 'vision')).toContain('最大');
  });

  it('満員になる席を増やすと観客が増え、空いている席なら変わらない。見込みも同じ向きになる', () => {
    const run = (light: number, seats: number) => {
      const w = world(3);
      w.fans![1] = { core: 120000, light };
      (w.parks ??= {})[1] = { seats: { A: seats }, vision: 0, works: [] };
      return { n: computeGate(w, new Rng(1), 1, 2, '2027-06-05').attendance, gain: estimateParkGain(w, 1, { A: 1500 }) };
    };
    expect(run(2000000, 2).n).toBeGreaterThan(run(2000000, 0).n);
    expect(run(200000, 2).n).toBe(run(200000, 0).n);
    expect(run(2000000, 0).gain).toBeGreaterThan(0);
    expect(run(200000, 0).gain).toBe(0);
  });
});

describe('新球場', () => {
  it('頭金を払って着工し、2シーズン後に移る。分割払いは決めた回数で終わる', () => {
    const w = world(4);
    const old = mine(w).stadium.name;
    const c = planCost(PLAN);
    const before = w.finance!.balance;
    expect(orderPark(w, { ...PLAN, name: ' ' })).toContain('球場名');
    expect(orderPark(w, PLAN)).toBeNull();
    expect(before - w.finance!.balance).toBe(c.down);
    expect(c.down + c.yearly * NEW_PARK.years).toBeGreaterThan(c.total);
    expect(orderPark(w, PLAN)).toContain('もう');
    expect(workOptions(w).filter((x) => x.key === 'seat').every((x) => x.why)).toBe(true);
    expect(annualCosts(w).find((x) => x.label === '新球場の分割払い')?.amount).toBe(c.yearly);
    open(w, 2028);
    open(w, 2029);
    expect(mine(w).stadium.name).toBe(old);
    open(w, 2030);
    expect(mine(w).stadium).toMatchObject({ name: '試験スタジアム', size: 'large', seaside: true });
    expect(cap(w, 'A')).toBe(13000);
    // 席が増えた分は高くなるが、1席あたりは安くなる
    expect(stadiumRent(w, 1)).toBeLessThan(STADIUM_COST * 1.3);
    expect(parkLight(w, 1)).toBeCloseTo(1 + 0.05 + NEW_PARK.fresh[0]);
    expect(w.moments!.at(-1)!.kind).toBe('park');
    for (let i = 0; i < NEW_PARK.years; i++) { expect(parkOf(w)!.loan).toBeDefined(); loanPaid(w, 1); }
    expect(parkOf(w)!.loan).toBeUndefined();
  });
});

describe('球場の特色と、本塁打の出やすさ', () => {
  it('狭くて低い球場ほど出やすく、平均は1。特色は同じ球場ならいつも同じ', () => {
    const w = world(5);
    const vs = w.teams.map((t) => hrFactor(w, t));
    expect(vs.reduce((a, b) => a + b, 0) / vs.length).toBeCloseTo(1);
    const t = mine(w);
    const at = (x: Partial<typeof t.stadium>) => parkProfile(w, { ...t, stadium: { ...t.stadium, dome: true, ...x } });
    const small = at({ size: 'small', fence: 'low', terrace: true });
    const large = at({ size: 'large', fence: 'high', terrace: false });
    expect(small.hr).toBeGreaterThan(large.hr);
    expect(small.wing).toBeLessThan(large.wing);
    expect(small.fence).toBeLessThan(large.fence);
    expect(parkProfile(w, t)).toEqual(parkProfile(w, t));
    for (const p of PREFECTURES) expect(GOURMET[p.name]).toBeTruthy();
  });

  it('球場ごとの実績は、一軍の試合の数だけたまる', () => {
    const w = createWorld(6, cfg(), 2027, 1);
    advanceDays(w, 20);
    const g = Object.values(w.season.parkStats!).reduce((a, x) => a + x.g, 0);
    const played = Object.values(w.season.standings.first).reduce((a, x) => a + x.w + x.l + x.t, 0) / 2;
    expect(g).toBe(played);
  });
});

describe('他球団の球場', () => {
  it('売り切れが多く資金がある球団だけが増設し、広さやフェンスは変えない', () => {
    const w = world(7);
    w.season.schedule.games = 143;
    const shape = JSON.stringify(w.teams.map((t) => t.stadium));
    const gain = (id: number) => (add: object, light: number) => estimateParkGain(w, id, add, light);
    w.fans![1] = { core: 120000, light: 400000 };
    w.clubs![3].balance = 3000000;
    w.fans![3] = { core: 50000, light: 100000 };
    aiPark(w, 3, 30000, gain(3));
    w.clubs![2].balance = 3000000;
    w.fans![2] = { core: 400000, light: 2000000 };
    aiPark(w, 2, 30000, gain(2));
    expect(parkOf(w, 2)!.works.length).toBeGreaterThan(0);
    expect(parkOf(w, 3)).toBeUndefined();
    const news = w.season.news.length;
    open(w, 2029);
    expect(Object.keys(parkOf(w, 2)!.seats).length).toBeGreaterThan(0);
    expect(w.season.news.length).toBe(news);
    expect(JSON.stringify(w.teams.map((t) => t.stadium))).toBe(shape);
  });
});
