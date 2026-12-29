import { describe, expect, it } from 'vitest';
import { advanceDay, advanceDays, createWorld } from '../src/core/season/advance';
import { endSkip, startSkip } from '../src/core/skipSummary';
import { markStops, setStop, stopReasons } from '../src/core/stops';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: null, interleague: { mode: 'period' as const, games: 18 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });

describe('日を飛ばしたあとのまとめ', () => {
  it('勝敗・収支・順位・能力の変化が、実際の差と一致する', () => {
    const w = createWorld(3, cfg(), 2027);
    advanceDays(w, 20);
    const s = startSkip(w);
    const before = { ...w.season.standings.first[w.userTeamId] };
    const bal = w.finance!.balance;
    const games = w.season.gameMoney!.length;
    advanceDays(w, 30);
    const e = endSkip(w, s);
    const st = w.season.standings.first[w.userTeamId];
    expect(e.record).toEqual({ w: st.w - before.w, l: st.l - before.l, t: st.t - before.t });
    expect(e.money.game + e.money.salary + e.money.other).toBe(w.finance!.balance - bal);
    expect(e.money.game).toBe(w.season.gameMoney!.slice(games).reduce((a, g) => a + g.ticket + g.goods - g.cost, 0));
    expect(e.money.salary).toBeLessThan(0);
    // 30日あれば、だれかの能力は変わる（件数は、試合の流れで変わる）
    expect(e.ups.length + e.downs.length).toBeGreaterThan(0);
    expect(e.from < e.to).toBe(true);
    expect(e.rank.every((r) => r >= 1 && r <= 6)).toBe(true);
    // 同じ出来事が2つの欄に出ない
    expect(e.replies).toEqual([]);
    const all = [...e.injuries, ...e.moves, ...e.others, ...e.turns, ...e.feats.map((t) => `【記録】${t}`)];
    expect(all.length).toBe(w.season.news.length - s.news - w.season.news.slice(0, w.season.news.length - s.news).filter((n) => n.kind).length);
  });

  it('打診だけで止まる設定なら、新しい打診が届いたときだけ止まる', () => {
    let found = 0;
    for (let seed = 1; seed <= 8 && !found; seed++) {
      const w = createWorld(seed, cfg(), 2027);
      for (const k of ['reply', 'request'] as const) setStop(w, k, false);
      for (let i = 0; i < 60; i++) {
        const s = startSkip(w);
        const m = markStops(w);
        expect(stopReasons(w, m)).toEqual([]);
        advanceDay(w);
        if (stopReasons(w, m).length) {
          found++;
          expect(endSkip(w, s).offers).toBeGreaterThan(0);
        }
      }
    }
    expect(found).toBeGreaterThan(0);
  });
});
