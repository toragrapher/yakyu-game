import { answerAbroad, openAsks } from '../src/core/overseas';
import { beforeAll, describe, expect, it } from 'vitest';
import { PROMISE_FINE } from '../src/config/deal';
import { buyout, dealLeft, setDeal } from '../src/core/deal';
import { availableFunds } from '../src/core/finance';
import { marketClosed, refreshForeignPool } from '../src/core/foreign';
import { commitLocker, openLocker, brokenPromises, swapSlots } from '../src/core/locker';
import { autoBonus, knowledge, processTalks, satisfaction, sendOffer, waitingTalks, wishOf, wishView, withdrawOffer } from '../src/core/negotiation';
import { autoActive, autoFa, closeYear, finishCamp, finishContracts, finishRoster, makeOffer, passWeek, releasePlayer } from '../src/core/offseason/offseason';
import { Rng } from '../src/core/rng';
import { advanceDay, advanceDays, createWorld } from '../src/core/season/advance';
import { daysBetween } from '../src/core/season/dates';
import { runPostseason } from '../src/core/season/postseason';
import type { Terms, World } from '../src/core/season/types';
import { autoFillTryout } from '../src/core/tryout';
import { upgradeWorld } from '../src/core/upgrade';
import { playDraft } from './helpers';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: null, interleague: { mode: 'period' as const, games: 18 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });
const mineOf = (w: World) => w.players.filter((p) => p.teamId === w.userTeamId && !p.retired);
const agreeAll = (w: World) => {
  for (const a of openAsks(w)) answerAbroad(w, a.playerId, 'refuse');
  for (const c of Object.values(w.offseason!.contracts)) for (let i = 0; i < 6 && c.status === 'pending'; i++) if ('error' in makeOffer(w, c.playerId, c.wish)) makeOffer(w, c.playerId, c.current);
};

let base = '';
beforeAll(() => {
  const w = createWorld(12, cfg(), 2027);
  advanceDays(w, 99999);
  runPostseason(w);
  playDraft(w, 2, 0);
  w.finance!.balance = 3e6;
  base = JSON.stringify(w);
});
const closed = (): World => { const w = JSON.parse(base) as World; closeYear(w); return w; };

describe('交渉', () => {
  const start = () => {
    const w = createWorld(5, cfg(), 2027);
    refreshForeignPool(w, new Rng(3));
    w.finance!.balance = 5e6;
    for (const p of mineOf(w).filter((x) => x.level !== 'first').slice(0, 5)) p.teamId = null;
    return w;
  };

  it('見える希望は、本当の希望を必ず含む。知識が増えるほど幅が狭まり、わかることが増える', () => {
    const w = start();
    let last = Infinity;
    for (const [scouts, lv] of [[0, 1], [2, 5], [4, 9]]) {
      w.club!.scouts!.overseas = scouts;
      w.club!.facilities.data = lv;
      let width = 0;
      for (const p of w.foreign!.candidates) {
        const v = wishView(w, p.id);
        const wish = wishOf(w, p.id);
        expect(v.salary[0]).toBeLessThanOrEqual(wish.salary);
        expect(v.salary[1]).toBeGreaterThanOrEqual(wish.salary);
        width += (v.salary[1] - v.salary[0]) / wish.salary;
        expect(v.years != null).toBe(scouts >= 2);
        expect(v.outlook).toBe(scouts >= 4);
      }
      expect(width).toBeLessThan(last);
      last = width;
    }
    expect(knowledge(w, 'foreign')).toBeCloseTo(1, 5);
  });

  it('回答は5〜9日後。待っている間はその分の資金が使えず、取り下げると戻る', () => {
    const w = start();
    const rng = new Rng(1);
    const [a, b] = w.foreign!.candidates;
    const t: Terms = { salary: wishOf(w, a.id).salary, years: 1, bonus: 1000, firstTeam: false };
    const funds = availableFunds(w);
    expect(sendOffer(w, rng, a.id, t)).toBeNull();
    const talk = w.talks![a.id];
    const days = daysBetween(talk.sent, talk.due);
    expect(days).toBeGreaterThanOrEqual(5);
    expect(days).toBeLessThanOrEqual(9);
    // 契約金は、出した値に関係なく年俸の20%になる
    expect(talk.terms.bonus).toBe(autoBonus('foreign', t.salary));
    expect(availableFunds(w)).toBe(funds - t.salary - talk.terms.bonus);
    expect(sendOffer(w, rng, a.id, t)).toContain('回答待ち');
    // 残りの資金を超える条件は、別の選手にも出せない
    expect(sendOffer(w, rng, b.id, { ...t, salary: availableFunds(w) + 1 })).toContain('資金');
    processTalks(w, rng, talk.sent);
    expect(talk.status).toBe('waiting');
    withdrawOffer(w, a.id);
    expect(availableFunds(w)).toBe(funds);
    expect(w.talks![a.id]).toBeUndefined();
  });

  it('良い条件なら合意、悪い条件なら打ち切り、惜しければ足りないものを伝える', () => {
    const w = start();
    const rng = new Rng(2);
    const seen = new Set<string>();
    for (const p of w.foreign!.candidates.slice(0, 24)) {
      const wish = wishOf(w, p.id);
      const k = [1.4, 0.92, 0.4][p.id % 3];
      const t = { salary: Math.round(wish.salary * k), years: wish.years, bonus: wish.bonus, firstTeam: wish.firstTeam };
      const s = satisfaction(w, p.id, t);
      if (sendOffer(w, rng, p.id, t)) continue;
      const talk = w.talks![p.id];
      processTalks(w, rng, talk.due);
      seen.add(talk.status);
      if (s > 0.15 && talk.status !== 'signed') expect(talk.message).toContain('支配下');
      if (s < -0.5) expect(talk.status).toBe('over');
      if (talk.status === 'counter') expect(talk.message).toMatch(/望んで|気にして|考えて/);
    }
    expect([...seen].sort()).toEqual(['counter', 'over', 'signed']);
  });

  it('シーズン中の期限（7月31日）に間に合わない条件は出せず、期限の後は交渉もトレードもできない', () => {
    const w = start();
    while (w.season.schedule.days[w.season.dayIndex].date < '2027-07-28') advanceDay(w);
    const p = w.foreign!.candidates[0];
    expect(sendOffer(w, new Rng(1), p.id, { salary: 99999, years: 1, bonus: 0, firstTeam: false })).toContain('間に合いません');
    while (w.season.schedule.days[w.season.dayIndex].date <= '2027-07-31') advanceDay(w);
    expect(marketClosed(w)).toContain('7月31日');
    expect(w.season.news.some((n) => n.text.startsWith('【期限】'))).toBe(true);
  });
});

describe('契約', () => {
  it('複数年契約の間は、年俸が変わらず、契約更改もFA宣言もしない。終わる年に更改へ戻る', () => {
    const w = JSON.parse(base) as World;
    const p = mineOf(w).filter((x) => !x.foreign && x.contract === 'roster' && x.age < 28).sort((a, b) => b.salary - a.salary)[0];
    p.faDays = 99999;
    p.salary = 12340;
    p.deal = { until: 2028 };
    closeYear(w);
    expect(w.offseason!.contracts[p.id]).toBeUndefined();
    expect(w.offseason!.faInfo![p.id]).toBeUndefined();
    expect(p.salary).toBe(12340);
    expect(dealLeft(w, p)).toBe(1);
    const x = JSON.parse(base) as World;
    const q = x.players.find((y) => y.id === p.id)!;
    q.deal = { until: 2027 };
    closeYear(x);
    expect(q.deal).toBeUndefined();
    expect(x.offseason!.contracts[q.id]).toBeDefined();
  });

  it('途中で自由契約にすると、残りの年俸を払う', () => {
    const w = closed();
    const p = mineOf(w).find((x) => x.contract === 'roster' && !x.foreign)!;
    setDeal(w, p, 3);
    expect(p.deal!.until).toBe(2030);
    const cost = buyout(w, p);
    expect(cost).toBe(p.salary * 3);
    const before = w.finance!.balance;
    releasePlayer(w, p.id);
    expect(w.finance!.balance).toBe(before - cost);
  });

  it('一軍確約の選手は自動では二軍に落ちない。手で落とすと、違約金と愛着の低下がある（故障中は例外）', () => {
    const w = createWorld(7, cfg(), 2027);
    const p = mineOf(w).filter((x) => x.level === 'first' && x.mainPos === 'OF').sort((a, b) => a.salary - b.salary)[0];
    setDeal(w, p, 1, true);
    for (const k of ['contact', 'power', 'speed', 'defense'] as const) p.bat[k] = 5;
    for (let i = 0; i < 60; i++) {
      advanceDay(w);
      if (!p.injury) expect(w.season.firstTeam[w.userTeamId].includes(p.id) || !!p.injury).toBe(true);
    }
    delete p.injury;
    if (!w.season.firstTeam[w.userTeamId].includes(p.id)) return;
    const L = openLocker(w);
    const up = mineOf(w).find((x) => x.level === 'farm' && x.mainPos === 'OF' && x.contract === 'roster' && !x.injury)!;
    const slot = L.lineup.findIndex((x) => x.playerId === p.id);
    delete w.season.recallAfter[up.id];
    expect(swapSlots(w, L, slot >= 0 ? { k: 'lineup', i: slot } : { k: 'bench', id: p.id }, { k: 'farm', id: up.id }, '2027-06-30')).toBeNull();
    expect(brokenPromises(w, L).map((x) => x.id)).toEqual([p.id]);
    const before = w.finance!.balance;
    const love = p.attachment;
    expect(commitLocker(w, L, '2027-06-30')).toBeNull();
    expect(w.finance!.balance).toBe(before - Math.round((p.salary * PROMISE_FINE) / 10) * 10);
    expect(p.attachment).toBeLessThan(love);
    expect(w.broken).toEqual(['2027-06-30']);
  });
});

describe('ストーブリーグの日付', () => {
  it('11月5日から翌年1月31日まで、段階ごとに日付が進む。1週間ずつ進むと、FAの行き先も決まっていく', () => {
    const w = closed();
    const off = w.offseason!;
    expect(off.date! >= '2027-11-05').toBe(true);
    expect(marketClosed(w)).toBeNull();
    agreeAll(w);
    expect(finishContracts(w)).toBeNull();
    expect(off.date).toBe('2027-11-15');
    const total = off.fa!.list.length;
    const open = () => off.fa!.list.filter((x) => x.status === 'open').length;
    expect(total).toBeGreaterThan(0);
    expect(passWeek(w)).toBeNull();
    expect(off.date).toBe('2027-11-22');
    const mid = open();
    expect(mid).toBeLessThanOrEqual(total);
    autoFa(w);
    expect(open()).toBe(0);
    expect(off.date).toBe('2027-12-09');
    autoActive(w);
    expect(off.date).toBe('2027-12-10');
    const p = w.foreign!.candidates[0];
    const wish = wishOf(w, p.id);
    expect(sendOffer(w, new Rng(1), p.id, { ...wish, salary: wish.salary * 2 })).toBeNull();
    expect(waitingTalks(w).length).toBe(1);
    passWeek(w);
    passWeek(w);
    expect(waitingTalks(w).length).toBe(0);
    let n = 0;
    while (!passWeek(w)) n++;
    expect(off.date).toBe('2028-01-31');
    expect(n).toBeLessThan(9);
    while (mineOf(w).filter((x) => x.contract === 'roster').length > 70) releasePlayer(w, mineOf(w).filter((x) => x.contract === 'roster' && !x.deal).sort((a, b) => a.salary - b.salary)[0].id);
    autoFillTryout(w);
    expect(finishRoster(w)).toBeNull();
    expect(off.date).toBe('2028-02-01');
    expect(marketClosed(w)).not.toBeNull();
    expect(finishCamp(w, 'home-farm')).toBeNull();
    expect(w.season.year).toBe(2028);
  });

  it('日付ができる前のセーブも、オフのどの段階からでも続けられる', () => {
    const strip = (w: World): World => { const o = JSON.parse(JSON.stringify(w)) as World; delete o.offseason!.date; delete o.talks; delete o.broken; for (const p of o.players) delete p.deal; return upgradeWorld(o); };
    let w = strip(closed());
    expect(w.offseason!.date).toBe('2027-11-05');
    agreeAll(w);
    finishContracts(w);
    w = strip(w);
    expect(w.offseason!.date).toBe('2027-11-15');
    autoFa(w);
    w = strip(w);
    autoActive(w);
    w = strip(w);
    expect(w.offseason!.date).toBe('2027-12-10');
    expect(passWeek(w)).toBeNull();
  });
});
