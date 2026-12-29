import { describe, expect, it } from 'vitest';
import { MIN_SALARY_IKUSEI, MIN_SALARY_ROSTER } from '../src/config/budget';
import { CONTRACT } from '../src/config/contract';
import { autoPick, chooseMethod, finishFounding, startFounding } from '../src/core/founding';
import { freeIkuseiChance, freePlayers, freeWish, interest, isOwnCut, lastSalary, refreshInterest, settleFree, worryOf } from '../src/core/freeAgents';
import { bulkTerms, processTalks, satisfaction, sendBulk, sendOffer, target, waitingTalks, wishOf } from '../src/core/negotiation';
import { minOffer } from '../src/core/offseason/contract';
import { autoRoster, autoActive, autoFa, bulkAmount, bulkOffer, bulkTargets, closeYear, finishCamp, finishContracts, finishRoster, letDeclareFa, makeOffer, passWeek, releasePlayer, syncFirstYear } from '../src/core/offseason/offseason';
import { overall } from '../src/core/ratings';
import { Rng } from '../src/core/rng';
import { advanceDays, createWorld } from '../src/core/season/advance';
import { runPostseason } from '../src/core/season/postseason';
import type { World } from '../src/core/season/types';
import { emergencyFill, lastCall, openingShortfall, signTryout, suggestFree, tryoutCandidates } from '../src/core/tryout';
import { upgradeWorld } from '../src/core/upgrade';
import { playDraft, refuseAbroad } from './helpers';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: 60, interleague: { mode: 'none' as const, games: 0 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const memo = (make: () => World) => { let w: World | null = null; return () => clone((w ??= make())); };
/** 契約更改に入ったところ */
const contracts = memo(() => { const w = createWorld(51, cfg(), 2027, 1); advanceDays(w, 999); runPostseason(w); playDraft(w, 2, 0); closeYear(w); w.finance!.balance = 900000; return w; });
/** 自由契約交渉に入ったところ */
const market = memo(() => {
  const w = contracts();
  const first = Object.values(w.offseason!.contracts).find((c) => !w.players.find((p) => p.id === c.playerId)!.foreign)!;
  releasePlayer(w, first.playerId);
  for (const c of Object.values(w.offseason!.contracts)) while (c.status === 'pending') { const r = makeOffer(w, c.playerId, c.wish); if (!('error' in r) && r.result !== 'agreed' && w.offseason!.faInfo?.[c.playerId]) letDeclareFa(w, c.playerId); }
  refuseAbroad(w); finishContracts(w); autoFa(w); autoActive(w);
  w.finance!.balance = 900000;
  // 60試合の短い年なので、他球団にも獲れるだけのお金を持たせる
  for (const c of Object.values(w.clubs!)) c.balance = 1500000;
  refreshInterest(w, new Rng(9));
  return w;
});

describe('契約更改の一括提示', () => {
  it('減額の限度を守り、FA権を持つ選手と、あと1回で退団する選手を外す', () => {
    const w = contracts();
    const all = Object.values(w.offseason!.contracts).filter((c) => c.status === 'pending');
    all[0].refused = CONTRACT.maxRefusals - 1;
    const list = bulkTargets(w);
    expect(list).not.toContain(all[0]);
    expect(list.some((c) => w.offseason!.faInfo?.[c.playerId])).toBe(false);
    for (const c of list) expect(bulkAmount(c, 0.25)).toBeGreaterThanOrEqual(minOffer(c.current));
    const n = list.length;
    const r = bulkOffer(w, 0.1);
    expect(r.agreed.length + r.refused.length).toBe(n);
    expect(r.agreed.length).toBeGreaterThan(0);
    expect(r.refused.length).toBeGreaterThan(0);
    // だれも退団させない
    expect(list.some((c) => c.status === 'left')).toBe(false);
    for (const id of r.agreed) expect(w.players.find((p) => p.id === id)!.salary).toBe(w.offseason!.contracts[id].salary);
    const again = contracts();
    expect(bulkOffer(again, 0).refused).toEqual([]);
  });
});

describe('自由契約の選手との交渉', () => {
  it('希望額は今年の年俸より低く、最低年俸を下回らず、週がたつと下がる', () => {
    const w = market();
    const ps = tryoutCandidates(w).filter((p) => lastSalary(w, p) > MIN_SALARY_ROSTER * 2);
    expect(ps.length).toBeGreaterThanOrEqual(5);
    for (const p of ps) { expect(freeWish(w, p)).toBeLessThan(lastSalary(w, p)); expect(freeWish(w, p)).toBeGreaterThanOrEqual(MIN_SALARY_ROSTER); }
    const p = ps.slice().sort((a, b) => lastSalary(w, b) - lastSalary(w, a))[0];
    const before = freeWish(w, p);
    w.offseason!.date = '2028-01-10';
    expect(freeWish(w, p)).toBeLessThan(before);
  });

  it('年が明けると、来年の所属を気にして条件を譲る。関心のある球団が多い選手ほど譲らない', () => {
    const w = market();
    const ps = tryoutCandidates(w).filter((p) => lastSalary(w, p) > MIN_SALARY_ROSTER * 4);
    const setFans = (n: number) => { for (const p of ps) w.tryout!.info![p.id].fans = [2, 3, 4].slice(0, n).map((id) => id); };
    const at = (date: string, n: number) => {
      w.offseason!.date = date;
      setFans(n);
      const wish = ps.map((p) => wishOf(w, p.id));
      // 希望どおりの条件を出したときの満足度（球団の弱さ・新しい球団への不安など、条件以外の不満が残る）
      const calm = ps.map((p, i) => satisfaction(w, p.id, wish[i]));
      return { worry: worryOf(w, ps[0]), salary: ps.reduce((s, p) => s + freeWish(w, p), 0), years: wish.filter((x) => x.years > 1).length, promise: wish.filter((x) => x.firstTeam).length, sour: calm.filter((x) => x < -0.001).length, ikusei: ps.reduce((s, p) => s + freeIkuseiChance(w, p), 0) };
    };
    // 自球団を弱くして、チームの強さへの不満を作る
    Object.assign(w.season.standings.first[1], { w: 15, l: 45 });
    const [dec, jan, late] = [at('2027-12-28', 0), at('2028-01-08', 0), at('2028-01-22', 0)];
    expect([dec.worry, late.worry]).toEqual([0, 1]);
    expect(jan.worry).toBeGreaterThan(0);
    expect(jan.worry).toBeLessThan(1);
    // 毎週の下がり方（6%）だけのときより、はっきり安い
    expect(late.salary).toBeLessThan(dec.salary * 0.94 ** 4 * 0.75);
    expect(dec.years + dec.promise).toBeGreaterThan(0);
    expect(late.years + late.promise).toBe(0);
    expect(dec.sour).toBeGreaterThan(0);
    expect(late.sour).toBe(0);
    expect(late.ikusei).toBeGreaterThan(dec.ikusei);
    const hot = at('2028-01-22', 3);
    expect(hot.worry).toBeCloseTo(0.25);
    expect(hot.salary).toBeGreaterThan(late.salary);
    for (const p of ps) expect(freeWish(w, p)).toBeGreaterThanOrEqual(MIN_SALARY_ROSTER);
  });

  it('回答は5〜9日後に届き、それまで入団しない。合意すると、その年俸で入団する', () => {
    const w = market();
    const p = tryoutCandidates(w).filter((x) => !interest(w, x)).sort((a, b) => freeWish(w, a) - freeWish(w, b))[0];
    expect(sendOffer(w, new Rng(1), p.id, { salary: Math.round(freeWish(w, p) * 1.3), years: 2, bonus: 0, firstTeam: true })).toBeNull();
    expect(p.teamId).toBeNull();
    const t = waitingTalks(w)[0];
    const days = (Date.parse(t.due) - Date.parse(t.sent)) / 86400000;
    expect(days).toBeGreaterThanOrEqual(5);
    expect(days).toBeLessThanOrEqual(9);
    passWeek(w); passWeek(w);
    expect(t.status).toBe('signed');
    expect([p.teamId, p.salary, p.contract]).toEqual([1, t.terms.salary, 'roster']);
    expect(w.offseason!.events!.some((e) => e.playerId === p.id && e.mine && e.to === 1)).toBe(true);
  });

  it('力のある選手ほど他球団が関心を持ち、競合すると他球団に決まることがある。条件が良いほど勝ちやすい', () => {
    const w = market();
    const c = tryoutCandidates(w);
    const [hot, cold] = [c.filter((p) => interest(w, p) > 0), c.filter((p) => !interest(w, p))];
    expect(hot.length).toBeGreaterThan(0);
    const mean = (xs: typeof c) => xs.reduce((s, p) => s + overall(p), 0) / xs.length;
    expect(mean(hot)).toBeGreaterThan(mean(cold));
    const p = hot.slice().sort((a, b) => interest(w, b) - interest(w, a))[0];
    const wins = (mine: number) => { let n = 0; for (let s = 0; s < 40; s++) { const x = clone(w); if (settleFree(x, new Rng(s), x.players.find((q) => q.id === p.id)!, mine).to === 1) n++; } return n; };
    const [bad, good] = [wins(0), wins(0.3)];
    expect(bad).toBeLessThan(40);
    expect(good).toBeGreaterThan(bad);
  });

  it('自球団が自由契約にした選手は市場に出るが、獲り直せない', () => {
    const w = market();
    const own = freePlayers(w).find((p) => isOwnCut(w, p))!;
    expect(own).toBeDefined();
    expect(target(w, own.id)).toBeNull();
    expect(tryoutCandidates(w)).not.toContain(own);
    expect(signTryout(w, own.id, 'roster')).not.toBeNull();
    const p = w.players.find((x) => x.teamId === 1 && !x.retired && !x.foreign && !x.deal && x.contract === 'roster')!;
    releasePlayer(w, p.id);
    expect(freePlayers(w)).toContain(p);
    expect(target(w, p.id)).toBeNull();
  });

  it('育成契約は、力の足りない若手ほど受け、受ければ育成の年俸になる', () => {
    const w = market();
    const c = tryoutCandidates(w).slice().sort((a, b) => overall(a) - overall(b));
    expect(freeIkuseiChance(w, c[0])).toBeGreaterThan(0.8);
    expect(freeIkuseiChance(w, c.at(-1)!)).toBeLessThan(0.4);
    const ids = c.slice(0, 8).map((p) => p.id);
    expect(sendBulk(w, new Rng(3), ids, 0, true).sent).toBe(8);
    passWeek(w); passWeek(w);
    const got = c.slice(0, 8).filter((p) => p.teamId === 1);
    expect(got.length).toBeGreaterThan(3);
    for (const p of got) expect([p.contract, p.salary]).toEqual(['ikusei', MIN_SALARY_IKUSEI]);
  });

  it('まとめて出す条件は、割合の分だけ下がる。他球団も週ごとに獲っていく', () => {
    const w = market();
    const p = tryoutCandidates(w).slice().sort((a, b) => freeWish(w, b) - freeWish(w, a))[0];
    expect(bulkTerms(w, p.id, 0.2).salary / bulkTerms(w, p.id, 0).salary).toBeCloseTo(0.8, 1);
    for (let i = 0; i < 5; i++) passWeek(w);
    expect(Object.values(w.tryout!.taken ?? {}).reduce((a, b) => a + b, 0)).toBeGreaterThan(2);
    for (const t of w.teams) expect(w.players.filter((x) => x.teamId === t.id && !x.retired && x.contract === 'roster').length).toBeLessThanOrEqual(t.id === 1 ? 99 : 70);
  });
});

describe('最初の年と、期限の日', () => {
  const team = { name: '湘南シーガルズ', shortName: '湘南', homePref: '神奈川県', stadium: { name: 'S', size: 'normal' as const, fence: 'normal' as const, terrace: false, dome: false, turf: 'natural' as const, seaside: true }, logo: { shape: 'shield' as const, motif: 'wave' as const, text: 'S', main: '#0b3d91', sub: '#f2a900' }, colorMain: '#0b3d91', colorSub: '#f2a900' };
  it('3つの始め方すべてで、交渉だけで人数がそろうか、期限の日の穴埋めで必ず開幕できる', () => {
    for (const method of ['omakase', 'expansion', 'tryout'] as const) {
      const f = startFounding(61, 2027, cfg(), 0, team);
      chooseMethod(f, method);
      if (method !== 'omakase') autoPick(f);
      const w = finishFounding(f);
      playDraft(w, 5, 1, true);
      syncFirstYear(w);
      const rng = new Rng(5);
      for (let i = 0; i < 9; i++) {
        const ids = suggestFree(w, waitingTalks(w).map((t) => t.playerId));
        if (ids.length) sendBulk(w, rng, ids, 0);
        if (passWeek(w)) break;
      }
      if (openingShortfall(w).length) { expect(lastCall(w)).toBe(true); emergencyFill(w, rng); }
      expect(openingShortfall(w)).toEqual([]);
      autoRoster(w);
      expect(finishRoster(w) ?? finishCamp(w, 'home-farm')).toBeNull();
    }
  });

  it('だれも残っていなくても、期限の日には必ず人数がそろう', () => {
    const w = market();
    w.offseason!.date = '2028-01-31';
    for (const p of freePlayers(w)) p.retired = true;
    for (const p of w.players.filter((x) => x.teamId === 1 && !x.retired && !x.pitch).slice(0, 14)) { p.retired = true; p.teamId = null; }
    expect(openingShortfall(w).length).toBeGreaterThan(0);
    expect(lastCall(w)).toBe(true);
    emergencyFill(w, new Rng(1));
    expect(openingShortfall(w)).toEqual([]);
  });

  it('前の版の、戦力の整理の途中のセーブからも交渉できる', () => {
    const w = market();
    delete w.tryout!.info; delete w.tryout!.taken; delete w.tryout!.log; delete w.offseason!.events;
    const up = upgradeWorld(w);
    refreshInterest(up, new Rng(2));
    const p = tryoutCandidates(up)[0];
    expect(sendOffer(up, new Rng(1), p.id, bulkTerms(up, p.id, 0))).toBeNull();
    processTalks(up, new Rng(2), '2028-01-05');
    expect(up.talks![p.id].status).not.toBe('waiting');
  });
});
