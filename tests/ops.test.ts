import { beforeAll, describe, expect, it } from 'vitest';
import { OP_LEVELS, OPS, type OpKey, type OpLevel } from '../src/config/ops';
import { overall } from '../src/core/ratings';
import { Rng } from '../src/core/rng';
import { playText } from '../src/core/sim/commentary';
import { simulateGame } from '../src/core/sim/game';
import type { GameResult, GameTeam } from '../src/core/sim/types';
import { advanceDay, createWorld } from '../src/core/season/advance';
import { makeGameTeam } from '../src/core/season/gameTeam';
import type { World } from '../src/core/season/types';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: 60, interleague: { mode: 'none' as const, games: 0 }, dh: [true, false] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });
const keys = OPS.map((x) => x.key);
let w: World;
beforeAll(() => { w = createWorld(81, cfg(), 2027, 1); });
/** 同じ種なら同じ先発になるよう、ローテーションの順番は最初に戻す */
const team = (id: number, dh: boolean, ops?: Partial<Record<OpKey, OpLevel>>): GameTeam => { w.season.rotationIdx = {}; const g = makeGameTeam(w, w.teams.find((t) => t.id === id)!, 'first', dh)!; return { ...g, tactics: { ...g.tactics, ops } }; };
const all = (v: OpLevel) => Object.fromEntries(keys.map((k) => [k, v])) as Record<OpKey, OpLevel>;
const play = (seed: number, dh: boolean, ops?: Partial<Record<OpKey, OpLevel>>, record = true): { r: GameResult; gts: [GameTeam, GameTeam] } => {
  const gts: [GameTeam, GameTeam] = [team(1 + (seed % 12), dh, ops), team(1 + ((seed + 5) % 12), dh, ops)];
  return { r: simulateGame(new Rng(seed), gts[0], gts[1], { dh, month: 6, night: true, record, level: w.season.level }), gts };
};

describe('作戦の頻度', () => {
  it('「しない」では1回も起きず、段階を上げるほど増える', () => {
    // 1つだけ変えて数える（ほかの作戦と、控えや場面を取り合うため）
    for (const k of keys) {
      const n = OP_LEVELS.map(({ v }) => { let c = 0; for (let s = 0; s < 260; s++) for (const o of play(s, true, { [k]: v }, false).r.ops) c += o[k]?.n ?? 0; return c; });
      expect(n[0]).toBe(0);
      expect(n[1]).toBeGreaterThan(0);
      expect(n[2]).toBeGreaterThan(n[1]);
      expect(n[4]).toBeGreaterThan(n[2]);
    }
  });

  it('設定がなければ「ふつう」と同じ。記録の有無で結果は変わらない', () => {
    for (let s = 0; s < 40; s++) {
      const a = play(s, s % 2 === 0, undefined);
      const b = play(s, s % 2 === 0, all(2), false);
      delete a.r.plays;
      expect(a.r).toEqual(b.r);
    }
  });
});

describe('選手の交代', () => {
  it('退いた選手は戻らず、守備の8つの位置がいつもそろい、控えの捕手が最低1人は残る', () => {
    const seen = new Set<string>();
    for (let s = 0; s < 400; s++) {
      const dh = s % 2 === 0;
      const { r, gts } = play(s, dh, all(4));
      for (const side of [0, 1] as const) {
        const gt = gts[side];
        // 記録をたどって、打順ごとの選手と守備位置を組み立てる
        const slot = gt.lineup.map((x) => ({ id: x.player.id, pos: x.pos as string }));
        const gone = new Set<number>();
        const inn = new Set(slot.map((x) => x.id));
        for (const e of r.plays!) {
          // DHなしの試合で投手が代われば、投手の打順も代わる
          if (e.kind === 'pitcher' && e.half !== side) { const p = slot.find((x) => x.pos === 'P'); if (p) p.id = e.pitcher; }
          const mine = e.kind === 'def' ? e.half !== side : e.half === side;
          if (!mine || !['ph', 'pr', 'def'].includes(e.kind)) continue;
          seen.add(e.kind);
          const at = slot.find((x) => x.id === e.out);
          expect(at).toBeDefined();
          expect(inn.has(e.player)).toBe(false);
          expect(gt.bench.some((p) => p.id === e.player)).toBe(true);
          gone.add(e.out!);
          inn.add(e.player);
          at!.id = e.player;
          if (e.kind === 'def') at!.pos = e.pos!;
        }
        expect(slot.filter((x) => x.pos !== 'DH' && x.pos !== 'P').map((x) => x.pos).sort()).toEqual(['1B', '2B', '3B', 'C', 'OF', 'OF', 'OF', 'SS']);
        const catchers = gt.bench.filter((p) => p.mainPos === 'C');
        if (catchers.length) expect(catchers.filter((p) => !inn.has(p.id)).length).toBeGreaterThan(0);
        // 成績：1人1行。打順ごとの先発は9人で、残りは途中から出た選手
        const lines = r.batting[side];
        expect(new Set(lines.map((b) => b.playerId)).size).toBe(lines.length);
        expect(lines.filter((b) => gt.lineup.some((x) => x.player.id === b.playerId))).toHaveLength(9);
        expect(lines.reduce((n, b) => n + b.r, 0)).toBe(r.score[side]);
      }
      r.plays!.forEach((e, i) => expect(playText(e, i, i ? r.plays![i - 1].score : [0, 0], false, (id) => `#${id}`, ['A', 'B']).text).not.toMatch(/undefined|#undefined/));
    }
    expect([...seen].sort()).toEqual(['def', 'ph', 'pr']);
  });

  it('途中から出た選手も試合数に数え、自球団の作戦の回数を年間で数える', () => {
    const x = createWorld(82, cfg(), 2027, 1);
    x.season.settings[1].tactics.ops = all(4);
    let subs = 0;
    for (let i = 0; i < 45; i++) {
      const g = advanceDay(x, true)?.userGame;
      if (!g) continue;
      const side = g.result.homeId === 1 ? 1 : 0;
      for (const b of g.result.batting[side]) if (b.sub) { subs++; expect(x.season.stats.first[b.playerId].bat.g).toBeGreaterThan(0); }
    }
    expect(subs).toBeGreaterThan(20);
    const sb = x.players.filter((p) => p.teamId === 1).reduce((n, p) => n + (x.season.stats.first[p.id]?.bat.sb ?? 0), 0);
    expect(x.season.ops!.steal!.ok).toBeLessThanOrEqual(sb);
    expect(x.season.ops!.ph!.ab!).toBeLessThanOrEqual(x.season.ops!.ph!.n);
  });

  it('他球団は、顔ぶれに合わせて頻度を決める。極端な設定は選ばず、長打の少ない球団ほどバントが多い', () => {
    const lv = [0, 0];
    const n = [0, 0];
    for (let s = 90; s < 96; s++) {
      const x = createWorld(s, cfg(), 2027, 1);
      const power = (id: number) => x.players.filter((p) => p.teamId === id && p.mainPos !== 'P').sort((a, b) => overall(b) - overall(a)).slice(0, 9).reduce((a, p) => a + p.bat.power, 0);
      const ids = x.teams.filter((t) => t.id !== 1).map((t) => t.id).sort((a, b) => power(a) - power(b));
      ids.forEach((id, i) => {
        const ops = x.season.settings[id].tactics.ops!;
        for (const v of Object.values(ops)) expect([1, 2, 3]).toContain(v);
        const k = i < 4 ? 0 : i >= ids.length - 4 ? 1 : -1;
        if (k >= 0) { lv[k] += ops.bunt!; n[k]++; }
      });
      expect(x.season.settings[1].tactics.ops).toBeUndefined();
    }
    expect(lv[0] / n[0]).toBeGreaterThan(lv[1] / n[1] + 0.3);
  });
});
