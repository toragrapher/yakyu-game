import { describe, expect, it } from 'vitest';
import { priorityLeague, sequence, takeDraftEvents } from '../src/core/draft';
import { runPostseason } from '../src/core/season/postseason';
import { advanceDays, createWorld } from '../src/core/season/advance';
import { standingsTable } from '../src/core/season/standings';
import type { World } from '../src/core/season/types';
import { boardHtml, boardTeams, resultCells } from '../src/ui/draftBoard';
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

  it('指名ボードの枠は、どの巡でも指名した順に並ぶ。1位は2位の順で、入札とくじもその順', () => {
    for (const first of [false, true]) {
      const w = first ? createWorld(4, { teamCounts: [6, 6], games: 40, interleague: { mode: 'none', games: 0 }, dh: [true, true], postseason: { teams: [2, 2], advantage: true } }, 2027, 1, true) : world(4, [6, 6]);
      playDraft(w, 5, 2);
      const d = w.draft!;
      const evs = takeDraftEvents(w);
      for (const r of [2, 3, 4, 5].map((round) => ({ round, ikusei: false })).concat([1, 2].map((round) => ({ round, ikusei: true })))) {
        const at = boardTeams(w, d, r);
        expect(new Set(at).size).toBe(12);
        const picked = evs.filter((e) => e.kind === 'pick' && e.round === r.round && e.ikusei === r.ikusei).map((e) => (e.kind === 'pick' ? e.teamId : 0));
        expect(picked).toEqual(at.filter((id) => picked.includes(id)));
        const shown = [...boardHtml(w, r, resultCells(w, r)).matchAll(/data-db="(\d+)"[\s\S]*?<i>(\d+)<\/i>/g)].map((m) => [Number(m[1]), Number(m[2])]);
        expect(shown).toEqual(at.map((id, i) => [id, i + 1]));
      }
      const top = boardTeams(w, d, { round: 1, ikusei: false });
      expect(top).toEqual(d.order);
      if (first) expect(top[0]).toBe(w.userTeamId);
      for (const e of evs) if (e.kind === 'bids' || e.kind === 'lottery') {
        const ids = e.kind === 'bids' ? e.bids.map((b) => b.teamId) : e.teams;
        expect(ids).toEqual(top.filter((id) => ids.includes(id)));
      }
    }
  });
});
