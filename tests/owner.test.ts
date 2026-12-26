import { describe, expect, it } from 'vitest';
import { SUPPORT_TRUST_LOSS, TRUST_START } from '../src/config/owner';
import { batOf, packBat } from '../src/core/career';
import { monthlyMvp } from '../src/core/monthly';
import { aiSupport, allBonus, goalBonus, goalProgress, judgeOwner, setOwnerGoals, supportAmount, takeSupport, trustFactor } from '../src/core/owner';
import { checkPredictions, makePredictions, predictedRank } from '../src/core/predict';
import '../src/core/offseason/offseason';
import { advanceDay, advanceDays, createWorld, currentDate } from '../src/core/season/advance';
import { closeYear } from '../src/core/offseason/offseason';
import { runPostseason } from '../src/core/season/postseason';
import { standingsTable } from '../src/core/season/standings';
import type { World } from '../src/core/season/types';
import { emptyBat, emptySeason } from '../src/core/season/stats';
import { markStops, setStop, stopReasons } from '../src/core/stops';
import { upgradeWorld } from '../src/core/upgrade';
import { completeFirstYear, playDraft } from './helpers';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: 60, interleague: { mode: 'none' as const, games: 0 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });
const world = (seed: number) => { const w = createWorld(seed, cfg(), 2027, 1); makePredictions(w); setOwnerGoals(w); return w; };

describe('オーナーの目標', () => {
  it('開幕で決まり、順位の目標が必ず入り、最下位は目標にしない。最初の年は2つ', () => {
    for (let s = 1; s <= 12; s++) {
      const w = world(s);
      const g = w.owner!.goals;
      expect(g).toHaveLength(2);
      expect(g[0].kind).toBe('rank');
      expect(g[0].target).toBeGreaterThanOrEqual(1);
      expect(g[0].target).toBeLessThanOrEqual(5);
      expect(w.owner!.trust).toBe(TRUST_START);
      // 他球団にも同じ決め方の目標がある
      expect(Object.values(w.clubs!).every((c) => c.owner!.goals.length === 2)).toBe(true);
    }
  });

  it('達成した分だけ予算と信頼が増え、外すと信頼だけが下がる', () => {
    const w = world(3);
    advanceDays(w, 999);
    const o = w.owner!;
    const rank = standingsTable(w, 'first', w.teams[0].league).findIndex((r) => r.teamId === 1) + 1;
    const run = (target: number, fans: number) => {
      const x = JSON.parse(JSON.stringify(w)) as World;
      x.owner!.goals = [{ kind: 'rank', target }, { kind: 'fans', target: fans }];
      const before = x.finance!.balance;
      judgeOwner(x);
      return { money: x.finance!.balance - before, trust: x.owner!.trust, last: x.owner!.last! };
    };
    const good = run(rank, 0);
    expect(good.money).toBe(goalBonus({ kind: 'rank', target: 1 }, o.trust) + goalBonus({ kind: 'fans', target: 1 }, o.trust) + allBonus(o.trust));
    expect(good.trust).toBeGreaterThan(o.trust);
    const bad = run(0, 1e9);
    expect(bad.money).toBe(0);
    expect(bad.trust).toBeLessThan(o.trust);
    expect(bad.last.results.every((r) => !r.ok)).toBe(true);
    expect(trustFactor(90)).toBeGreaterThan(trustFactor(10));
  });

  it('年度を締めると判定され、結果が残り、歴史に予想の順位が残る', () => {
    const w = world(4);
    advanceDays(w, 999); runPostseason(w); playDraft(w, 2, 0); closeYear(w);
    expect(w.owner!.last!.year).toBe(2027);
    expect(w.owner!.goals).toEqual([]);
    expect(w.history!.at(-1)!.predicted).toBe(predictedRank(w, 1));
    expect(Object.values(w.clubs!).every((c) => c.owner!.last!.year === 2027)).toBe(true);
    // 他球団の支援は、来年の見込みで判定する（資金のある球団は受けない）
    for (const c of Object.values(w.clubs!)) if (c.owner!.support) expect(c.owner!.support.year).toBe(2028);
  });

  it('若手の目標は、25歳以下で一軍に多く出た選手だけを数える', () => {
    const w = world(5);
    const g = { kind: 'youth' as const, target: 1 };
    expect(goalProgress(w, 1, g).now).toBe(0);
    const p = w.players.find((x) => x.teamId === 1 && !x.pitch && !x.foreign && x.contract === 'roster')!;
    p.age = 23;
    w.season.stats.first[p.id] = { ...emptySeason(), bat: { ...emptyBat(), pa: 250 } };
    expect(goalProgress(w, 1, g)).toEqual({ now: 1, ok: true });
    p.age = 28;
    expect(goalProgress(w, 1, g).ok).toBe(false);
  });
});

describe('オーナーの緊急支援', () => {
  it('資金が足りないときだけ頼め、額は信頼で決まり、信頼が大きく下がる。1年に1回まで', () => {
    const run = (trust: number) => { const w = world(11); w.owner!.trust = trust; w.finance!.balance = 5000; return w; };
    const rich = world(11);
    rich.finance!.balance = 900000;
    rich.season.dayIndex = 1;
    expect(takeSupport(rich)).toContain('足りている');
    const [a, b] = [run(80), run(30)];
    expect([takeSupport(a), takeSupport(b)]).toEqual([null, null]);
    expect(a.finance!.balance - 5000).toBe(supportAmount(80));
    expect(a.finance!.balance).toBeGreaterThan(b.finance!.balance);
    expect(a.owner!.trust).toBe(80 - SUPPORT_TRUST_LOSS);
    expect(b.owner!.trust).toBe(0);
    a.finance!.balance = 0;
    expect(takeSupport(a)).toContain('1年に1回');
    // 信頼がなくても、最低限の額は出る
    const c = run(0);
    expect(takeSupport(c)).toBeNull();
    expect(c.finance!.balance - 5000).toBe(supportAmount(0));
  });

  it('シーズン中の支援は、残高の目標には数えない。他球団も同じ条件で受ける', () => {
    const w = world(12);
    w.finance!.balance = 5000;
    const g = { kind: 'profit' as const, target: 20000 };
    takeSupport(w);
    expect(w.finance!.balance).toBeGreaterThan(20000);
    expect(goalProgress(w, 1, g)).toEqual({ now: 5000, ok: false });
    const c = w.clubs![2];
    c.balance = 0;
    const trust = c.owner!.trust;
    aiSupport(w);
    expect(c.balance).toBe(supportAmount(trust));
    expect(c.owner!.trust).toBe(trust - SUPPORT_TRUST_LOSS);
    expect(w.season.news.filter((n) => n.text.includes('緊急支援'))).toHaveLength(1);
  });
});

describe('年俸の支払い', () => {
  it('その月の最後の試合が終わった時点で、末日の日付で払う。10月分まで7回', () => {
    const w = createWorld(13, { ...cfg(), games: null }, 2027, 1);
    const paid = () => w.season.news.filter((n) => n.text.startsWith('【お金】')).map((n) => n.date);
    const days = w.season.schedule.days;
    const last = days.filter((d) => d.date.startsWith('2027-04')).length + days.filter((d) => d.date < '2027-04-01').length;
    advanceDays(w, last - 1);
    expect(paid()).toEqual([]);
    const before = w.finance!.ledger.find((x) => x.label.startsWith('選手の年俸'));
    expect(before).toBeUndefined();
    advanceDays(w, 1);
    expect(currentDate(w) >= '2027-05-01').toBe(true);
    expect(paid()).toEqual(['2027-04-30']);
    advanceDays(w, 999); runPostseason(w); playDraft(w, 2, 0); closeYear(w);
    expect(paid().sort()).toEqual(['2027-04-30', '2027-05-31', '2027-06-30', '2027-07-31', '2027-08-31', '2027-09-30', '2027-10-31']);
    expect(w.season.paidMonths).toBe(7);
  });
});

describe('順位予想', () => {
  it('同じ世界なら同じ予想で、試合の乱数を動かさず、でたらめより当たる', () => {
    let off = 0;
    let n = 0;
    for (let s = 1; s <= 16; s++) {
      const w = createWorld(s, cfg(), 2027, 1);
      delete w.season.predictions;
      const state = w.rngState;
      makePredictions(w);
      expect(w.rngState).toBe(state);
      const first = JSON.stringify(w.season.predictions);
      makePredictions(w);
      expect(JSON.stringify(w.season.predictions)).toBe(first);
      for (const p of w.season.predictions!) for (const lg of [0, 1] as const) expect(new Set(p.order[lg]).size).toBe(6);
      advanceDays(w, 999);
      for (const c of checkPredictions(w)) { off += c.off; n++; }
    }
    // でたらめに並べると、12球団のずれの合計は平均で約23（60試合の短い年なので、差は小さめ。60の世界で測ると平均20.8）
    expect(off / n).toBeLessThan(22.5);
  });
});

describe('月間MVP', () => {
  it('その月だけの成績で、リーグごとに野手と投手を1人ずつ選ぶ', () => {
    const w = world(7);
    while (!w.season.monthly?.length) advanceDay(w);
    const list = w.season.monthly!;
    expect(list.map((x) => `${x.league}${x.kind}`).sort()).toEqual(['0B', '0P', '1B', '1P']);
    expect(list[0].month).toBe(4);
    const p = w.players.find((x) => x.id === list[0].playerId)!;
    expect(p.mvps).toEqual([{ y: 2027, m: 4 }]);
    // 次の月は、前の月までの分を引いた成績で選ぶ
    const hero = w.players.find((x) => x.teamId === 1 && !x.pitch && w.season.stats.first[x.id]?.bat.pa > 20)!;
    const b = w.season.stats.first[hero.id].bat;
    const was = batOf(packBat(b));
    Object.assign(b, { pa: was.pa + 80, ab: was.ab + 78, h: was.h + 60, hr: was.hr + 30 });
    w.season.monthly = [];
    const news = w.season.news.length;
    monthlyMvp(w, '2027-06-01');
    const win = w.season.monthly.find((x) => x.playerId === hero.id)!;
    expect(win.month).toBe(5);
    expect(win.line).toContain('30本');
    expect(w.season.news.length).toBeGreaterThan(news);
    expect(w.moments!.some((x) => x.kind === 'mvp' && x.playerId === hero.id)).toBe(true);
  });
});

describe('止まる出来事', () => {
  it('選んだ出来事だけで止まる', () => {
    const w = world(8);
    const p = w.players.find((x) => x.teamId === 1 && !x.retired)!;
    let m = markStops(w);
    p.injury = { name: '肉離れ', days: 60 };
    expect(stopReasons(w, m)).toEqual([]);
    setStop(w, 'injury', true);
    expect(stopReasons(w, m)[0]).toContain('故障');
    m = markStops(w);
    expect(stopReasons(w, m)).toEqual([]);
    p.injury = undefined;
    m = markStops(w);
    p.injury = { name: '打撲', days: 5 };
    expect(stopReasons(w, m)).toEqual([]);
    setStop(w, 'slump', true);
    (w.season.streak ??= {})[1] = -5;
    m = markStops(w);
    w.season.streak![1] = -6;
    expect(stopReasons(w, m)).toEqual(['6連敗しています']);
    expect(stopReasons(w, markStops(w))).toEqual([]);
  });
});

describe('前の版のセーブ', () => {
  it('シーズンの前半なら、その場で目標と予想が決まり、後半なら翌年からになる', () => {
    const w = createWorld(9, cfg(), 2027, 1, true);
    completeFirstYear(w);
    const strip = (x: World) => { delete x.owner; delete x.pundits; delete x.season.predictions; for (const c of Object.values(x.clubs!)) delete c.owner; return x; };
    advanceDays(w, 10);
    const early = upgradeWorld(strip(JSON.parse(JSON.stringify(w))));
    expect(early.owner!.goals.length).toBeGreaterThan(0);
    advanceDays(w, 30);
    const late = upgradeWorld(strip(JSON.parse(JSON.stringify(w))));
    expect(late.owner).toBeUndefined();
    advanceDays(late, 999); runPostseason(late); playDraft(late, 2, 0);
    expect(() => closeYear(late)).not.toThrow();
  });
});
