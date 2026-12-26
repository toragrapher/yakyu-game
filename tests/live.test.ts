import { describe, expect, it } from 'vitest';
import { playText } from '../src/core/sim/commentary';
import { advanceDay, createWorld } from '../src/core/season/advance';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: 60, interleague: { mode: 'none' as const, games: 0 }, dh: [true, false] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });

describe('テキスト試合速報', () => {
  it('記録しても、試合の結果は1つも変わらない', () => {
    const a = createWorld(5, cfg(), 2027);
    const b = createWorld(5, cfg(), 2027);
    for (let i = 0; i < 12; i++) {
      advanceDay(a, true);
      advanceDay(b, false);
    }
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('記録は試合の結果と一致し、すべてのプレーが文になる', () => {
    for (const team of [1, 8]) {
      const w = createWorld(6, cfg(), 2027, team);
      const tags = new Set<string>();
      for (let i = 0; i < 40; i++) {
        const g = advanceDay(w, true)?.userGame;
        if (!g) continue;
        const { result: r } = g;
        const plays = r.plays!;
        expect(plays.at(-1)!.score).toEqual(r.score);
        const count = (k: string[], h: 0 | 1) => plays.filter((e) => e.half === h && k.includes(e.kind)).length;
        for (const h of [0, 1] as const) {
          expect(count(['S', 'D', 'T', 'HR'], h)).toBe(r.hits[h]);
          expect(count(['HR'], h)).toBe(r.batting[h].reduce((s, x) => s + x.hr, 0));
          expect(count(['K'], h)).toBe(r.batting[h].reduce((s, x) => s + x.k, 0));
          expect(count(['E'], h)).toBe(r.errors[1 - h]);
          // 打席の数（盗塁・代打・交代は除く）
          expect(count(['SH', 'BF', 'K', 'BB', 'HBP', 'S', 'D', 'T', 'HR', 'E', 'GO', 'FO', 'GDP', 'SF'], h)).toBe(r.batting[h].reduce((s, x) => s + x.pa, 0));
          expect(count(['pitcher'], h)).toBe(r.pitching[1 - h].length - 1);
          expect(count(['half'], h)).toBe(r.line[h].filter((x) => x != null).length);
        }
        plays.forEach((e, k) => {
          expect(e.outs).toBeLessThanOrEqual(3);
          const t = playText(e, k, k ? plays[k - 1].score : [0, 0], k === plays.length - 1, (id) => `#${id}`, ['A', 'B']);
          expect(t.text).not.toContain('undefined');
          if (t.tag) tags.add(t.tag);
        });
      }
      for (const t of ['先制', '同点', '勝ち越し', '追加点']) expect(tags.has(t)).toBe(true);
    }
  });
});
