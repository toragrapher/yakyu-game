import { PAIR_MIN, SEASON_END, SEASON_FIRST, MAX_SLOTS } from '../src/config/league';
import { describe, expect, it } from 'vitest';
import { generateAiTeams } from '../src/core/generate/team';
import { NameRegistry } from '../src/core/names';
import { Rng } from '../src/core/rng';
import { interleaguePer, layoutSlots, pairOptions, seasonDates, seasonPlan } from '../src/core/schedule/plan';
import { makeSchedule, splitIntoCards, teamSchedule } from '../src/core/schedule/schedule';
import { advanceDays, createWorld } from '../src/core/season/advance';
import { startPostseason } from '../src/core/season/postseason';
import { seasonScale } from '../src/core/season/scale';
import { assignDivisions } from '../src/core/season/divisions';
import { upgradeWorld } from '../src/core/upgrade';
import type { LeagueConfig, Schedule, Team } from '../src/core/types';

type Mode = LeagueConfig['interleague']['mode'];
function config(a: number, b: number, mode: Mode, per: 0 | 3 | 6 = 3, wild = false): LeagueConfig {
  return { teamCounts: [a, b], games: null, interleague: { mode, games: 18, per: mode === 'none' ? 0 : per }, dh: [true, true], postseason: { teams: [3, 3], advantage: true, ...(wild ? { format: 'wild' as const } : {}) } };
}
const make = (c: LeagueConfig, year: number, seed: number): { s: Schedule; teams: Team[] } => {
  const rng = new Rng(seed);
  const { teams } = generateAiTeams(rng, new NameRegistry(), c.teamCounts);
  return { s: makeSchedule(rng, teams, c, year, assignDivisions(teams, c)), teams };
};

/** 日程が決まりを守っているか */
function check(c: LeagueConfig, year: number, seed: number): void {
  const { s, teams } = make(c, year, seed);
  const plan = seasonPlan(c);
  const label = JSON.stringify([c.teamCounts, c.pair, c.interleague, c.postseason.format, year]);
  expect(s.days[0].date >= `${year}-${SEASON_FIRST}`, label).toBe(true);
  expect(s.days.at(-1)!.date <= `${year}-${SEASON_END}`, label).toBe(true);
  expect(s.days.at(-1)!.date >= `${year}-09-24`, label).toBe(true);
  expect(s.games).toBe(plan.games);
  expect(s.days.length).toBeLessThanOrEqual(MAX_SLOTS * 3);
  for (const d of s.allstar ?? []) expect(s.days.some((x) => x.date === d)).toBe(false);
  expect(s.days.some((d) => new Date(`${d.date}T00:00:00Z`).getUTCDay() === 1), label).toBe(false); // 月曜
  for (const t of teams) {
    const ts = teamSchedule(s, t.id);
    expect(ts.length, label).toBe(plan.games); // 両リーグとも同じ試合数
    expect(new Set(ts.map((x) => x.date)).size).toBe(ts.length); // 同じ日に2試合なし
    // ホームとビジターの差は1カードまで（両リーグの試合数をそろえるために奇数のカードを足したときだけ、2カードまで）
    expect(Math.abs(ts.filter((x) => x.home).length * 2 - ts.length), label).toBeLessThanOrEqual(plan.more[t.league] % 2 ? 6 : 3);
    const vs = new Map<number, [number, number]>();
    for (const x of ts) { const v = vs.get(x.opponent) ?? [0, 0]; v[x.home ? 0 : 1]++; vs.set(x.opponent, v); }
    for (const o of teams) {
      if (o.id === t.id) continue;
      const [h, a] = vs.get(o.id) ?? [0, 0];
      if (o.league !== t.league) expect(h + a, label).toBe(plan.per);
      else {
        expect(h + a, label).toBeGreaterThanOrEqual(plan.pair);
        if (!plan.division[t.league] && !plan.more[t.league]) { expect(h).toBe(plan.pair / 2); expect(a).toBe(h); }
      }
    }
    // 3連戦ごとに相手が替わる
    for (let i = 3; i < ts.length; i += 3) expect(ts[i].opponent, label).not.toBe(ts[i - 1].opponent);
  }
}

describe('日程', () => {
  it('カードは1〜3試合に分かれる', () => {
    expect(splitIntoCards(25)).toEqual([3, 3, 3, 3, 3, 3, 3, 2, 2]);
    expect(splitIntoCards(4)).toEqual([2, 2]);
    expect(splitIntoCards(3)).toEqual([3]);
  });

  for (let a = 4; a <= 12; a++) it(`${a}球団と4〜12球団：どの設定でも3〜9月に収まり、試合数・ホームの数・相手の並びの決まりを守る`, () => {
    let n = a;
    for (let b = 4; b <= 12; b++) for (const mode of ['period', 'spread'] as const) for (const per of [0, 3, 6] as const) {
      n++;
      const c = config(a, b, mode, per, n % 2 === 0);
      const o = pairOptions(c);
      expect(o.length).toBeGreaterThan(0);
      // いちばん多い数・いちばん少ない数・選ばないとき、を順に試す
      if (n % 3 === 0) c.pair = o.at(-1)!;
      if (n % 3 === 1) c.pair = o[0];
      check(c, 2026 + (n % 12), n);
    }
  }, 30000);

  it('どの年でも、いちばん多い枠の数まで3〜9月に入る', () => {
    for (let y = 2026; y < 2110; y++) {
      const { starts } = layoutSlots(y, MAX_SLOTS);
      expect(starts).toHaveLength(MAX_SLOTS);
      expect(starts[0].toISOString().slice(5, 10) >= SEASON_FIRST).toBe(true);
    }
    // 余裕のある年は、3月の最終金曜日に始まる
    expect(seasonDates(config(6, 6, 'period'), 2027)).toEqual({ from: '2027-03-26', to: '2027-09-30' });
  });

  it('試合数の計算：1カードの試合数×相手の数＋交流戦', () => {
    expect(seasonPlan(config(6, 6, 'period'))).toMatchObject({ games: 138, more: [0, 0] });
    expect(seasonPlan({ ...config(12, 12, 'period'), pair: 12 }).games).toBe(168);
    // 球団数が違うときは、試合の少ないリーグが、同じリーグの相手との試合を増やしてそろえる（6球団は 18×5＋3×8＝114、8球団は 18×7＋3×6＝144）
    expect(seasonPlan({ ...config(6, 8, 'period'), pair: 18 })).toMatchObject({ games: 144, more: [10, 0] });
    // 前の版の設定（1球団あたりの目安）からの読み替え
    const old = config(6, 6, 'period');
    delete old.interleague.per;
    expect(interleaguePer(old)).toBe(3);
    expect(interleaguePer({ ...old, interleague: { mode: 'period', games: 36 } })).toBe(6);
    expect(interleaguePer({ ...old, interleague: { mode: 'none', games: 18 } })).toBe(0);
  });

  it('1カードは18試合から6試合きざみ。18試合が入らないときだけ、12試合と6試合が選べる', () => {
    expect(pairOptions(config(6, 6, 'period'))).toEqual([18, 24, 30]);
    expect(pairOptions(config(10, 10, 'none'))).toEqual([18]);
    expect(pairOptions(config(12, 12, 'period'))).toEqual([6, 12]);
    for (let a = 4; a <= 12; a++) for (let b = 4; b <= 12; b++) for (const per of [0, 3, 6] as const) {
      const o = pairOptions(config(a, b, 'period', per));
      expect(o.every((g) => g >= PAIR_MIN) || o.every((g) => g < PAIR_MIN)).toBe(true);
    }
    // 選んだ数が入らなくなったら、入る中でいちばん多い数にする
    expect(seasonPlan({ ...config(6, 6, 'period', 6), pair: 30 }).pair).toBe(24);
  });

  it('交流戦が片方の球場だけのときは、ホームとビジターが毎年入れ替わる', () => {
    const c = config(6, 8, 'period');
    const homes = (y: number) => new Set(make(c, y, y).s.days.flatMap((d) => d.games.filter((g) => g.interleague).map((g) => `${g.homeId}-${g.awayId}`)));
    const [a, b] = [homes(2027), homes(2028)];
    expect(a.size).toBe(48);
    for (const k of a) expect(b.has(k.split('-').reverse().join('-'))).toBe(true);
  });

  it('期間集中型なら、交流戦の期間中はリーグ戦をしない。分散型なら、交流戦が1年に散らばる', () => {
    const span = (mode: Mode) => {
      const { s } = make(config(6, 6, mode), 2027, 5);
      const at = s.days.map((d, i) => (d.games.some((g) => g.interleague) ? i : -1)).filter((i) => i >= 0);
      return { s, from: at[0], to: at.at(-1)! };
    };
    const p = span('period');
    for (let i = p.from; i <= p.to; i++) for (const g of p.s.days[i].games) expect(g.interleague).toBe(true);
    const q = span('spread');
    expect(q.to - q.from).toBeGreaterThan(q.s.days.length * 0.7);
  });

  it('試合数を直接決めたとき（検証用）は、その試合数（または一番近い値）になる', () => {
    expect(make({ ...config(6, 6, 'period'), games: 120 }, 2027, 2).s.games).toBe(120);
    expect(Math.abs(make({ ...config(6, 6, 'none'), games: 101 }, 2027, 2).s.games - 101)).toBeLessThanOrEqual(2);
  });

  it('同じ乱数なら同じ日程になる', () => {
    expect(JSON.stringify(make(config(7, 6, 'period'), 2027, 9).s)).toBe(JSON.stringify(make(config(7, 6, 'period'), 2027, 9).s));
  });

  it('試合の少ない年は、標準の試合数に合わせてならす。試合数を直接決めていたセーブは、次の開幕から近い数になる', () => {
    const few = createWorld(3, { ...config(6, 6, 'none'), pair: 18 }, 2027);
    expect(few.season.schedule.games).toBe(90);
    expect(seasonScale(few)).toBeCloseTo(143 / 90);
    const old = createWorld(3, { ...config(6, 6, 'period'), games: 140 }, 2027);
    expect(seasonScale(old)).toBe(1);
    upgradeWorld(old);
    expect(old.config.games).toBeNull();
    expect(old.config.pair).toBe(24);
  });

  it('9月に終わり、9月の月間MVPを決めてから、10月にポストシーズンが始まる', () => {
    const w = createWorld(8, { ...config(4, 4, 'none'), pair: 18 }, 2027);
    advanceDays(w, 999);
    expect(w.season.finished).toBe(true);
    expect(new Set(w.season.monthly!.map((m) => m.month))).toEqual(new Set([4, 5, 6, 7, 8, 9]));
    const ps = startPostseason(w);
    expect(ps.series.every((x) => (x as unknown as { startDate: string }).startDate >= '2027-10-02')).toBe(true);
  });
});
