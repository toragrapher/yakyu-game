import { describe, expect, it } from 'vitest';
import { priorityLeague, sequence, takeDraftEvents } from '../src/core/draft';
import { runPostseason } from '../src/core/season/postseason';
import { advanceDays, createWorld } from '../src/core/season/advance';
import { standingsTable } from '../src/core/season/standings';
import type { World } from '../src/core/season/types';
import { playDraft } from './helpers';

const world = (seed: number, counts: [number, number], year = 2027): World => {
  const w = createWorld(seed, { teamCounts: counts, games: 40, interleague: { mode: 'none', games: 0 }, dh: [true, true], postseason: { teams: [2, 2], advantage: true } }, year, 1);
  advanceDays(w, 999);
  runPostseason(w);
  return w;
};
const lg = (w: World, id: number) => w.teams.find((t) => t.id === id)!.league;

describe('ドラフトの順番', () => {
  it('2位は両リーグの最下位から交互に、3位はその逆。先に始めるリーグは1年ごとに替わる', () => {
    for (const year of [2027, 2028]) {
      const w = world(1, [6, 6], year);
      playDraft(w, 3, 0);
      const d = w.draft!;
      const top = priorityLeague(d);
      expect(top).toBe(year % 2);
      const table = [0, 1].map((x) => standingsTable(w, 'first', x as 0 | 1).map((r) => r.teamId).reverse());
      expect(d.order).toEqual(table[top].flatMap((id, i) => [id, table[1 - top][i]]));
      expect(sequence({ phase: 'regular', round: 2, order: d.order })).toEqual(d.order);
      expect(sequence({ phase: 'regular', round: 3, order: d.order })).toEqual(d.order.slice().reverse());
      expect(sequence({ phase: 'ikusei', round: 1, order: d.order })).toEqual(d.order);
      const second = d.picks.filter((x) => x.round === 2 && !x.ikusei).map((x) => x.teamId);
      expect(second).toEqual(d.order.filter((id) => second.includes(id)));
      // くじを引く順番も同じ
      for (const e of takeDraftEvents(w)) if (e.kind === 'lottery') expect(e.teams).toEqual(d.order.filter((id) => e.teams.includes(id)));
    }
  });

  it('球団の数が違うリーグでも、全球団が1回ずつ入り、各リーグの中では弱い順になる', () => {
    const w = world(2, [8, 5]);
    playDraft(w, 2, 0);
    const d = w.draft!;
    expect(new Set(d.order).size).toBe(13);
    for (const x of [0, 1] as const) expect(d.order.filter((id) => lg(w, id) === x)).toEqual(standingsTable(w, 'first', x).map((r) => r.teamId).reverse());
  });

  it('2位以降と育成の指名は、1つ残らず順番どおりに、画面で見せる出来事としてたまる', () => {
    const w = world(3, [6, 6]);
    playDraft(w, 4, 1);
    const evs = takeDraftEvents(w).filter((e) => e.kind === 'pick');
    const shown = evs.filter((e) => e.playerId != null).map((e) => [e.teamId, e.playerId, e.ikusei, e.round]);
    expect(shown).toEqual(w.draft!.picks.filter((x) => x.ikusei || x.round > 1).map((x) => [x.teamId, x.playerId, x.ikusei, x.round]));
    expect(evs.some((e) => e.playerId == null)).toBe(true);
    expect(takeDraftEvents(w)).toHaveLength(0);
  });
});
