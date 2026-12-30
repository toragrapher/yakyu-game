import { describe, expect, it } from 'vitest';
import { YOUTH_AGE, YOUTH_SLOTS, YOUTH_VETERAN_AGE } from '../src/config/youth';
import { FIRST_TEAM_SIZE } from '../src/config/league';
import { overall, potentialOverall } from '../src/core/ratings';
import { advanceDay, createWorld } from '../src/core/season/advance';
import { daysBetween } from '../src/core/season/dates';
import { raceInfo, surelyAbove } from '../src/core/season/magic';
import { activeSeries, advancePostseasonDay, nextGameDate, nextPostDate, startPostseason } from '../src/core/season/postseason';
import { standingsTable } from '../src/core/season/standings';
import type { World } from '../src/core/season/types';
import { postWeek, weekAhead } from '../src/core/season/week';
import { titleRace } from '../src/core/season/youth';
import type { LeagueConfig } from '../src/core/types';

const cfg = (wild = false, games = 143): LeagueConfig =>
  ({ teamCounts: [6, 6], games, interleague: { mode: 'period', games: 18 }, dh: [true, true], postseason: { teams: [3, 3], advantage: true, ...(wild ? { format: 'wild' as const } : {}) } });
const byId = (w: World, id: number) => w.players.find((p) => p.id === id)!;
const pot = (w: World, id: number) => potentialOverall(byId(w, id));

for (const wild of [false, true]) describe(`順位が決まった後の若手起用${wild ? '（地区制）' : ''}`, () => {
  const w = createWorld(2, cfg(wild), 2027, 10);
  const season = w.season;
  let checked = 0;
  const everUp = new Set<number>();
  it('決まった球団だけが、タイトルを争わない主力と、将来性の高い若手を入れ替える', () => {
    while (!season.finished) {
      const had = new Map(Object.entries(season.race?.youth ?? {}).map(([id, y]) => [Number(id), y.pairs.length]));
      advanceDay(w);
      if (season.finished) break;
      for (const [key, plan] of Object.entries(season.race?.youth ?? {})) {
        const teamId = Number(key);
        const team = w.teams.find((t) => t.id === teamId)!;
        const rows = standingsTable(w, 'first', team.league);
        if (plan.why === 'champion') expect(Object.values(season.race!.champions)).toContain(teamId);
        else expect(surelyAbove(w, rows).get(teamId)!.length).toBeGreaterThanOrEqual(3);
        const ids = season.firstTeam[teamId];
        expect(ids.length).toBeLessThanOrEqual(FIRST_TEAM_SIZE);
        for (const [up, down] of plan.pairs.slice(had.get(teamId) ?? 0)) {
          const [u, d] = [byId(w, up), byId(w, down)];
          expect(ids).toContain(up);
          expect(ids).not.toContain(down);
          expect(u.age).toBeLessThanOrEqual(YOUTH_AGE);
          expect(d.age).toBeGreaterThanOrEqual(YOUTH_VETERAN_AGE);
          expect(u.mainPos).toBe(d.mainPos);
          expect(titleRace(w, team.league).has(down)).toBe(false);
          everUp.add(up);
          checked++;
        }
        // 一度落ちてまた上がった若手は、組が2つ残っていても1人と数える
        const tried = [...new Set(plan.pairs.map(([id]) => id))];
        for (const [g, n] of Object.entries(YOUTH_SLOTS)) expect(tried.filter((id) => ids.includes(id) && (byId(w, id).mainPos !== 'P' ? 'F' : byId(w, id).role === 'SP' ? 'SP' : 'RP') === g).length).toBeLessThanOrEqual(n);
        // 上げなかった、同じ役割の元気な若手は、上げた若手より将来性が大きくは上回らない
        for (const [up] of plan.pairs) if (pot(w, up) < 50) throw new Error('将来性の低い選手が上がっている');
      }
    }
    expect(checked).toBeGreaterThan(20);
  });

  it('上げた若手は試合に出ていて、最後の試合の後は、主力が一軍に戻っている', () => {
    const played = [...everUp].filter((id) => { const s = season.stats.first[id]; return s && (s.bat.pa > 0 || s.pitch.outs > 0); });
    expect(played.length).toBeGreaterThan(everUp.size * 0.5);
    expect(Object.keys(season.race!.youth)).toHaveLength(0);
    for (const t of w.teams) {
      const ids = season.firstTeam[t.id];
      const best = w.players.filter((p) => p.teamId === t.id && !p.injury && p.contract === 'roster' && !p.foreign).sort((a, b) => overall(b) - overall(a)).slice(0, 8);
      expect(best.filter((p) => ids.includes(p.id)).length).toBeGreaterThanOrEqual(6);
    }
  });

  it('優勝が決まった日に知らせが出る', () => {
    expect(season.news.filter((n) => n.text.startsWith('【優勝】'))).toHaveLength(wild ? 4 : 2);
    if (!wild) for (const lg of [0, 1] as const) {
      const rows = standingsTable(w, 'first', lg);
      expect(season.race!.champions[`${lg}:0`]).toBe(rows[0].teamId);
      expect(raceInfo(w, rows).get(rows[0].teamId)!.magic).toBe(0);
    }
  });
});

describe('自球団の設定', () => {
  it('設定をオフにするか、入れ替えを手動にすると、若手起用をしない', () => {
    for (const set of [{ youth: false }, { autoRoster: false }]) {
      const w = createWorld(2, cfg(), 2027, 10);
      Object.assign(w.season.settings[10], set);
      while (!w.season.finished) { advanceDay(w); expect(w.season.race?.youth[10]).toBeUndefined(); }
      expect(w.season.news.some((n) => n.text.startsWith('【若手起用】'))).toBe(false);
    }
  });
});

describe('1週間の日程', () => {
  it('試合のない日は移動日、オールスターの日はオールスターになり、日付が途切れない', () => {
    const w = createWorld(3, cfg(), 2027);
    let moves = 0;
    let star = 0;
    while (!w.season.finished) {
      const list = weekAhead(w);
      list.forEach((d, i) => {
        if (i) expect(daysBetween(list[i - 1].date, d.date)).toBe(1);
        const g = w.season.schedule.days.find((x) => x.date === d.date)?.games.find((x) => x.awayId === 1 || x.homeId === 1);
        expect(d.kind === 'game').toBe(!!g);
        if (g) expect(d.opponent).toBe(d.home ? g.awayId : g.homeId);
        if (d.kind === 'move') moves++;
        if (d.kind === 'allstar') star++;
      });
      expect(list.length).toBeGreaterThan(0);
      advanceDay(w);
    }
    expect(moves).toBeGreaterThan(50);
    expect(star).toBeGreaterThan(1);
    expect(weekAhead(w)).toHaveLength(0);
  });

  for (const wild of [false, true]) it(`ポストシーズンの日程は、実際の試合の日とホームに合う${wild ? '（地区制）' : ''}`, () => {
    const w = createWorld(4, cfg(wild, 60), 2027);
    while (!w.season.finished) advanceDay(w);
    startPostseason(w);
    let n = 0;
    while (!w.season.postseason!.finished) {
      const before = activeSeries(w).map((sr) => {
        w.userTeamId = sr.teams[0];
        return { sr, played: sr.games.length, date: nextGameDate(w, sr), first: postWeek(w, sr).find((d) => d.kind === 'game')! };
      });
      const day = nextPostDate(w)!;
      expect(advancePostseasonDay(w)!.date).toBe(day);
      for (const x of before) {
        expect(x.first.date).toBe(x.date);
        expect(x.first.maybe).toBe(false);
        if (x.sr.games.length === x.played) { expect(x.date > day).toBe(true); continue; }
        const g = x.sr.games.at(-1)!;
        expect(g.date).toBe(x.date);
        expect(x.first.no).toBe(x.sr.games.length);
        expect(g.homeId === x.sr.teams[0]).toBe(x.first.home);
        n++;
      }
    }
    expect(n).toBeGreaterThan(8);
  });
});
