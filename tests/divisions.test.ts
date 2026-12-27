import { describe, expect, it } from 'vitest';
import { SEASON_END } from '../src/config/league';
import { ROUNDS } from '../src/config/postseason';
import { PREFECTURES } from '../src/config/prefectures';
import { bClassStreak } from '../src/core/gameover';
import { generateAiTeams } from '../src/core/generate/team';
import { NameRegistry } from '../src/core/names';
import { Rng } from '../src/core/rng';
import { makeSchedule, teamSchedule } from '../src/core/schedule/schedule';
import { advanceDays, createWorld } from '../src/core/season/advance';
import { assignDivisions, divisionSizes, divisionTables, qualifiers, shownRank, slotsFor, slotsText, wildRace } from '../src/core/season/divisions';
import { runPostseason } from '../src/core/season/postseason';
import type { World, YearRecord } from '../src/core/season/types';
import type { LeagueConfig } from '../src/core/types';

const cfg = (a: number, b: number, games: number | null = null, mode: LeagueConfig['interleague']['mode'] = 'period'): LeagueConfig =>
  ({ teamCounts: [a, b], games, interleague: { mode, games: 18 }, dh: [true, true], postseason: { teams: [3, 3], advantage: true, format: 'wild' } });
const WANT: Record<number, [number, number]> = { 4: [1, 1], 5: [1, 2], 6: [2, 1], 7: [2, 1], 8: [2, 2], 9: [3, 1], 10: [3, 2], 11: [3, 2], 12: [3, 3] };
/** 試合をせずに、でたらめな勝敗を入れた世界（終わった年） */
const finished = (a: number, b: number, seed = 1): World => {
  const w = createWorld(seed, cfg(a, b, 40, 'none'), 2027);
  const rng = new Rng(seed);
  for (const t of w.teams) { const win = rng.int(10, 30); w.season.standings.first[t.id] = { w: win, l: 40 - win, t: 0, rs: rng.int(100, 200), ra: 150 }; }
  w.season.finished = true;
  return w;
};

describe('地区と進出枠', () => {
  it('4〜12球団のどの数でも、枠が決まる。地区の球団数の差は1つまで', () => {
    for (let n = 4; n <= 12; n++) {
      const s = slotsFor(n);
      expect([s.divisions, s.wild]).toEqual(WANT[n]);
      const sizes = divisionSizes(n);
      expect(sizes.reduce((a, b) => a + b, 0)).toBe(n);
      expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
      expect(s.total).toBeLessThan(n);
    }
    expect(slotsText(8)).toBe('2地区（4球団ずつ）。地区優勝2＋ワイルドカード2の4球団が進出');
    expect(slotsText(7)).toContain('4・3球団');
    expect(slotsText(5)).toContain('地区は分けず');
  });

  it('本拠地が北・東の球団から順に分ける。今の方式なら地区はない', () => {
    const { teams } = generateAiTeams(new Rng(3), new NameRegistry(), [8, 9]);
    const d = assignDivisions(teams, cfg(8, 9))!;
    const at = new Map(PREFECTURES.map((p, i) => [p.name, i]));
    for (const lg of [0, 1]) {
      const list = teams.filter((t) => t.league === lg);
      for (const x of list) for (const y of list) if (d[x.id] < d[y.id]) expect(at.get(x.homePref)!).toBeLessThanOrEqual(at.get(y.homePref)!);
    }
    const old = cfg(8, 9);
    delete old.postseason.format;
    expect(assignDivisions(teams, old)).toBeUndefined();
    expect(createWorld(1, old, 2027).season.divisions).toBeUndefined();
  });

  it('地区優勝が上、ワイルドカードが次。どちらも勝率順。ワイルドカード争いの差も合う', () => {
    for (const [a, b] of [[6, 6], [8, 8], [7, 12], [4, 10]] as const) {
      const w = finished(a, b, a * 13 + b);
      for (const lg of [0, 1] as const) {
        const q = qualifiers(w, lg);
        const s = slotsFor([a, b][lg]);
        expect(q.map((x) => x.by)).toEqual([...Array(s.divisions).fill('division'), ...Array(s.wild).fill('wild')]);
        const pct = (id: number) => w.season.standings.first[id].w;
        for (const by of ['division', 'wild']) { const list = q.filter((x) => x.by === by).map((x) => pct(x.teamId)); list.forEach((v, i) => { if (i) expect(v).toBeLessThanOrEqual(list[i - 1]); }); }
        for (const t of divisionTables(w, 'first', lg)) { expect(t.rows[0].gb).toBe(0); expect(q.some((x) => x.teamId === t.rows[0].teamId && x.by === 'division')).toBe(true); }
        const race = wildRace(w, lg);
        expect(race.filter((x) => x.in).map((x) => x.row.teamId)).toEqual(q.filter((x) => x.by === 'wild').map((x) => x.teamId));
        for (const x of race) if (x.in) expect(x.lead).toBeGreaterThanOrEqual(0); else expect(x.lead).toBeLessThanOrEqual(0);
      }
      const id = w.teams[0].id;
      expect(shownRank(w, id).rows.some((r) => r.teamId === id)).toBe(true);
    }
  });
});

describe('勝ち上がり', () => {
  it('どの球団数でも、段階・試合数・ホームの決まりを守り、必ず優勝が決まる', () => {
    const rounds: Record<number, string[]> = { 2: ['cs'], 3: ['wc', 'cs'], 4: ['ds', 'ds', 'cs'], 5: ['wc', 'ds', 'ds', 'cs'], 6: ['wc', 'wc', 'ds', 'ds', 'cs'] };
    for (const [a, b] of [[4, 5], [6, 8], [10, 12]] as const) {
      const w = finished(a, b, a + b);
      runPostseason(w);
      const ps = w.season.postseason!;
      expect(ps.finished).toBe(true);
      expect(w.teams.some((t) => t.id === ps.championId)).toBe(true);
      for (const lg of [0, 1] as const) {
        const seeds = ps.seeds[lg];
        expect(seeds).toHaveLength(slotsFor([a, b][lg]).total);
        expect(ps.seedBy![lg]).toHaveLength(seeds.length);
        const list = ps.series.filter((x) => x.key === `L${lg}`);
        expect(list.map((x) => x.round)).toEqual(rounds[seeds.length]);
        for (const s of list) {
          const rule = ROUNDS[s.round!];
          expect(Math.max(...s.wins)).toBe(rule.winsNeeded);
          expect(s.advantage).toBe(0);
          expect(seeds.indexOf(s.teams[0])).toBeLessThan(seeds.indexOf(s.teams[1]));
          s.games.slice(0, rule.maxGames).forEach((g, i) => expect(g.homeId).toBe(s.teams[rule.home[i]]));
        }
        // 免除された上位は、最初の段階に出ない
        const first = list.filter((x) => x.round === list[0].round).flatMap((x) => x.teams);
        const bye = { 2: 0, 3: 1, 4: 0, 5: 3, 6: 2 }[seeds.length]!;
        expect(seeds.slice(0, bye).some((id) => first.includes(id))).toBe(false);
        expect(first).toHaveLength(seeds.length - bye);
        expect(list.at(-1)!.winnerId).toBe(ps.leagueWinners[lg]);
      }
    }
  });

  it('進出した年は、順位が低くてもBクラスに数えない', () => {
    const w = finished(6, 6);
    const y = (rank: number, playoff?: 'division' | 'wild') => ({ user: { w: 0, l: 0, t: 0, rank, ...(playoff ? { playoff } : {}) } }) as YearRecord;
    w.history = [...Array(5).fill(y(6)), y(5), y(4, 'division'), y(5), y(6)];
    expect(bClassStreak(w)).toBe(2);
  });
});

describe('地区制の日程', () => {
  for (const [a, b, mode] of [[6, 6, 'period'], [8, 8, 'period'], [7, 6, 'spread'], [9, 10, 'period'], [12, 12, 'spread'], [4, 6, 'none']] as const) {
    it(`${a}＋${b}球団・${mode}：試合数がそろい、同じ相手が続かず、同じ地区の相手が多い`, () => {
      const c = cfg(a, b, null, mode);
      const rng = new Rng(a * 10 + b);
      const { teams } = generateAiTeams(rng, new NameRegistry(), [a, b]);
      const div = assignDivisions(teams, c)!;
      const s = makeSchedule(rng, teams, c, 2027, div);
      expect(s.days.at(-1)!.date <= `2027-${SEASON_END}`).toBe(true);
      const same: number[] = [];
      const cross: number[] = [];
      for (const t of teams) {
        const ts = teamSchedule(s, t.id);
        expect(ts).toHaveLength(s.games);
        expect(Math.abs(ts.filter((x) => x.home).length * 2 - s.games)).toBeLessThanOrEqual(8);
        const vs = new Map<number, number>();
        for (const x of ts) if (!x.interleague) vs.set(x.opponent, (vs.get(x.opponent) ?? 0) + 1);
        // 地区に分けないリーグは、比べる相手がいない
        if (slotsFor([a, b][t.league]).divisions > 1) for (const [o, n] of vs) (div[o] === div[t.id] ? same : cross).push(n);
        let run = 1;
        for (let i = 1; i < ts.length; i++) { run = ts[i].opponent === ts[i - 1].opponent ? run + 1 : 1; expect(run).toBeLessThanOrEqual(3); }
      }
      if (cross.length) {
        const mean = (xs: number[]) => xs.reduce((p, q) => p + q, 0) / xs.length;
        expect(mean(same) / mean(cross)).toBeGreaterThan(1.4);
        expect(mean(same) / mean(cross)).toBeLessThan(1.7);
        expect(Math.min(...same)).toBeGreaterThanOrEqual(Math.max(...cross) - 2);
      }
    });
  }

  it('1年を通して遊べる', () => {
    const w = createWorld(5, cfg(6, 8, 30), 2027);
    advanceDays(w, 999);
    runPostseason(w);
    expect(w.season.postseason!.championId).not.toBeNull();
  });
});
