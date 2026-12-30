import { describe, expect, it } from 'vitest';
import { FA_DAYS_PER_YEAR } from '../src/config/fa';
import { allGoToFa, faNeed, hasFaRight, unoffered } from '../src/core/fa';
import { aiMultiYear, extendable, faNext, recommended, termView, yearFactor } from '../src/core/multiYear';
import { sendBulk } from '../src/core/negotiation';
import { acceptChance } from '../src/core/offseason/contract';
import { adviseRetire, answerFa, canAdvise, closeYear, finishContracts, makeOffer, releasePlayer } from '../src/core/offseason/offseason';
import { overall } from '../src/core/ratings';
import { Rng } from '../src/core/rng';
import { salaryFor } from '../src/core/salary';
import { advanceDays, createWorld } from '../src/core/season/advance';
import { runPostseason } from '../src/core/season/postseason';
import type { World } from '../src/core/season/types';
import type { Player } from '../src/core/types';
import { upgradeWorld } from '../src/core/upgrade';
import { playDraft, refuseAbroad } from './helpers';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: 60, interleague: { mode: 'none' as const, games: 0 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
/** 年度を締める直前。自球団のお金は十分にある */
const ready = (() => { let w: World | null = null; return () => { if (!w) { w = createWorld(61, cfg(), 2027, 1); w.finance!.balance = 5e6; advanceDays(w, 999); runPostseason(w); playDraft(w, 2, 0); } return clone(w); }; })();
const mine = (w: World) => w.players.filter((p) => p.teamId === 1 && !p.retired && !p.foreign && p.contract === 'roster' && !w.draft!.picks.some((x) => x.playerId === p.id)).sort((a, b) => overall(b) - overall(a));
const right = (p: Player) => { p.faDays = faNeed(p); p.faMark = p.firstTeamDays; };
const settle = (w: World) => { for (const c of Object.values(w.offseason!.contracts)) while (c.status === 'pending') { const r = makeOffer(w, c.playerId, c.wish); if ('error' in r) releasePlayer(w, c.playerId); } refuseAbroad(w); };

describe('FA権を持つ全員がFA交渉へ', () => {
  it('始まる年の前はこれまでの決まり、始まってからは、力に関係なく全員が進む（他球団も同じ）。複数年契約中は出ない', () => {
    for (const from of [2028, 2027]) {
      const w = ready();
      w.faFrom = from;
      const [star, mid, under] = [mine(w)[0], mine(w).at(-1)!, mine(w)[1]];
      for (const p of [star, mid, under]) right(p);
      under.deal = { until: 2029 };
      closeYear(w);
      const all = from === 2027;
      expect(allGoToFa(w)).toBe(all);
      const c = w.offseason!.contracts;
      for (const p of [star, mid].filter((x) => !x.retired && x.teamId === 1)) expect([c[p.id].status, !!c[p.id].auto]).toEqual(all ? ['left', true] : ['pending', false]);
      expect(c[under.id]).toBeUndefined();
      if (!all) continue;
      settle(w);
      const info = Object.entries(w.offseason!.faInfo!).filter(([id, x]) => { const p = w.players.find((q) => q.id === Number(id))!; return !p.retired && p.teamId === x.from && (x.from !== 1 || c[p.id].status === 'left'); }).map(([id]) => Number(id)).sort((a, b) => a - b);
      expect(finishContracts(w)).toBeNull();
      expect(w.offseason!.fa!.list.map((x) => x.playerId).sort((a, b) => a - b)).toEqual(info);
      expect(w.offseason!.fa!.list.some((x) => overall(w.players.find((p) => p.id === x.playerId)!) < 60)).toBe(true);
      expect(w.offseason!.fa!.list.some((x) => x.playerId === under.id)).toBe(false);
    }
  });

  it('FA交渉へ進む前の選手にも、引退を勧めるか自由契約にできる', () => {
    const w = ready();
    w.faFrom = 2027;
    const [a, b] = mine(w).slice(0, 2);
    for (const p of [a, b]) { right(p); p.age = 33; }
    closeYear(w);
    expect(canAdvise(w, a)).toBe(true);
    expect(adviseRetire(w, a.id)).toHaveProperty('result');
    expect(releasePlayer(w, b.id)).toBeNull();
    settle(w);
    expect(finishContracts(w)).toBeNull();
    expect(w.offseason!.fa!.list.some((x) => x.playerId === b.id)).toBe(false);
  });

  it('自球団の選手に残留の条件をまとめて出せる。手を挙げる球団がない選手は、条件を出せば残り、出さなければ自由契約になる', () => {
    const run = (stay: boolean) => {
      const w = ready();
      w.faFrom = 2027;
      // 力の低い選手：ほかの球団の戦力にはならない
      const low = mine(w).filter((p) => p.age < 30).slice(-3);
      for (const p of low) { right(p); for (const k of Object.keys(p.bat) as (keyof typeof p.bat)[]) p.bat[k] = Math.min(p.bat[k], 30); if (p.pitch) for (const k of Object.keys(p.pitch) as (keyof typeof p.pitch)[]) p.pitch[k] = Math.min(p.pitch[k], 30); }
      closeYear(w);
      settle(w);
      finishContracts(w);
      const ids = low.filter((p) => p.teamId === 1).map((p) => p.id);
      expect(unoffered(w)).toEqual(expect.arrayContaining(ids));
      if (stay) { expect(sendBulk(w, new Rng(1), unoffered(w), 0, false, true).sent).toBeGreaterThan(0); expect(unoffered(w)).toEqual([]); }
      answerFa(w);
      return ids.map((id) => w.players.find((p) => p.id === id)!.teamId);
    };
    expect(run(false).every((t) => t == null)).toBe(true);
    // 「条件しだい」と答えても、ほかに手を挙げる球団がなければ、最後の条件で残る
    expect(run(true).every((t) => t === 1)).toBe(true);
  });

  it('前の版のセーブは、契約更改を1回はさんでから始まる', () => {
    const w = ready();
    delete w.faFrom;
    expect(upgradeWorld(clone(w)).faFrom).toBe(2028);
    closeYear(w);
    delete w.faFrom;
    expect(upgradeWorld(clone(w)).faFrom).toBe(2028);
    settle(w);
    finishContracts(w);
    delete w.faFrom;
    expect(upgradeWorld(clone(w)).faFrom).toBe(2029);
    expect(createWorld(1, cfg(), 2030, 1).faFrom).toBe(2031);
  });
});

describe('契約更改での複数年契約', () => {
  it('愛着の低い野心家は単年を強く望んでほぼ受けず、愛着の強い選手は安くても受ける。伸び盛りの選手は高く求める', () => {
    const w = ready();
    const p = mine(w)[3];
    const as = (o: Partial<Player>) => Object.assign(p, o);
    as({ personality: 'ambitious', attachment: 20 });
    expect(termView(w, p)).toBe('short');
    as({ personality: 'loyal', attachment: 85 });
    expect(termView(w, p)).toBe('long');
    // 同じ選手を年齢だけ変えて比べる（主力として出場）
    const cost = (age: number) => { as({ age, salary: 3000 }); return yearFactor(w, p, 4, salaryFor(p)); };
    expect(cost(21)).toBeGreaterThan(cost(29));
    expect(cost(29)).toBeGreaterThan(cost(36));
    expect(yearFactor(w, p, 1, salaryFor(p))).toBe(1);
    // FA権を得る時期をまたぐ契約は、少し高い
    as({ age: 28, faDays: 0 });
    const far = yearFactor(w, p, 3, salaryFor(p));
    as({ faDays: faNeed(p) - FA_DAYS_PER_YEAR });
    expect(yearFactor(w, p, 3, salaryFor(p))).toBeGreaterThan(far);
  });

  it('FA権のない選手にも複数年を出せ、期間中は年俸が変わらず、FA権を得ても出ていかない', () => {
    let signed = 0;
    for (let i = 0; i < 12 && !signed; i++) {
      const w = ready();
      w.faFrom = 2027;
      const p = mine(w).find((x) => x.age <= 30 && !hasFaRight(x))!;
      Object.assign(p, { personality: 'loyal', attachment: 90, faDays: faNeed(p) - FA_DAYS_PER_YEAR, faMark: p.firstTeamDays });
      closeYear(w);
      if (p.teamId !== 1) continue;
      expect(faNext(p)).toBe(true);
      w.rngState += i * 7919;
      const c = w.offseason!.contracts[p.id];
      const salary = Math.round((c.wish * yearFactor(w, p, 3, c.wish) * 1.05) / 10) * 10;
      const r = makeOffer(w, p.id, salary, { years: 3, bonus: 0, firstTeam: false });
      if ('error' in r) throw new Error(r.error);
      if (r.result !== 'agreed') continue;
      signed++;
      expect([p.salary, p.deal]).toEqual([salary, { until: 2030 }]);
      // 次の年：FA権を得ても、契約の間は市場に出ない。終わる前の年には、延長を提案できる
      right(p);
      expect(extendable(p, 2029)).toBe(false);
      expect(extendable(p, 2030)).toBe(true);
    }
    expect(signed).toBe(1);
  });

  it('契約が来年で切れる選手には延長を提案でき、断られても今の契約が続く', () => {
    const seen = new Set<string>();
    // 受けるかどうかは確率なので、乱数を変えて何度か試す
    for (let i = 0; i < 12; i++) {
      const personality = i % 2 ? 'ambitious' as const : 'loyal' as const;
      const w = ready();
      w.rngState += i * 7919;
      const p = mine(w).find((x) => x.age <= 30)!;
      right(p);
      Object.assign(p, { deal: { until: 2028 }, personality, attachment: personality === 'loyal' ? 95 : 5 });
      const now = p.salary;
      closeYear(w);
      const c = w.offseason!.contracts[p.id];
      expect(c.status).toBe('option');
      expect(makeOffer(w, p.id, c.wish)).toHaveProperty('error');
      const r = makeOffer(w, p.id, Math.round(c.wish * 1.6), { years: 4, bonus: 0, firstTeam: false });
      if ('error' in r) throw new Error(r.error);
      seen.add(r.result);
      if (r.result === 'agreed') expect(p.deal).toEqual({ until: 2031 });
      else expect([p.teamId, p.deal, p.salary, c.kept]).toEqual([1, { until: 2028 }, now, true]);
      expect(makeOffer(w, p.id, c.wish, { years: 3, bonus: 0, firstTeam: false })).toHaveProperty('error');
      // 延長をしなくても、契約更改は終えられる
      settle(w);
      expect(finishContracts(w)).toBeNull();
    }
    expect(seen).toEqual(new Set(['agreed', 'refused']));
  });

  it('他球団も、来年FA権を得る主力の一部と複数年契約を結ぶ。単年を望む選手はほぼ受けない', () => {
    const w = ready();
    w.clubs![3].balance = 5e6;
    const ps = w.players.filter((p) => p.teamId === 3 && !p.foreign && p.contract === 'roster').sort((a, b) => overall(b) - overall(a)).slice(0, 8);
    const rate = (o: Partial<Player>) => { let n = 0; for (let i = 0; i < 200; i++) { const p = { ...clone(ps[i % 8]), ...o, faDays: faNeed(ps[i % 8]) - 1 }; if (aiMultiYear(w, new Rng(i), p as Player, 1000, 2028)) { n++; expect(p.deal!.until).toBeGreaterThanOrEqual(2029); } } return n / 200; };
    expect(rate({ personality: 'loyal', attachment: 95 })).toBeGreaterThan(0.5);
    expect(rate({ personality: 'ambitious', attachment: 5 })).toBeLessThan(0.2);
    const p = ps[0];
    expect(recommended(w, { ...p, personality: 'loyal', attachment: 95, faDays: faNeed(p) - 1 })).toBe(true);
    expect(acceptChance(p, 1000, 1000)).toBe(1);
  });
});
