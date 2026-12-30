import { describe, expect, it } from 'vitest';
import { advanceDay, createWorld } from '../src/core/season/advance';
import { divisionTables } from '../src/core/season/divisions';
import { raceInfo } from '../src/core/season/magic';
import { standingsTable } from '../src/core/season/standings';
import type { World } from '../src/core/season/types';
import type { LeagueConfig } from '../src/core/types';

const cfg = (games: number, wild = false): LeagueConfig =>
  ({ teamCounts: [6, 6], games, interleague: { mode: 'none', games: 0 }, dh: [true, true], postseason: { teams: [3, 3], advantage: true, ...(wild ? { format: 'wild' as const } : {}) } });

/** 勝敗と残りの対戦だけを決めた世界（リーグ0の先頭の球団から。ほかの球団は大きく負け越し） */
function setup(records: [number, number, number?][], games: [number, number][]): { w: World; ids: number[] } {
  const w = createWorld(1, cfg(30), 2027);
  const ids = w.teams.filter((t) => t.league === 0).map((t) => t.id);
  ids.forEach((id, i) => { const [win, l, t = 0] = records[i] ?? [0, 100]; w.season.standings.first[id] = { w: win, l, t, rs: 100 - i, ra: 100 }; });
  w.season.dayIndex = 0;
  w.season.schedule.days = games.map(([a, b], i) => ({ date: `2027-09-${String(i + 1).padStart(2, '0')}`, games: [{ awayId: ids[a], homeId: ids[b], interleague: false }] }));
  return { w, ids };
}
const info = (w: World) => raceInfo(w, standingsTable(w, 'first', 0));
const rep = (n: number, g: [number, number]): [number, number][] => Array.from({ length: n }, () => g);

describe('マジックと残り試合', () => {
  it('相手が全部勝っても上回れる勝ち数になる', () => {
    // 1位 80勝50敗・残り10（直接対決2）、2位 74勝56敗・残り10。2位は最多84勝 → 1位は85勝で決まる（あと5勝）
    const { w, ids } = setup([[80, 50], [74, 56]], [...rep(2, [0, 1]), ...rep(8, [0, 2]), ...rep(8, [1, 3])]);
    const m = info(w);
    expect(m.get(ids[0])).toEqual({ left: 10, magic: 5 });
    expect(m.get(ids[1])).toEqual({ left: 10, magic: null });
    expect(m.get(ids[4])!.left).toBe(0);
  });

  it('追う球団が直接対決を含めて全部勝てば追い越せるうちは、点灯しない', () => {
    // 5勝が必要。直接対決6つを全部落とすと、残りは4つしかない
    const { w, ids } = setup([[80, 50], [74, 56]], [...rep(6, [0, 1]), ...rep(4, [0, 2]), ...rep(4, [1, 3])]);
    expect(info(w).get(ids[0])!.magic).toBeNull();
  });

  it('引き分けは勝率に入れずに数える', () => {
    // 1位 78勝50敗10分・残り5、2位 77勝58敗・残り8 → 2位は最高 85勝58敗（.594）。1位は 79勝54敗（.5940）では足りず、80勝53敗
    const { w, ids } = setup([[78, 50, 10], [77, 58]], [...rep(5, [0, 2]), ...rep(8, [1, 3])]);
    expect(85 / 143).toBeGreaterThan(79 / 133);
    expect(info(w).get(ids[0])!.magic).toBe(2);
  });

  it('ほかの全球団の自力優勝が消えるまで点灯しない。1球団でも残っていれば点かない', () => {
    // 1位と2位の直接対決は終わり、2位の自力優勝は消えている。3位だけが、1位・2位との直接対決を残していて、自力で追い越せる
    const games: [number, number][] = [...rep(6, [0, 2]), ...rep(3, [1, 2]), ...rep(2, [0, 3])];
    const { w, ids } = setup([[80, 50], [78, 56], [77, 54]], games);
    expect(info(w).get(ids[0])!.magic).toBeNull();
    // 3位が負けて自力優勝が消えると、1位に点く
    w.season.standings.first[ids[2]].l += 8;
    const m = info(w);
    expect(m.get(ids[0])!.magic).toBeGreaterThan(0);
    expect(ids.slice(1).every((id) => m.get(id)!.magic === null)).toBe(true);
  });

  it('点灯は、決まりどおりの自力優勝の数え方と、1年を通していつも一致する', () => {
    const w = createWorld(3, cfg(60), 2027);
    const cmp = (aw: number, al: number, bw: number, bl: number) => aw * (bw + bl) - bw * (aw + al) || aw - bw;
    let lit = 0;
    while (true) {
      const rest = w.season.schedule.days.slice(w.season.dayIndex).flatMap((d) => d.games);
      const left = (t: number) => rest.filter((g) => g.awayId === t || g.homeId === t).length;
      const meet = (a: number, b: number) => rest.filter((g) => (g.awayId === a && g.homeId === b) || (g.awayId === b && g.homeId === a)).length;
      if (!rest.length) break;
      for (const lg of [0, 1] as const) {
        const rows = standingsTable(w, 'first', lg);
        const own = rows.filter((b) => rows.every((c) => c === b || cmp(b.w + left(b.teamId), b.l, c.w + left(c.teamId) - meet(b.teamId, c.teamId), c.l + meet(b.teamId, c.teamId)) >= 0));
        const on = [...raceInfo(w, rows)].filter(([, x]) => x.magic !== null).map(([id]) => id);
        expect(on).toEqual(own.length === 1 ? [own[0].teamId] : []);
        lit += on.length;
      }
      advanceDay(w);
    }
    expect(lit).toBeGreaterThan(0);
  });

  it('全試合が終われば、順位表の1位に決まる（勝敗が並んだら得失点差）', () => {
    const { w, ids } = setup([[80, 60], [80, 60]], []);
    const m = info(w);
    expect(m.get(ids[0])).toEqual({ left: 0, magic: 0 });
    expect(m.get(ids[1])!.magic).toBeNull();
  });

  for (const wild of [false, true]) it(`1年を通して：点灯は1球団まで、決まった球団は必ず1位で終わる${wild ? '（地区制）' : ''}`, () => {
    const w = createWorld(7, cfg(60, wild), 2027);
    const groups = () => (['first', 'farm'] as const).flatMap((lv) => ([0, 1] as const).flatMap((lg) =>
      (wild && lv === 'first' ? divisionTables(w, lv, lg).map((d) => d.rows) : [standingsTable(w, lv, lg)])));
    const won = new Map<number, number>();
    let last: (number | null)[] = [];
    let seen = 0;
    while (true) {
      last = groups().map((rows, i) => {
        const m = raceInfo(w, rows);
        for (const r of rows) expect(r.games + m.get(r.teamId)!.left).toBe(w.season.schedule.games);
        const lit = rows.filter((r) => m.get(r.teamId)!.magic !== null);
        expect(lit.length).toBeLessThanOrEqual(1);
        const magic = lit.length ? m.get(lit[0].teamId)!.magic : null;
        if (magic) seen++;
        if (won.has(i)) { expect(magic).toBe(0); expect(lit[0].teamId).toBe(won.get(i)); expect(rows[0].teamId).toBe(won.get(i)); }
        else if (magic === 0) won.set(i, lit[0].teamId);
        return magic;
      });
      if (w.season.finished) break;
      advanceDay(w);
    }
    expect(last.every((m) => m === 0)).toBe(true);
    expect(seen).toBeGreaterThan(10);
  });
});
