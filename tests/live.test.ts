import { describe, expect, it } from 'vitest';
import { ballOf, lineScore, playText } from '../src/core/sim/commentary';
import type { PlayEvent, PlayKind } from '../src/core/sim/types';
import { FIELD, fieldSvg } from '../src/ui/field';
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
        const final = lineScore(plays, plays.length - 1);
        for (const h of [0, 1] as const) expect(final[h].filter((x) => x != null)).toEqual(r.line[h].filter((x) => x != null));
        plays.forEach((e, k) => {
          expect(e.outs).toBeLessThanOrEqual(3);
          const t = playText(e, k, k ? plays[k - 1].score : [0, 0], k === plays.length - 1, (id) => `#${id}`, ['A', 'B']);
          expect(t.text).not.toContain('undefined');
          if (t.tag) tags.add(t.tag);
          // 攻撃中で無得点の回は空欄。3アウトになってから0が付く
          const cell = lineScore(plays, k)[e.half][e.inning - 1];
          if (k < plays.length - 1 && e.outs < 3) expect(cell).not.toBe(0);
          if (e.outs === 3) expect(cell).not.toBeNull();
          // 1つのプレーで入るのは4点まで。「先制」は0対0からだけ
          const prev = k ? plays[k - 1].score : [0, 0];
          expect(e.score[e.half] - prev[e.half]).toBeGreaterThanOrEqual(0);
          expect(e.score[e.half] - prev[e.half]).toBeLessThanOrEqual(4);
          expect(e.score[1 - e.half]).toBe(prev[1 - e.half]);
          if (t.tag === '先制') expect(prev).toEqual([0, 0]);
        });
      }
      for (const t of ['先制', '同点', '勝ち越し', '追加点']) expect(tags.has(t)).toBe(true);
    }
  });

  it('グラウンドの図：打球は文と同じ方向に飛び、ヒットとアウトで印が変わり、走者のいる塁だけ色が変わる', () => {
    const batted: PlayKind[] = ['S', 'D', 'T', 'HR', 'E', 'GO', 'FO', 'GDP', 'SF'];
    const others: PlayKind[] = ['K', 'BB', 'HBP', 'SB', 'CS', 'half', 'pitcher', 'ph'];
    const event = (kind: PlayKind, bases: PlayEvent['bases'] = [null, null, null]): PlayEvent => ({ inning: 1, half: 0, kind, player: 9, pitcher: 8, outs: 1, bases, score: [0, 0] });
    for (let i = 0; i < 60; i++) {
      for (const k of batted) {
        const b = ballOf(event(k), i)!;
        const t = playText(event(k), i, [0, 0], false, () => '', ['A', 'B']).text;
        expect(b.result).toBe(k === 'HR' ? 'hr' : 'SDT'.includes(k) ? 'hit' : k === 'E' ? 'error' : 'out');
        expect(b.x > 0 && b.x < FIELD.w && b.y > 0 && b.y < FIELD.h).toBe(true);
        if (/レフト|左中間|三遊間|サード|ショート/.test(t)) expect(b.x).toBeLessThan(180);
        if (/ライト|右中間|一・二塁間|ファースト|セカンド/.test(t)) expect(b.x).toBeGreaterThan(180);
      }
      for (const k of ['SH', 'BF'] as const) expect(ballOf(event(k), i)!.result).toBe('out');
      for (const k of others) expect(ballOf(event(k), i)).toBeNull();
    }
    for (const k of [...batted, ...others]) for (const bases of [[null, null, null], [1, null, null], [null, 2, 3], [1, 2, 3]] as PlayEvent['bases'][]) {
      const svg = fieldSvg(event(k, bases), 3, (id) => `走者${id}`);
      expect(svg.match(/class="fd-base on"/g)?.length ?? 0).toBe(bases.filter((x) => x != null).length);
      for (const id of bases) if (id != null) expect(svg).toContain(`走者${id}`);
      expect(svg).not.toMatch(/undefined|NaN/);
      expect(svg).not.toContain('fd-score');
    }
  });

  it('グラウンドの図：ゴロは1回はずみ、フライとライナーははずまない', () => {
    for (let i = 0; i < 40; i++) for (const kind of ['S', 'D', 'HR', 'GO', 'FO', 'GDP', 'SH', 'E'] as PlayKind[]) {
      const e: PlayEvent = { inning: 1, half: 0, kind, player: 9, pitcher: 8, outs: 1, bases: [null, null, null], score: [0, 0] };
      const d = fieldSvg(e, i, () => '').match(/class="fd-ball"[^>]* d="([^"]+)"/)![1];
      expect(d.match(/Q/g)!.length).toBe(ballOf(e, i)!.path === 'ground' ? 2 : 1);
    }
  });

  it('グラウンドの図：打球が落ちるまでは、打つ前の走者を見せる', () => {
    const e: PlayEvent = { inning: 1, half: 0, kind: 'S', player: 9, pitcher: 8, outs: 1, bases: [9, null, null], score: [0, 0] };
    const cls = (svg: string) => [...svg.matchAll(/class="fd-base ([^"]*)"/g)].map((m) => m[1]).filter(Boolean);
    // 走者なしからのヒット：最初から赤い塁はなく、一塁は後から赤くなる
    const first = fieldSvg(e, 0, (id) => `走者${id}`, undefined, [null, null, null]);
    expect(cls(first)).toEqual(['on fd-end']);
    expect(first).toMatch(/fd-name fd-end[^]*走者9/);
    // 一塁走者が三塁へ：一塁は赤いまま名前だけ替わり、三塁は後から赤くなる
    const second = fieldSvg({ ...e, bases: [9, null, 5] }, 0, (id) => `走者${id}`, undefined, [5, null, null]);
    expect(cls(second)).toEqual(['on', 'on fd-end']);
    // 走者がかえった塁は、後から白くなる
    expect(cls(fieldSvg({ ...e, bases: [null, null, null], kind: 'HR' }, 0, () => '走者', undefined, [null, 5, null]))).toEqual(['on fd-was']);
    // 回の始まりでは、前の回の走者を見せない
    expect(cls(fieldSvg({ ...e, bases: [null, null, null], kind: 'half' }, 0, () => '走者', undefined, [1, 2, 3]))).toEqual([]);
  });

  it('グラウンドの図：得点が入ったプレーは赤くなり、打球と重ならない所にスコアが出る', () => {
    const kinds: PlayKind[] = ['S', 'D', 'T', 'HR', 'E', 'GO', 'FO', 'GDP', 'SF', 'SH', 'BB', 'HBP'];
    for (const kind of kinds) for (let i = 0; i < 40; i++) {
      const e: PlayEvent = { inning: 3, half: 1, kind, player: 9, pitcher: 8, outs: 1, bases: [null, null, null], score: [4, 12] };
      const svg = fieldSvg(e, i, () => '', { runs: 2, tag: '逆転', teams: ['甲', '乙'] });
      expect(svg).toContain('class="fd-run"');
      expect(svg).not.toMatch(/class="fd-(hit|hr|out|error)"/);
      expect(svg).toContain('4-12');
      expect(svg).toContain('逆転！ 2点');
      const b = ballOf(e, i);
      const r = svg.match(/fd-score[^>]*><rect x="([\d.]+)" y="([\d.]+)" width="(\d+)" height="(\d+)"/)!.slice(1).map(Number);
      if (b) expect(b.x > r[0] && b.x < r[0] + r[2] && b.y > r[1] && b.y < r[1] + r[3]).toBe(false);
    }
  });
});
