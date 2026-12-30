import { describe, expect, it } from 'vitest';
import { FACILITIES } from '../src/config/facilities';
import { MARK } from '../src/config/mark';
import { lastRank, markDrop, markEvade, markPower, markWord, markedLevel, titleStreak } from '../src/core/mark';
import { advanceDays, createWorld } from '../src/core/season/advance';
import { makeGameTeam, setMarks } from '../src/core/season/gameTeam';
import { simulateGame } from '../src/core/sim/game';
import { overall } from '../src/core/ratings';
import { Rng } from '../src/core/rng';
import type { LeagueConfig } from '../src/core/types';
import type { World, YearRecord } from '../src/core/season/types';

const cfg = (): LeagueConfig => ({ teamCounts: [4, 4], games: 30, interleague: { mode: 'none', games: 0 }, dh: [true, true], postseason: { teams: [2, 2], advantage: true } });
const LEAGUE = (w: World) => [0, 1].map((lg) => w.teams.filter((t) => t.league === lg).map((t) => t.id));
/** 前の年までの順位（リーグの球団を、並べた順に1位から） */
const past = (w: World, ...tops: number[]): void => {
  w.history = tops.map((id, i) => ({ year: 2020 + i, standings: LEAGUE(w).map((x) => [...x.filter((t) => t === id), ...x.filter((t) => t !== id)]) }) as unknown as YearRecord);
};
const data = (w: World, id: number, lv: number) => { (id === w.userTeamId ? w.club! : w.clubs![id]).facilities.data = lv; };

describe('上位球団へのマーク', () => {
  it('開幕は前年の順位で決まり、連覇が続くほど強い。4位から下はマークされない', () => {
    const w = createWorld(1, cfg(), 2027);
    const [a, b, c, d] = LEAGUE(w)[0];
    past(w, a);
    expect([a, b, c, d].map((t) => lastRank(w, t))).toEqual([1, 2, 3, 4]);
    expect([a, b, c, d].map((t) => markedLevel(w, t))).toEqual([...MARK.rank, 0]);
    past(w, b, a, a, a);
    expect(titleStreak(w, a)).toBe(3);
    expect(markedLevel(w, a)).toBeCloseTo(1 + MARK.perStreak * 2);
    past(w, a, a, a, a, a, a, a, a);
    expect(markedLevel(w, a)).toBeCloseTo(1 + MARK.streakMax);
    expect(markWord(w, a)).toBe('とても強い');
    expect(markWord(w, d)).toBe('');
  });

  it('シーズンが進むほど今年の順位に移る。設立の年は、今年の順位だけ', () => {
    const w = createWorld(2, cfg(), 2027);
    const [a, b, c, d] = LEAGUE(w)[0];
    past(w, a);
    w.season.dayIndex = w.season.schedule.days.length;
    [d, c, b, a].forEach((t, i) => { w.season.standings.first[t] = { w: 20 - i * 3, l: 10 + i * 3, t: 0, rs: 100, ra: 100 }; });
    expect(markedLevel(w, d)).toBeCloseTo(MARK.nowShare);
    expect(markedLevel(w, a)).toBeCloseTo(1 - MARK.nowShare);
    w.history = [];
    expect(markedLevel(w, d)).toBe(1);
    expect(markedLevel(w, a)).toBe(0);
    w.season.dayIndex = 0;
    expect(markedLevel(w, d)).toBe(0);
  });

  it('分析室：Lv1〜5でマークの力が上がり、Lv6〜10でかわす割合が上がる。自球団も他球団も同じ計算', () => {
    const w = createWorld(3, cfg(), 2027);
    for (const id of [w.userTeamId, LEAGUE(w)[0].find((t) => t !== w.userTeamId)!]) {
      const seen = Array.from({ length: 10 }, (_, i) => { data(w, id, i + 1); return [markPower(w, id), markEvade(w, id)]; });
      for (let lv = 2; lv <= 10; lv++) {
        const [[p0, e0], [p1, e1]] = [seen[lv - 2], seen[lv - 1]];
        if (lv <= 5) { expect(p1).toBeGreaterThan(p0); expect(e1).toBe(0); }
        else { expect(p1).toBe(p0); expect(e1).toBeGreaterThan(e0); }
      }
    }
    expect(FACILITIES.find((f) => f.key === 'data')!.effect[9]).toContain('マークをかわす');
  });

  it('マークされた球団だけ、試合の力が落ちる。能力の数字は変わらない', () => {
    const w = createWorld(4, cfg(), 2027);
    const [a, , , d] = LEAGUE(w)[0];
    past(w, a, a);
    data(w, d, 5);
    expect(markDrop(w, a, d)).toBeCloseTo(MARK.points * (1 + MARK.perStreak));
    expect(markDrop(w, d, a)).toBe(0);
    data(w, a, 10);
    expect(markDrop(w, a, d)).toBeLessThan(MARK.points * 0.6);
    data(w, a, 1);
    const make = (id: number) => makeGameTeam(w, w.teams.find((t) => t.id === id)!, 'first', true)!;
    const before = w.players.map(overall);
    const runs = (on: boolean) => {
      let diff = 0;
      for (let i = 0; i < 150; i++) {
        const [x, y] = [make(a), make(d)];
        if (on) setMarks(w, x, y);
        const r = simulateGame(new Rng(i), x, y, { dh: true, month: 6, night: true });
        diff += r.score[0] - r.score[1];
      }
      return diff / 150;
    };
    expect(runs(true)).toBeLessThan(runs(false));
    expect(w.players.map(overall)).toEqual(before);
  });

  it('1年を通して進められる', () => {
    const w = createWorld(5, cfg(), 2027);
    past(w, 1, 1);
    advanceDays(w, 999);
    expect(w.season.finished).toBe(true);
  });
});
