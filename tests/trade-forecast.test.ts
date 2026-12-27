import { describe, expect, it } from 'vitest';
import { overall } from '../src/core/ratings';
import { Rng } from '../src/core/rng';
import { createWorld } from '../src/core/season/advance';
import type { World } from '../src/core/season/types';
import { aiJudge, proposeTrade, rivalReport, tradeBlocked, tradeProblem, tradeValue } from '../src/core/trade';
import { balanceWord, chanceText, emptySearch, Forecaster, searchTrade } from '../src/core/tradeForecast';
import { rosterOf } from '../src/core/transfer';
import type { Player } from '../src/core/types';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: null, interleague: { mode: 'period' as const, games: 18 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });
const make = (seed: number) => { const w = createWorld(seed, cfg(), 2027); w.finance!.balance = 1e7; return w; };
const free = (w: World, id: number) => rosterOf(w, id).filter((p) => !tradeBlocked(w, p));

describe('トレードの見込み', () => {
  it('見込みの割合は、相手の実際の判断とだいたい合う（相手の資金の都合で断られる分も、平均すると合う）', () => {
    const bins = [[0, 0], [0, 0], [0, 0], [0, 0]];
    const money = [0, 0, 0];
    for (const seed of [1, 2]) {
      const w = make(seed);
      const rng = new Rng(seed);
      const fc = new Forecaster(w);
      const mine = free(w, w.userTeamId);
      const ids = (l: Player[], n: number) => rng.shuffle([...l]).slice(0, n).map((p) => p.id);
      for (let i = 0; i < 1500; i++) {
        const teamId = rng.int(2, 12);
        const plan = { teamId, give: ids(mine, rng.int(1, 3)), get: ids(free(w, teamId), rng.int(1, 3)), cash: rng.int(-10, 20) * 1000 };
        const no = aiJudge(w, plan);
        const look = fc.look(plan)!;
        const c = look.terms;
        // 相手の年俸の負担が増えるときは、資金の都合で断られる分だけ見込みを下げる
        if (look.chance < c) { money[0] += look.chance; money[1] += no ? 0 : 1; money[2]++; }
        else if (c > 0) expect(no ?? '').not.toContain('年俸の負担');
        if (no?.includes('年俸の負担')) continue;
        const b = bins[c <= 0.02 ? 0 : c < 0.5 ? 1 : c < 0.98 ? 2 : 3];
        b[0]++;
        if (!no) b[1]++;
      }
    }
    const rate = bins.map(([n, y]) => y / n);
    expect(rate[0]).toBeLessThan(0.02);
    expect(rate[1]).toBeGreaterThan(0.08);
    expect(rate[1]).toBeLessThan(0.42);
    expect(rate[2]).toBeGreaterThan(0.6);
    expect(rate[2]).toBeLessThan(0.93);
    expect(rate[3]).toBeGreaterThan(0.97);
    expect(money[2]).toBeGreaterThan(300);
    // 資金の余裕は年によって変わり、最初の年は余裕がある球団が多い（見込みは数年分の平均なので、少し控えめに出る）
    expect(Math.abs(money[0] - money[1]) / money[2]).toBeLessThan(0.25);
  });

  it('本当の力ではなく、見えている幅から計算する。相手の資金も見込みに出さない', () => {
    const w = make(3);
    const give = free(w, w.userTeamId)[3];
    const get = free(w, 2)[5];
    const plan = { teamId: 2, give: [give.id], get: [get.id], cash: 0 };
    const fc = new Forecaster(w);
    const seen = rivalReport(w, get);
    fc.report = (p) => (p.id === get.id ? seen : rivalReport(w, p));
    const before = fc.look(plan)!;
    // 幅が同じなら、本当の能力だけが変わっても見込みは変わらない
    const a = (get.pitch ?? get.bat) as unknown as Record<string, number>;
    for (const k of Object.keys(a)) a[k] = Math.max(1, a[k] - 1);
    expect(fc.look(plan)!.chance).toBe(before.chance);
    if (w.clubs?.[2]) { w.clubs[2].balance = -1e7; expect(new Forecaster(w).look(plan)!.block).toBeNull(); }
  });

  it('相手の年俸の負担が増えるときは、いくら払えば心配がなくなるかを知らせ、払うと見込みが戻る', () => {
    const w = make(7);
    const give = free(w, w.userTeamId).filter((p) => p.salary > 3000 && p.salary < 20000).sort((a, b) => tradeValue(b) - tradeValue(a))[0];
    const get = free(w, 2).filter((p) => p.salary < 1000).sort((a, b) => tradeValue(a) - tradeValue(b))[0];
    const plan = { teamId: 2, give: [give.id], get: [get.id], cash: 0 };
    const look = new Forecaster(w).look(plan)!;
    expect(look.chance).toBeLessThan(look.terms);
    const need = Math.ceil((give.salary - get.salary) / 1000) * 1000;
    expect(look.notes.join()).toContain(`${need.toLocaleString()}万円払えば`);
    const paid = new Forecaster(w).look({ ...plan, cash: need })!;
    expect(paid.chance).toBe(paid.terms);
  });

  it('金銭を足すほど見込みは上がり、損得は相手に有利へ動く', () => {
    const w = make(4);
    const give = free(w, w.userTeamId).sort((a, b) => tradeValue(b) - tradeValue(a))[12];
    const get = free(w, 3).sort((a, b) => tradeValue(b) - tradeValue(a))[12];
    const fc = new Forecaster(w);
    const list = [-30000, -10000, 0, 10000, 30000].map((cash) => fc.look({ teamId: 3, give: [give.id], get: [get.id], cash })!);
    for (let i = 1; i < list.length; i++) {
      expect(list[i].chance).toBeGreaterThanOrEqual(list[i - 1].chance);
      expect(list[i].share[1]).toBeLessThan(list[i - 1].share[1]);
      expect(list[i].share[0]).toBeLessThanOrEqual(list[i].share[2]);
    }
    expect(balanceWord(0.5)).toBe('ほぼ対等');
    expect([1, 0.72, 0].map(chanceText)).toEqual(['ほぼ確実', '約70%', 'ほぼない']);
  });

  it('断られると見てわかるもの（長い離脱、もう話を聞かない）は、成立しないと出す', () => {
    const w = make(5);
    const give = free(w, w.userTeamId)[0];
    const get = free(w, 2)[0];
    const plan = { teamId: 2, give: [give.id], get: [get.id], cash: 0 };
    give.injury = { name: '右肩の故障', days: 90 } as Player['injury'];
    expect(new Forecaster(w).look(plan)).toMatchObject({ chance: 0, block: expect.stringContaining('離脱が長く') });
    give.injury = undefined;
    const weak = { ...plan, give: [free(w, w.userTeamId).sort((a, b) => tradeValue(a) - tradeValue(b))[0].id], get: [free(w, 2).sort((a, b) => tradeValue(b) - tradeValue(a))[0].id] };
    for (let i = 0; i < 3; i++) expect(proposeTrade(w, weak).ok).toBe(false);
    expect(new Forecaster(w).look(plan)!.block).toContain('話を聞いて');
    expect(new Forecaster(w).look({ ...plan, give: [] })).toBeNull();
  });
});

describe('トレードの候補を探す', () => {
  const w = make(6);
  const fc = new Forecaster(w);
  const none = () => null;
  it('球団を選ばなければ全球団から、名前・ポジション・年齢・年俸・力で絞り込める', () => {
    const all = searchTrade(w, emptySearch(), false, fc, none);
    expect(new Set(all.map((x) => x.p.teamId)).size).toBe(11);
    expect(all.some((x) => x.p.teamId === w.userTeamId)).toBe(false);
    const hit = searchTrade(w, { ...emptySearch(), group: 'SP', maxAge: 25, maxSalary: 5000, minPot: 'B' }, false, fc, none);
    expect(hit.length).toBeGreaterThan(0);
    for (const { p } of hit) {
      expect([p.role, p.age <= 25, p.salary <= 5000]).toEqual(['SP', true, true]);
      const [lo, hi] = rivalReport(w, p).pot;
      expect((lo + hi) / 2).toBeGreaterThanOrEqual(70);
    }
    const one = all[7].p;
    const byName = searchTrade(w, { ...emptySearch(), name: `${one.familyName}${one.givenName}`.slice(0, 3) }, false, fc, none);
    expect(byName.some((x) => x.p.id === one.id)).toBe(true);
    expect(searchTrade(w, { ...emptySearch(), team: 4 }, false, fc, none).every((x) => x.p.teamId === 4)).toBe(true);
    expect(searchTrade(w, { ...emptySearch(), kind: 'foreign' }, false, fc, none).every((x) => x.p.foreign)).toBe(true);
  });

  it('今の「出す選手」で見込みのある選手だけに絞り、見込みの高い順に並べられる', () => {
    const give = free(w, w.userTeamId).sort((a, b) => overall(b) - overall(a))[4];
    const plan = (p: Player) => ({ teamId: p.teamId!, give: [give.id], get: [p.id], cash: 0 });
    const hit = searchTrade(w, { ...emptySearch(), hope: true, sort: 'chance' }, false, fc, plan);
    expect(hit.length).toBeGreaterThan(0);
    for (let i = 0; i < hit.length; i++) {
      expect(hit[i].look!.chance).toBeGreaterThanOrEqual(0.3);
      expect(tradeProblem(w, plan(hit[i].p))).toBeNull();
      if (i) expect(hit[i].look!.chance).toBeLessThanOrEqual(hit[i - 1].look!.chance);
    }
    const gain = searchTrade(w, { ...emptySearch(), hope: true, sort: 'gain' }, false, fc, plan);
    for (let i = 1; i < gain.length; i++) expect(gain[i].look!.share[1]).toBeLessThanOrEqual(gain[i - 1].look!.share[1]);
    expect(gain).toHaveLength(hit.length);
    expect(searchTrade(w, { ...emptySearch(), hope: true }, false, fc, none)).toEqual([]);
  });
});
