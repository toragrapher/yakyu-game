import { describe, expect, it } from 'vitest';
import { RIVAL_EFFECT, RIVAL_HEAT, RIVAL_KEEP, RIVAL_LEVELS } from '../src/config/festival';
import { allstarLine, allstarsOf, nominate, nominees } from '../src/core/allstar';
import { ipLabel } from '../src/core/season/stats';
import { computeGate, updateFans } from '../src/core/gate';
import { Rng } from '../src/core/rng';
import { addHeat, openRivals, rivalGame, rivalLevel, rivalOf } from '../src/core/rivalry';
import { advanceDay, createWorld } from '../src/core/season/advance';
import type { World } from '../src/core/season/types';
import type { GameResult } from '../src/core/sim/types';
import { transferPlayers } from '../src/core/transfer';

const cfg = (games: number | null) => ({ teamCounts: [6, 6] as [number, number], games, interleague: { mode: 'period' as const, games: 18 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });
const small = (seed: number) => createWorld(seed, cfg(60), 2027, 1);
const nextDate = (w: World) => w.season.schedule.days[w.season.dayIndex].date;

describe('オールスター', () => {
  it('7月下旬の公式戦の休みに2試合行い、成績と順位には数えない。短い年にはない', () => {
    expect(small(1).season.schedule.allstar).toBeUndefined();
    const w = createWorld(1, cfg(null), 2027, 1);
    const [d1, d2] = w.season.schedule.allstar!;
    expect(d1 >= '2027-07-20' && d2 < '2027-07-29').toBe(true);
    expect(w.season.schedule.days.some((d) => d.date === d1 || d.date === d2)).toBe(false);
    while (nextDate(w) < '2027-07-01') advanceDay(w);
    advanceDay(w);
    const a = w.season.allstar!;
    for (const l of a.leagues) {
      const ids = [...l.voted.map((x) => x.id), ...l.picked, ...Object.values(l.club)];
      expect(new Set(ids).size).toBe(28);
      expect(l.voted.every((x) => x.votes > 0)).toBe(true);
    }
    for (const t of w.teams) expect(allstarsOf(w, t.id).length).toBeGreaterThan(0);
    // 球団推薦は、試合の前なら変えられる
    const pick = nominees(w)[2];
    expect(nominate(w, pick.id)).toBeNull();
    expect(allstarsOf(w, 1).find((x) => x.how === '球団推薦')!.p.id).toBe(pick.id);
    while (nextDate(w) < d1) advanceDay(w);
    const total = () => Object.values(w.season.standings.first).reduce((n, s) => n + s.w + s.l + s.t, 0);
    const [before, games] = [total(), w.season.schedule.days[w.season.dayIndex].games.length];
    const out = advanceDay(w)!;
    expect(out.allstar).toHaveLength(2);
    // 自球団の選手の成績が、試合の記録と同じ数字で残る（出なかった試合は「出場なし」）
    const mineIds = allstarsOf(w, 1).map((x) => x.p.id);
    w.season.allstar!.games!.forEach((g, i) => {
      expect(g.own!.map((x) => x.id)).toEqual(mineIds);
      const r = out.allstar![i].result;
      for (const x of g.own!) {
        const b = r.batting.flat().find((y) => y.playerId === x.id);
        const t = r.pitching.flat().find((y) => y.playerId === x.id);
        if (x.bat) expect(x.bat.slice(0, 4)).toEqual([b!.ab, b!.h, b!.hr, b!.rbi]);
        else if (x.pitch) expect(x.pitch.slice(0, 4)).toEqual([t!.outs, t!.h, t!.k, t!.r]);
        else { expect(allstarLine(x)).toBe(x.hurt ? 'けがで欠場' : '出場なし'); expect(b ?? t).toBeUndefined(); }
      }
    });
    expect(allstarLine({ id: 1, bat: [3, 2, 1, 2, 1, 0] })).toBe('3打数2安打 1本塁打 2打点 1四死球');
    expect(allstarLine({ id: 1, pitch: [4, 1, 2, 0, 'W'] })).toBe(`${ipLabel(4)}回 被安打1 奪三振2 無失点（勝ち）`);
    // 選ばれた選手の多くが、どちらかの試合に出る
    const used = new Set(out.allstar!.flatMap((g) => [...g.result.batting.flat(), ...g.result.pitching.flat()]).map((x) => x.playerId));
    const all = w.teams.flatMap((t) => allstarsOf(w, t.id)).map((x) => x.p);
    expect(all.filter((p) => used.has(p.id)).length / all.length).toBeGreaterThan(0.75);
    expect(out.allstar![0].result.plays!.length).toBeGreaterThan(50);
    expect(total() - before).toBe(games * 2);
    expect(a.games).toHaveLength(2);
    expect(pick.stars).toEqual([2027]);
    expect(nominate(w, pick.id)).not.toBeNull();
    // 保存する記録に、速報用の長い記録は入れない
    expect(JSON.stringify(a).length).toBeLessThan(6000);
    expect(advanceDay(w)!.allstar).toBeUndefined();
  });
});

describe('因縁の対戦', () => {
  const heat = (w: World, a: number, b: number) => rivalOf(w, a, b)?.heat ?? 0;
  const result = (line: [number[], (number | null)[]]) => ({ awayId: 1, homeId: 2, tie: false, line, score: line.map((l) => l.reduce<number>((x, y) => x + (y ?? 0), 0)) }) as unknown as GameResult;

  it('終盤の大逆転とサヨナラで強まり、ふつうの勝ちでは強まらない', () => {
    const w = small(2);
    rivalGame(w, result([[0, 0, 0, 0, 0, 0, 0, 0, 0], [1, 1, 0, 0, 0, 0, 0, 0, null]]), '2027-05-01');
    expect(heat(w, 1, 2)).toBe(0);
    rivalGame(w, result([[0, 0, 0, 0, 0, 0, 2, 2, 0], [1, 1, 1, 0, 0, 0, 0, 0, 0]]), '2027-05-02');
    expect(heat(w, 1, 2)).toBe(RIVAL_HEAT.comeback);
    rivalGame(w, result([[1, 0, 0, 0, 0, 0, 0, 0, 0], [0, 1, 0, 0, 0, 0, 0, 0, 1]]), '2027-05-03');
    expect(heat(w, 1, 2)).toBe(RIVAL_HEAT.comeback + RIVAL_HEAT.walkoff);
  });

  it('人気選手がFAで移ると強まるが、トレードや人気のない選手では強まらない', () => {
    const w = small(3);
    const [a, b, c] = w.players.filter((p) => p.teamId === 1 && !p.retired);
    a.fame = 80; b.fame = 80; c.fame = 10;
    transferPlayers(w, [{ player: b, to: 3 }], '2027-12-01', 'トレード');
    transferPlayers(w, [{ player: c, to: 4 }], '2027-12-01', 'FA');
    expect([heat(w, 1, 3), heat(w, 1, 4)]).toEqual([0, 0]);
    transferPlayers(w, [{ player: a, to: 5 }], '2027-12-01', 'FA');
    expect(heat(w, 1, 5)).toBe(RIVAL_HEAT.fa);
  });

  it('段階が上がると知らせ、観客とファンの動きが大きくなる。年が替わると薄れる', () => {
    const w = small(4);
    w.teams.forEach((t, i) => { t.homePref = ['北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県', '茨城県', '栃木県', '群馬県', '埼玉県', '千葉県'][i]; });
    const gate = () => computeGate(w, new Rng(1), 1, 2, '2027-05-12');
    const win = () => { const f = { ...w.fans![1] }; const s = { ...w.season.streak }; const d = updateFans(w, 1, 'W', RIVAL_EFFECT.fans[rivalLevel(w, 1, 2)]); w.fans![1] = f; w.season.streak = s; return d; };
    const [g0, f0] = [gate(), win()];
    addHeat(w, 2, 1, RIVAL_LEVELS[0], 'テスト', '2027-05-01');
    expect(rivalLevel(w, 1, 2)).toBe(1);
    expect(w.season.news[0].text).toContain('【因縁】');
    const g1 = gate();
    expect(g1.attendance).toBeGreaterThan(g0.attendance);
    expect(g1.seats.OV).toBeGreaterThan(g0.seats.OV);
    expect(win()).toBeGreaterThan(f0);
    const before = heat(w, 1, 2);
    openRivals(w);
    expect(heat(w, 1, 2)).toBe(Math.round(before * RIVAL_KEEP));
  });
});
