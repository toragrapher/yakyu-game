import { describe, expect, it } from 'vitest';
import { FOUNDING_SUPPORT, INITIAL_FUNDS } from '../src/config/budget';
import { EXPANSION_PROTECT } from '../src/config/founding';
import { GROWTH_LAG, GROWTH_LAG_CLEAR, NEW_CLUB_FUNDS, NEW_CLUB_YEARS, TRUST_PER_GOOD_YEAR, WARY_SALARY, WARY_SCORE } from '../src/config/newClub';
import { facilityGrowth, noteFacilityDay } from '../src/core/facilities';
import { refreshForeignPool } from '../src/core/foreign';
import { autoPick, chooseMethod, finishFounding, startFounding } from '../src/core/founding';
import { replyMarks, satisfaction, waryOf, wishOf } from '../src/core/negotiation';
import { growthLag, newness, wariness } from '../src/core/newClub';
import { Rng } from '../src/core/rng';
import { createWorld } from '../src/core/season/advance';
import type { World, YearRecord } from '../src/core/season/types';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: 60, interleague: { mode: 'none' as const, games: 0 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });
/** founded を入れると、その年にできた球団になる */
const world = (seed: number, founded?: number): World => {
  const w = createWorld(seed, cfg(), 2027);
  if (founded != null) w.revenue = { seat: 'mid', club: 'mid', founded };
  refreshForeignPool(w, new Rng(3));
  w.finance!.balance = 5e6;
  return w;
};
const year = (rank: number) => ({ user: { w: 0, l: 0, t: 0, rank } }) as YearRecord;

describe('新しい球団の始まり', () => {
  it('自球団だけ少ない資金から始まり、支援金は年ごとに増えない', () => {
    const f = startFounding(11, 2027, cfg(), 0, {
      name: '湘南シーガルズ', shortName: '湘南', homePref: '神奈川県',
      stadium: { name: '湘南スタジアム', size: 'normal', fence: 'normal', terrace: false, dome: false, turf: 'natural', seaside: true },
      logo: { shape: 'shield', motif: 'wave', text: 'S', main: '#0b3d91', sub: '#f2a900' }, colorMain: '#0b3d91', colorSub: '#f2a900',
    });
    chooseMethod(f, 'expansion');
    // 各球団が守った残りだけが候補になる
    for (const t of f.teams.filter((x) => !x.isUser)) {
      const all = f.players.filter((p) => p.teamId === t.id && p.contract === 'roster').length;
      expect(f.pool.filter((id) => f.players.find((p) => p.id === id)!.teamId === t.id).length).toBe(all - EXPANSION_PROTECT);
    }
    autoPick(f);
    const w = finishFounding(f);
    expect(w.finance!.balance).toBe(NEW_CLUB_FUNDS);
    expect(Object.values(w.clubs!).every((c) => c.balance === INITIAL_FUNDS)).toBe(true);
    expect(newness(w)).toBe(1);
    FOUNDING_SUPPORT.forEach((x, i) => { if (i) expect(x).toBeLessThanOrEqual(FOUNDING_SUPPORT[i - 1]); });
  });

  it('不安は年ごとに和らぎ、上位に入ると早くなくなる。設立の記録がないセーブには効かない', () => {
    const w = world(1, 2027);
    expect(wariness(w)).toBe(1);
    w.season.year = 2029;
    expect(wariness(w)).toBeCloseTo(1 - 2 / NEW_CLUB_YEARS);
    w.history = [year(6), year(3)];
    expect(wariness(w)).toBeCloseTo(1 - 2 / NEW_CLUB_YEARS - TRUST_PER_GOOD_YEAR);
    expect(newness(w)).toBeCloseTo(1 - 2 / NEW_CLUB_YEARS);
    w.season.year = 2027 + NEW_CLUB_YEARS;
    expect(wariness(w)).toBe(0);
    expect(wariness(world(1))).toBe(0);
  });

  it('助っ人は高めの額を求め、希望どおりでも満足しにくい。反応にも理由が出る', () => {
    const old = world(2);
    const fresh = world(2, 2027);
    const id = old.foreign!.candidates[0].id;
    const a = wishOf(old, id);
    const b = wishOf(fresh, id);
    expect(b.salary / a.salary).toBeCloseTo(1 + WARY_SALARY, 2);
    expect([b.years, b.firstTeam, b.priority]).toEqual([a.years, a.firstTeam, a.priority]);
    const t = { salary: 0, years: a.years, bonus: 0, firstTeam: a.firstTeam };
    expect(satisfaction(old, id, { ...t, salary: a.salary }) - satisfaction(fresh, id, { ...t, salary: b.salary })).toBeCloseTo(WARY_SCORE, 5);
    expect(replyMarks(fresh, id, { ...t, salary: b.salary }).some((m) => m.label === '新球団への不安')).toBe(true);
    expect(replyMarks(old, id, { ...t, salary: a.salary }).some((m) => m.label === '新球団への不安')).toBe(false);
    // 交渉の相手でない選手（自球団の選手など）には効かない
    expect(waryOf(fresh, fresh.players.find((p) => p.teamId === fresh.userTeamId)!.id)).toBe(0);
  });

  it('設立したばかりは伸びが小さく、練習場がLv5になればなくなる。他球団には効かない', () => {
    const w = world(3, 2027);
    expect(growthLag(w, 1)).toBe(GROWTH_LAG);
    expect(growthLag(w, 3)).toBeCloseTo(GROWTH_LAG / 2);
    expect(growthLag(w, GROWTH_LAG_CLEAR)).toBe(0);
    expect(growthLag(w, 10)).toBe(0);
    const bat = (id: number) => w.players.find((p) => p.teamId === id && p.mainPos !== 'P' && p.age > 25)!;
    expect(facilityGrowth(w, bat(w.userTeamId))).toBeCloseTo(1 - GROWTH_LAG);
    expect(facilityGrowth(w, bat(2))).toBe(1);
    w.club!.facilities.batting = GROWTH_LAG_CLEAR;
    for (let i = 0; i < 5; i++) noteFacilityDay(w);
    expect(facilityGrowth(w, bat(w.userTeamId))).toBeGreaterThan(1.1);
    expect(facilityGrowth(world(3), bat(w.userTeamId))).toBe(1);
  });
});
