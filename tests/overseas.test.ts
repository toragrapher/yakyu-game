import { describe, expect, it } from 'vitest';
import { ABROAD_ATTACHMENT, ABROAD_COUNT, ABROAD_FA_YEARS, ABROAD_FEE, RETURN_YEARS, REVIVAL } from '../src/config/overseas';
import { FA_DAYS_PER_YEAR } from '../src/config/fa';
import { declinePerYear } from '../src/core/ageing';
import { finishContracts } from '../src/core/offseason/offseason';
import { abroadFee, answerAbroad, closeReturnees, joinReturnees, openAsks, openOverseas, returneeOf, yearOverseas } from '../src/core/overseas';
import { overall } from '../src/core/ratings';
import { Rng } from '../src/core/rng';
import { createWorld } from '../src/core/season/advance';
import type { World } from '../src/core/season/types';
import type { Player } from '../src/core/types';

const world = (seed: number): World => {
  const w = createWorld(seed, { teamCounts: [6, 6], games: 60, interleague: { mode: 'none', games: 0 }, dh: [true, true], postseason: { teams: [3, 3], advantage: true } }, 2027);
  w.offseason = { year: 2027, phase: 'contracts', date: '2027-11-05', awards: [], retired: [], contracts: {}, released: [], faInfo: {} };
  return w;
};
const set = (p: Player, v: number, age: number) => { const c = (p.pitch ?? p.bat) as unknown as Record<string, number>; for (const k of Object.keys(c)) c[k] = v; p.age = age; p.proYears = 8; p.contract = 'roster'; p.growthType = 'normal'; };
/** 自球団の1人だけが海外を目指す世界 */
const asked = (seed: number, change: (p: Player) => void = () => {}) => {
  const w = world(seed);
  for (const p of w.players) if (overall(p) >= 78) set(p, 60, 28);
  const p = w.players.find((x) => x.teamId === w.userTeamId && !x.foreign && x.mainPos !== 'P')!;
  set(p, 85, 27);
  change(p);
  p.abroadWish = true;
  w.offseason!.contracts[p.id] = { playerId: p.id, current: p.salary, wish: p.salary, refused: 0, status: 'agreed', salary: p.salary };
  openOverseas(w, new Rng(1));
  return { w, p };
};

describe('海外リーグへの挑戦', () => {
  it('1年に0〜4人。総合80以上・24〜33歳の日本人だけが選ばれ、他球団には譲渡金が入る', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 30; seed++) {
      const w = world(seed % 3 + 1);
      const ok = w.players.filter((p) => overall(p) >= 80 && p.age >= 24 && p.age <= 33 && !p.foreign).length;
      const money = Object.values(w.clubs!).reduce((s, c) => s + c.balance, 0);
      openOverseas(w, new Rng(seed));
      const n = (w.overseas ?? []).length + (w.offseason!.abroad ?? []).length;
      expect(n).toBeLessThanOrEqual(Math.min(ABROAD_COUNT[1], ok));
      seen.add(n);
      const fees = (w.overseas ?? []).reduce((s, a) => s + abroadFee(a.player), 0);
      expect(Object.values(w.clubs!).reduce((s, c) => s + c.balance, 0) - money).toBe(fees);
      for (const a of w.overseas ?? []) {
        expect([a.player.foreign ?? false, a.from !== w.userTeamId, overall(a.player) >= 80]).toEqual([false, true, true]);
        expect(w.players.some((p) => p.id === a.player.id && p.teamId != null)).toBe(false);
      }
    }
    expect(seen.has(0)).toBe(true);
    expect(seen.size).toBeGreaterThanOrEqual(4);
  });

  it('譲渡金は力が高いほど多く、30歳からは割り引き、上限がある', () => {
    const { p } = asked(1);
    const fee = (v: number, age: number) => { set(p, v, age); return abroadFee(p); };
    expect(fee(80, 27)).toBe(ABROAD_FEE.base);
    expect(fee(85, 27)).toBeGreaterThan(110000);
    expect(fee(85, 31)).toBeLessThan(fee(85, 27));
    expect(fee(99, 27)).toBe(ABROAD_FEE.max);
  });

  it('返事をするまで契約更改を終えられない。認めると譲渡金が入り、チームを離れる', () => {
    const { w, p } = asked(2);
    expect(openAsks(w)).toHaveLength(1);
    expect(finishContracts(w)).toContain('海外リーグ');
    const money = w.finance!.balance;
    const fee = abroadFee(p);
    expect(answerAbroad(w, p.id, 'allow')).toContain('譲渡金');
    expect(w.finance!.balance - money).toBe(fee);
    expect([p.teamId, p.retired, w.offseason!.contracts[p.id]]).toEqual([null, true, undefined]);
    expect(w.overseas!.at(-1)!.player.id).toBe(p.id);
    expect(openAsks(w)).toHaveLength(0);
    expect(finishContracts(w)).toBeNull();
  });

  it('待ってもらうと来年また希望し、認めないと愛着が大きく下がる。どちらもチームに残る', () => {
    const a = asked(3, (p) => { p.attachment = 60; });
    answerAbroad(a.w, a.p.id, 'wait');
    expect([a.p.teamId, a.p.attachment, a.p.abroadWish]).toEqual([a.w.userTeamId, 60 + ABROAD_ATTACHMENT.wait, true]);
    delete a.w.offseason!.abroad;
    openOverseas(a.w, new Rng(5));
    expect(openAsks(a.w).map((x) => x.playerId)).toContain(a.p.id);
    const b = asked(3, (p) => { p.attachment = 60; });
    answerAbroad(b.w, b.p.id, 'refuse');
    expect([b.p.teamId, b.p.attachment, b.p.abroadWish]).toEqual([b.w.userTeamId, 60 + ABROAD_ATTACHMENT.refuse, undefined]);
  });

  it('日数が9年分たまった選手は譲渡金なし。引き留めは愛着が高いほどうまくいく', () => {
    const rate = (attachment: number) => {
      let stay = 0;
      for (let i = 0; i < 60; i++) {
        const { w, p } = asked(4, (x) => { x.faDays = ABROAD_FA_YEARS * FA_DAYS_PER_YEAR; x.attachment = attachment; x.personality = 'mypace'; });
        expect(openAsks(w)[0]).toMatchObject({ free: true, fee: 0 });
        w.rngState = i * 7919 + 1;
        answerAbroad(w, p.id, 'persuade');
        if (p.teamId === w.userTeamId) stay++; else expect(w.overseas!.at(-1)!.player.id).toBe(p.id);
      }
      return stay / 60;
    };
    expect(rate(90)).toBeGreaterThan(rate(20) + 0.2);
  });
});

describe('海外からの復帰', () => {
  /** age 歳で帰るまでの、力の落ち方 */
  const back = (age: number, n: number) => {
    const out: { drop: number; revive: boolean }[] = [];
    for (let i = 0; i < n; i++) {
      const { w, p } = asked(5);
      set(p, 85, age - 2);
      answerAbroad(w, p.id, 'allow');
      const rng = new Rng(i + 1);
      for (let y = 1; y <= 2; y++) { w.season.year = 2027 + y; w.offseason!.year = 2027 + y; delete w.offseason!.returnees; yearOverseas(w, rng); }
      const r = w.offseason!.returnees?.find((x) => x.player.id === p.id);
      if (r) out.push({ drop: 85 - overall(r.player), revive: r.player.secondWind != null });
    }
    return out;
  };
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

  it('2年は帰らない。帰るときの年齢が高いほど、力が大きく落ちている', () => {
    const { w, p } = asked(5);
    answerAbroad(w, p.id, 'allow');
    yearOverseas(w, new Rng(1));
    expect(w.overseas![0].player.age).toBe(27);
    for (let y = 1; y < RETURN_YEARS; y++) { w.season.year++; yearOverseas(w, new Rng(1)); }
    expect(w.offseason!.returnees).toBeUndefined();
    const young = back(31, 400).filter((x) => !x.revive).map((x) => x.drop);
    const mid = back(34, 200).filter((x) => !x.revive).map((x) => x.drop);
    const old = back(37, 100).filter((x) => !x.revive).map((x) => x.drop);
    expect(mean(young)).toBeLessThan(5);
    expect(mean(mid)).toBeGreaterThan(mean(young) + 3);
    expect(mean(old)).toBeGreaterThan(mean(mid) + 4);
  });

  it('まれに、ほとんど落ちずに帰り、数年は衰えにくい', () => {
    const list = back(36, 400);
    const rev = list.filter((x) => x.revive);
    expect(rev.length / list.length).toBeGreaterThan(0.07);
    expect(rev.length / list.length).toBeLessThan(0.2);
    expect(mean(rev.map((x) => x.drop))).toBeLessThan(mean(list.filter((x) => !x.revive).map((x) => x.drop)) - 4);
    const p = asked(6).p;
    set(p, 80, 36);
    const usual = declinePerYear(p, 'contact');
    p.secondWind = 36 + REVIVAL.years;
    expect(declinePerYear(p, 'contact')).toBeCloseTo(usual * REVIVAL.decline);
    p.age = 36 + REVIVAL.years;
    expect(declinePerYear(p, 'contact')).toBeGreaterThan(usual);
  });

  it('市場に印付きで出て、希望の目安は昔の年俸で決まる。だれも獲らなければ引退する', () => {
    const { w, p } = asked(7, (x) => { x.salary = 30000; });
    answerAbroad(w, p.id, 'allow');
    const a = w.overseas![0];
    w.overseas = [];
    a.player.salary = 25000;
    a.player.retired = false;
    w.offseason!.returnees = [a];
    w.tryout = { pool: [], signed: [], info: {} };
    joinReturnees(w);
    joinReturnees(w);
    expect(w.players.filter((x) => x.id === p.id)).toHaveLength(1);
    expect(returneeOf(w, p.id)).toEqual({ from: w.userTeamId, left: 2027 });
    expect(w.tryout.info![p.id].last).toBe(25000);
    closeReturnees(w);
    expect(w.season.news[0].text).toContain('引退');
  });

  it('海外の選手がいない古いセーブでも、そのまま動く', () => {
    const w = world(8);
    delete w.overseas;
    yearOverseas(w, new Rng(1));
    expect(w.overseas).toBeUndefined();
    expect(openAsks(w)).toEqual([]);
  });
});
