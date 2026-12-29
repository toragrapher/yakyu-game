import { describe, expect, it } from 'vitest';
import { FIT } from '../src/config/balance';
import { overall } from '../src/core/ratings';
import { Rng } from '../src/core/rng';
import { simulateGame } from '../src/core/sim/game';
import { buildGameTeam, fitAt, fitDrop, posDrop, roleDrop, roleFit } from '../src/core/sim/lineup';
import { paProbabilities } from '../src/core/sim/pa';
import '../src/core/offseason/offseason';
import { createWorld } from '../src/core/season/advance';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: 60, interleague: { mode: 'none' as const, games: 0 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });
const w = createWorld(21, cfg(), 2027, 1);
const of = (t: number) => w.players.filter((p) => p.teamId === t && !p.retired && p.contract === 'roster');

describe('適性による能力の低下', () => {
  it('守れる位置では下がらず、適性が低いほど大きく下がる。指名打者と代打は下がらない', () => {
    expect(fitDrop(100)).toBe(0);
    expect(fitDrop(FIT.ok)).toBe(0);
    expect(fitDrop(50)).toBeGreaterThan(0);
    expect(fitDrop(15)).toBeGreaterThan(fitDrop(50));
    const p = of(1).find((x) => x.mainPos === '1B')!;
    expect(posDrop(p, '1B')).toBe(0);
    expect(posDrop(p, 'C')).toBeGreaterThan(5);
    expect([posDrop(p, 'DH'), posDrop(p, 'PH')]).toEqual([0, 0]);
  });

  it('能力の高い打者でも、合わない位置では安打も本塁打も減り、三振が増える', () => {
    const pit = { velocity: 60, control: 60, breaking: 60, throws: 'R' as const };
    const park = { hr: 1, d: 1, s: 1 };
    const at = (drop: number) => { const [k, , , s, d, t, hr] = paProbabilities({ contact: 88, power: 85, speed: 70, bats: 'L', drop }, pit, 60, park); return { k, hit: s + d + t + hr, hr }; };
    const [ok, ng] = [at(0), at(6)];
    expect(ng.hit).toBeLessThan(ok.hit * 0.95);
    expect(ng.hr).toBeLessThan(ok.hr * 0.75);
    expect(ng.k).toBeGreaterThan(ok.k);
  });

  it('投手は、本職が◎。体力のない中継ぎは先発に向かず、合わない役割では打たれやすい', () => {
    const rp = of(1).find((x) => x.role === 'RP')!;
    const sp = of(1).find((x) => x.role === 'SP')!;
    expect([roleFit(rp, 'RP'), roleFit(sp, 'SP')]).toEqual([100, 100]);
    const weak = { ...rp, pitch: { ...rp.pitch!, stamina: 35 } };
    const tough = { ...rp, pitch: { ...rp.pitch!, stamina: 85 } };
    expect(roleDrop(rp, 'RP')).toBe(0);
    expect(roleDrop(weak, 'SP')).toBeGreaterThan(8);
    // 体力がとても高くても、本職と同じにはならない
    expect(roleDrop(tough, 'SP')).toBeGreaterThan(0);
    expect(roleDrop(tough, 'SP')).toBeLessThan(5);
    // 先発も、球の力がなければ中継ぎに向かない
    const soft = { ...sp, pitch: { ...sp.pitch!, velocity: 60, breaking: 60 } };
    const hard = { ...sp, pitch: { ...sp.pitch!, velocity: 85 } };
    expect(roleDrop(soft, 'RP')).toBeGreaterThan(5);
    expect(roleDrop(hard, 'RP')).toBeLessThan(5);
    expect(roleDrop(soft, 'CL')).toBeGreaterThan(roleDrop(soft, 'RP'));
    const cl = w.players.find((x) => x.role === 'CL')!;
    expect(roleDrop(cl, 'RP')).toBe(0);
    const bat = { contact: 65, power: 65, speed: 60, bats: 'L' as const };
    const k = (drop: number) => paProbabilities(bat, { velocity: 80, control: 80, breaking: 80, throws: 'R', drop }, 60, { hr: 1, d: 1, s: 1 })[0];
    expect(k(6)).toBeLessThan(k(0));
  });

  it('一軍の投手で、本職でない役割を「できる」のは一部だけ', () => {
    const first = w.players.filter((p) => p.pitch && p.level === 'first' && p.teamId != null);
    const share = (from: string, to: 'SP' | 'RP') => { const xs = first.filter((p) => p.role === from); return xs.filter((p) => roleFit(p, to) >= FIT.ok).length / xs.length; };
    expect(share('RP', 'SP')).toBeLessThan(0.3);
    expect(share('SP', 'RP')).toBeLessThan(0.45);
  });

  it('中継ぎばかりで先発を組むと、本職の先発より失点が増える', () => {
    const runs = { SP: 0, RP: 0 };
    const team = (t: number) => of(t).filter((p) => p.level === 'first');
    for (let t = 1; t <= 12; t++) {
      const [me, rival] = [team(t), buildGameTeam(w.teams[t % 12], team((t % 12) + 1), { dh: true })];
      for (const role of ['SP', 'RP'] as const) {
        const top = me.filter((p) => p.role === role).sort((a, b) => overall(b) - overall(a)).slice(0, 5);
        for (let i = 0; i < 60; i++) runs[role] += simulateGame(new Rng(i), buildGameTeam(w.teams[t - 1], me, { dh: true, starter: top[i % top.length] }), rival, { dh: true, month: 6, night: true }).score[1];
      }
    }
    expect(runs.RP).toBeGreaterThan(runs.SP * 1.03);
  });

  it('全員を合わない位置で守らせると、同じ選手でもはっきり弱くなる', () => {
    const [a, b] = [of(1), of(2)];
    const good = buildGameTeam(w.teams[0], a, { dh: true });
    const rival = buildGameTeam(w.teams[1], b, { dh: true });
    // 守備位置だけを入れ替える（打順と選手は同じ）
    const spots = good.lineup.filter((s) => s.pos !== 'DH');
    const bad = { ...good, lineup: good.lineup.map((s) => { if (s.pos === 'DH') return s; const worst = spots.map((x) => x.pos).filter((q) => q !== 'DH' && q !== 'P' && q !== 'PH').sort((x, y) => fitAt(s.player, x as 'C') - fitAt(s.player, y as 'C'))[0]; return { ...s, pos: worst }; }) };
    let [g, n] = [0, 0];
    for (let i = 0; i < 160; i++) {
      const o = { dh: true, month: 6, night: true };
      g += simulateGame(new Rng(i), good, rival, o).score[0];
      n += simulateGame(new Rng(i), bad, rival, o).score[0];
    }
    expect(n).toBeLessThan(g * 0.85);
  });
});
