import { describe, expect, it } from 'vitest';
import { STYLES } from '../src/config/tactics';
import { Rng } from '../src/core/rng';
import { createWorld } from '../src/core/season/advance';
import { levelPlayers, makeGameTeam } from '../src/core/season/gameTeam';
import type { Coach, World } from '../src/core/season/types';
import { simulateGame } from '../src/core/sim/game';
import { buildGameTeam } from '../src/core/sim/lineup';
import { badFit, chooseAiTactics, fitOf, goodFit, headOf, matchTactics } from '../src/core/tactics';
import { coachCost, coachFactor, hireCoach } from '../src/core/training';
import type { Tactics } from '../src/core/types';
import { upgradeWorld } from '../src/core/upgrade';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: 60, interleague: { mode: 'none' as const, games: 0 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });
const world = (seed: number) => createWorld(seed, cfg(), 2027, 1);
const T = (offense: Tactics['offense'], pitching: Tactics['pitching'] = 'normal'): Tactics => ({ offense, pitching });

describe('ヘッドコーチと采配の相性', () => {
  it('得意な方針なら上がり、同じ種類の別の方針なら下がり、標準といないときは変わらない', () => {
    const h = { style: 'speed' as const, skill: 60 };
    expect(fitOf(h, T('speed'))).toEqual({ offense: goodFit(60), pitching: 0 });
    expect(fitOf(h, T('slugging')).offense).toBe(badFit(60));
    expect(fitOf(h, T('normal', 'quickHook'))).toEqual({ offense: 0, pitching: 0 });
    expect(fitOf(undefined, T('speed'))).toEqual({ offense: 0, pitching: 0 });
    const p = { style: 'longStart' as const, skill: 60 };
    expect(fitOf(p, T('slugging', 'longStart')).pitching).toBeGreaterThan(0);
    expect(fitOf(p, T('slugging', 'quickHook')).pitching).toBeLessThan(0);
    // 指導力が高いほど、合うときは大きく、合わないときは軽い
    expect(goodFit(80)).toBeGreaterThan(goodFit(50));
    expect(badFit(80)).toBeGreaterThan(badFit(50));
  });

  it('全球団に最初から1人いて、候補から雇える。年俸はかかるが、選手の伸びには影響しない', () => {
    const w = world(3);
    for (const t of w.teams) expect(STYLES).toContain(headOf(w, t.id)!.style);
    const p = w.players.find((x) => x.teamId === 1 && !x.pitch)!;
    const before = coachFactor(w, p, 'power');
    const cost = coachCost(w);
    w.offseason = {} as World['offseason'];
    const next = w.club!.coachPool!.find((x) => x.kind === 'head')!;
    const old = headOf(w)!.salary;
    expect(hireCoach(w, next.id, 1e9)).toBeNull();
    expect(headOf(w)!.id).toBe(next.id);
    expect(coachCost(w) - cost).toBe(next.salary - old);
    expect(coachFactor(w, p, 'power')).toBe(before);
  });

  it('一軍の試合にだけ効き、名前は自球団にだけ付く', () => {
    const w = world(4);
    const h = headOf(w)!;
    w.season.settings[1].tactics = matchTactics(T('normal'), h.style!);
    const [me, other] = [w.teams.find((t) => t.id === 1)!, w.teams.find((t) => t.id === 2)!];
    const gt = makeGameTeam(w, me, 'first', true)!;
    expect(gt.fit!.offense + gt.fit!.pitching).toBe(goodFit(h.skill));
    expect(gt.headName).toBe(h.name);
    expect(makeGameTeam(w, me, 'farm', true)!.fit).toBeUndefined();
    expect(makeGameTeam(w, other, 'first', true)!.headName).toBeUndefined();
  });

  it('合っていれば得点が増え、合っていなければ減る（効果を大きくして確かめる）', () => {
    const w = world(5);
    const [a, b] = w.teams;
    const runs = (offense: number) => {
      const rng = new Rng(9);
      let n = 0;
      const home = { ...buildGameTeam(a, levelPlayers(w, a.id, 'first'), { dh: true, tactics: T('slugging') }), fit: { offense, pitching: 0 } };
      const away = buildGameTeam(b, levelPlayers(w, b.id, 'first'), { dh: true });
      for (let i = 0; i < 1200; i++) n += simulateGame(rng, away, home, { dh: true, month: 6, night: true }).score[1];
      return n;
    };
    const [good, none, bad] = [runs(12), runs(0), runs(-12)];
    expect(good).toBeGreaterThan(none);
    expect(none).toBeGreaterThan(bad);
  });

  it('勝因にヘッドコーチの名前が出るのは、自球団の得意な方針がはまったときだけ', () => {
    const w = world(6);
    const [a, b] = w.teams;
    const base = buildGameTeam(a, levelPlayers(w, a.id, 'first'), { dh: true, tactics: T('slugging') });
    const away = buildGameTeam(b, levelPlayers(w, b.id, 'first'), { dh: true });
    const text = (extra: object) => { const rng = new Rng(3); return Array.from({ length: 300 }, () => { const r = simulateGame(rng, away, { ...base, ...extra }, { dh: true, month: 6, night: true }); return [...r.winReasons, ...r.loseReasons].join(); }).join(); };
    expect(text({ own: true, headName: '山田 太郎', fit: { offense: 1.5, pitching: 0 } })).toContain('山田ヘッドコーチ得意の「打て打て」がはまり');
    expect(text({ own: true, headName: '山田 太郎', fit: { offense: -1, pitching: 0 } })).toContain('山田ヘッドコーチの得意な方針と合わず');
    expect(text({ fit: { offense: 1.5, pitching: 0 } })).not.toContain('打て打て');
  });

  it('他球団も方針を選び、自球団の設定は変えない', () => {
    const w = world(7);
    const mine = JSON.stringify(w.season.settings[1].tactics);
    chooseAiTactics(w, new Rng(1));
    expect(JSON.stringify(w.season.settings[1].tactics)).toBe(mine);
    const rivals = w.teams.filter((t) => t.id !== 1).map((t) => w.season.settings[t.id].tactics);
    expect(rivals.some((t) => t.offense !== 'normal')).toBe(true);
    const fits = w.teams.filter((t) => t.id !== 1).map((t) => { const f = fitOf(headOf(w, t.id), w.season.settings[t.id].tactics); return f.offense + f.pitching; });
    expect(fits.filter((x) => x > 0).length).toBeGreaterThan(fits.filter((x) => x < 0).length);
  });

  it('ヘッドコーチがいない古いセーブには、今の方針が得意な人が入る。退任させた後に読み込んでも戻らない', () => {
    const w = world(8);
    delete w.headReady;
    for (const c of [w.club!, ...Object.values(w.clubs!)]) delete c.coaches!.head;
    w.club!.coachPool = w.club!.coachPool!.filter((x: Coach) => x.kind !== 'head');
    w.season.settings[1].tactics = T('small');
    upgradeWorld(w);
    expect(headOf(w)!.style).toBe('small');
    expect(w.teams.every((t) => headOf(w, t.id))).toBe(true);
    expect(w.club!.coachPool!.some((x) => x.kind === 'head')).toBe(true);
    delete w.club!.coaches!.head;
    upgradeWorld(w);
    expect(headOf(w)).toBeUndefined();
  });
});
