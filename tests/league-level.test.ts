import { describe, expect, it } from 'vitest';
import { LEAGUE_BASE } from '../src/config/balance';
import { leagueAverage, setLeagueLevel } from '../src/core/leagueLevel';
import { Rng } from '../src/core/rng';
import { advanceDays, createWorld } from '../src/core/season/advance';
import { levelPlayers } from '../src/core/season/gameTeam';
import type { World } from '../src/core/season/types';
import { simulateGame } from '../src/core/sim/game';
import { buildGameTeam } from '../src/core/sim/lineup';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: 60, interleague: { mode: 'none' as const, games: 0 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });
const world = (seed: number) => createWorld(seed, cfg(), 2027, 1);
/** 全員（または1球団だけ）の能力を同じだけ上げる */
const raise = (w: World, d: number, teamId?: number) => {
  for (const p of w.players) if (teamId == null || p.teamId === teamId) {
    if (p.pitch) for (const k of ['velocity', 'control', 'breaking'] as const) p.pitch[k] += d;
    else for (const k of ['contact', 'power', 'speed', 'defense'] as const) p.bat[k] += d;
  }
};
/** 1番目の球団と2番目の球団で n 試合したときの、得点・本塁打・盗塁の合計と勝ち数 */
const play = (w: World, n = 700) => {
  const rng = new Rng(5);
  const [a, b] = w.teams.map((t) => buildGameTeam(t, levelPlayers(w, t.id, 'first'), { dh: true }));
  const o = { runs: 0, hr: 0, sb: 0, wins: 0 };
  for (let i = 0; i < n; i++) {
    const r = simulateGame(rng, a, b, { dh: true, month: 6, night: true, level: w.season.level });
    o.runs += r.score[0] + r.score[1];
    if (r.score[0] > r.score[1]) o.wins++;
    for (const x of r.batting.flat()) { o.hr += x.hr; o.sb += x.sb; }
  }
  return o;
};

describe('リーグの水準', () => {
  it('始まりの年は、ほぼ標準の水準。全員の能力が上がると、その分だけ水準も上がる', () => {
    const w = world(1);
    for (const v of Object.values(w.season.level!)) expect(Math.abs(v)).toBeLessThan(4);
    const before = { ...w.season.level! };
    raise(w, 6);
    setLeagueLevel(w);
    for (const k of Object.keys(LEAGUE_BASE) as (keyof typeof LEAGUE_BASE)[]) expect(w.season.level![k] - before[k]).toBeCloseTo(6, 0);
    expect(leagueAverage(w).power).toBeGreaterThan(LEAGUE_BASE.power);
  });

  it('リーグ全体が強くなっても、本塁打や盗塁はほとんど変わらない（適性の計算の分だけ、わずかに動く）', () => {
    const [a, b] = [world(2), world(2)];
    raise(b, 7);
    // 前の年の水準のまま（補正が足りない）なら、本塁打と盗塁が大きく増える
    // 試合が少ないと、盗塁の数は偶然だけで5%ほど動く
    const [base, raw] = [play(a, 3000), play(b, 3000)];
    expect(raw.hr).toBeGreaterThan(base.hr * 1.15);
    expect(raw.sb).toBeGreaterThan(base.sb * 1.15);
    setLeagueLevel(b);
    const now = play(b, 3000);
    for (const k of ['runs', 'hr', 'sb'] as const) expect(Math.abs(now[k] / base[k] - 1)).toBeLessThan(0.04);
  });

  it('1球団だけが強くなれば、その球団はよく勝つ', () => {
    const [a, b] = [world(3), world(3)];
    raise(b, 7, b.teams[0].id);
    setLeagueLevel(b);
    expect(play(b).wins).toBeGreaterThan(play(a).wins * 1.1);
  });

  it('シーズン中は変わらず、水準のない前のセーブの年もそのまま進められる', () => {
    const w = world(4);
    const level = JSON.stringify(w.season.level);
    advanceDays(w, 20);
    expect(JSON.stringify(w.season.level)).toBe(level);
    delete w.season.level;
    advanceDays(w, 5);
    expect(w.season.level).toBeUndefined();
  });
});
