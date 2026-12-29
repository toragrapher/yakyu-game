import { describe, expect, it } from 'vitest';
import { advanceDays, createWorld } from '../src/core/season/advance';
import { activeSeries, clinched, nextGameDate, runPostseason, startPostseason } from '../src/core/season/postseason';
import { advancePostseasonDay } from '../src/core/season/postseason';
import { daysBetween } from '../src/core/season/dates';
import { postWeek } from '../src/core/season/week';
import type { Series } from '../src/core/season/types';
import { standingsTable } from '../src/core/season/standings';
import type { LeagueConfig } from '../src/core/types';

const cfg = (teams: [number, number], advantage: boolean): LeagueConfig => ({
  teamCounts: [7, 6], games: null, interleague: { mode: 'period', games: 18 }, dh: [true, false], postseason: { teams, advantage },
});

describe('ポストシーズン', () => {
  it('引き分けを含めて、残りがどうなっても勝ち抜けが変わらなければ、そこで決まる', () => {
    const sr = (wins: [number, number], games: number, maxGames = 6): Series => ({ key: 'L0', name: '', teams: [1, 2], wins, advantage: 1, winsNeeded: 4, maxGames, games: Array(games).fill({ winnerId: null }), winnerId: null }) as unknown as Series;
    // 上位が3勝1敗（1勝は先行分）、1引き分けで残り2試合：下位は最大3勝で、並べば上位の勝ち抜け
    expect(clinched(sr([3, 1], 4))).toBe(0);
    expect(clinched(sr([3, 2], 4))).toBeNull();
    expect(clinched(sr([2, 3], 5))).toBeNull();
    expect(clinched(sr([1, 3], 5))).toBe(1);
    expect(clinched(sr([1, 1], 2, 3))).toBeNull();
    expect(clinched(sr([1, 0], 2, 3))).toBe(0);
  });

  it('球場が替わるときだけ1日空き、日程の表示どおりに進み、契約更改の前に終わる', () => {
    for (const seed of [31, 32, 33]) {
      const w = createWorld(seed, { ...cfg([3, 3], true), teamCounts: [6, 6] }, 2027);
      advanceDays(w, 99999);
      startPostseason(w);
      w.userTeamId = w.season.postseason!.seeds[0][0];
      while (!w.season.postseason!.finished) {
        const mine = activeSeries(w).find((x) => x.teams.includes(w.userTeamId));
        const plan = mine ? postWeek(w, mine).find((d) => d.kind === 'game')!.date : null;
        if (mine) expect(plan).toBe(nextGameDate(w, mine));
        const n = mine?.games.length;
        advancePostseasonDay(w);
        if (mine && mine.games.length > n!) expect(mine.games.at(-1)!.date).toBe(plan);
      }
      for (const s of w.season.postseason!.series) for (let i = 1; i < s.games.length; i++) {
        const [a, b] = [s.games[i - 1], s.games[i]];
        expect(daysBetween(a.date, b.date)).toBe(a.homeId === b.homeId ? 1 : 2);
      }
      expect(w.season.postseason!.date < '2027-11-05').toBe(true);
    }
  });

  for (const [teams, adv] of [[[3, 3], true], [[1, 2], true], [[6, 6], false], [[2, 4], false]] as [[number, number], boolean][]) {
    it(`進出 ${teams.join('・')}球団、アドバンテージ${adv ? 'あり' : 'なし'}：日本一が決まり、勝ち上がりのルールどおり`, () => {
      const w = createWorld(31, cfg(teams, adv), 2027);
      advanceDays(w, 99999);
      runPostseason(w);
      const ps = w.season.postseason!;
      expect(ps.finished).toBe(true);
      expect(ps.championId).not.toBeNull();
      for (const lg of [0, 1] as const) {
        // 進出球団は順位表の上位
        const top = standingsTable(w, 'first', lg).slice(0, teams[lg]).map((r) => r.teamId);
        expect(ps.seeds[lg]).toEqual(top);
        expect(ps.series.filter((s) => s.key === (lg === 0 ? 'L0' : 'L1')).length).toBe(teams[lg] - 1);
        expect(ps.seeds[lg]).toContain(ps.leagueWinners[lg]);
      }
      const c = ps.series.find((s) => s.key === 'C')!;
      expect([...c.teams].sort()).toEqual([ps.leagueWinners[0], ps.leagueWinners[1]].sort());
      expect(c.winnerId).toBe(ps.championId);
      for (const s of ps.series) {
        expect(s.winnerId).not.toBeNull();
        const wi = s.teams.indexOf(s.winnerId!);
        // 勝者は必要な勝ち数に達しているか、試合数の上限で勝ち越している（引き分けがあるとき）。並んでいれば上位が勝ち抜ける
        expect(s.wins[wi] >= s.winsNeeded || (s.key !== 'C' && clinched(s) === wi) || (s.games.length >= s.maxGames && s.wins[wi] > s.wins[1 - wi])).toBe(true);
        expect(s.games.length).toBeLessThanOrEqual(Math.max(s.maxGames, s.key === 'C' ? 12 : s.maxGames));
        // 1位と戦う段階でアドバンテージがあれば、上位に1勝
        const isFinal = s.key !== 'C' && ps.seeds[s.key === 'L0' ? 0 : 1][0] === s.teams[0];
        expect(s.advantage).toBe(isFinal && adv ? 1 : 0);
        // 試合の勝敗と勝ち数が合う
        const won = [0, 1].map((i) => s.games.filter((g) => g.winnerId === s.teams[i]).length);
        expect(won[0] + s.advantage).toBe(s.wins[0]);
        expect(won[1]).toBe(s.wins[1]);
      }
    });
  }

  it('同じシードなら同じ結果になる', () => {
    const run = () => {
      const w = createWorld(41, cfg([3, 3], true), 2027);
      advanceDays(w, 99999);
      startPostseason(w);
      runPostseason(w);
      return JSON.stringify(w.season.postseason);
    };
    expect(run()).toBe(run());
  });
});
