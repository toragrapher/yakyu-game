import { describe, expect, it } from 'vitest';
import { MIN_SALARY_IKUSEI } from '../src/config/budget';
import { AI_KEEP_ALWAYS } from '../src/config/aiClub';
import { aiCutPayroll, worthKeeping } from '../src/core/aiClub';
import { autoActive, autoFa, closeYear, finishContracts, ikuseiChance, ikuseiTries, letDeclareFa, makeOffer, offerIkusei, releasePlayer, userRosterCount } from '../src/core/offseason/offseason';
import { lockedReason } from '../src/core/keep';
import { overall } from '../src/core/ratings';
import { advanceDays, createWorld } from '../src/core/season/advance';
import { runPostseason } from '../src/core/season/postseason';
import type { World } from '../src/core/season/types';
import { answerOffer } from '../src/core/trade';
import { signTryout, tryoutCandidates, tryoutValue } from '../src/core/tryout';
import { playDraft, refuseAbroad } from './helpers';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: 60, interleague: { mode: 'none' as const, games: 0 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const base = (() => { let w: World | null = null; return () => { if (!w) { w = createWorld(41, cfg(), 2027, 1); advanceDays(w, 999); runPostseason(w); playDraft(w, 2, 0); closeYear(w); } return clone(w); }; })();
const settle = (w: World) => {
  for (const c of Object.values(w.offseason!.contracts)) {
    while (c.status === 'pending') { const r = makeOffer(w, c.playerId, c.wish); if ('error' in r) releasePlayer(w, c.playerId); else if (r.result !== 'agreed' && w.offseason!.faInfo?.[c.playerId]) letDeclareFa(w, c.playerId); }
  }
};

describe('契約更改での自由契約と育成契約', () => {
  it('交渉せずに自由契約にでき、その選手の交渉は終わる', () => {
    const w = base();
    const c = Object.values(w.offseason!.contracts).find((x) => x.status === 'pending')!;
    releasePlayer(w, c.playerId);
    expect(c.status).toBe('released');
    expect(makeOffer(w, c.playerId, c.wish)).toHaveProperty('error');
    const n = w.offseason!.released.filter((x) => x.teamId === 1).length;
    settle(w);
    refuseAbroad(w); expect(finishContracts(w)).toBeNull();
    // 自由契約は1回だけ数える
    expect(w.offseason!.released.filter((x) => x.teamId === 1).length - n).toBeLessThanOrEqual(Object.values(w.offseason!.contracts).filter((x) => x.status !== 'agreed').length - 1);
  });

  it('育成契約は、出番がなく力の足りない選手ほど受け、主力とFA権を持つ選手は受けない。1回断られても退団せず、3回で退団する', () => {
    const w = base();
    const ps = Object.values(w.offseason!.contracts).map((c) => w.players.find((p) => p.id === c.playerId)!).filter((p) => !p.foreign && p.contract === 'roster');
    const best = ps.slice().sort((a, b) => overall(b) - overall(a))[0];
    const worst = ps.filter((p) => !w.season.stats.first[p.id] && !w.offseason!.faInfo?.[p.id]).sort((a, b) => overall(a) - overall(b))[0];
    expect(ikuseiChance(w, best)).toBe(0);
    expect(ikuseiChance(w, worst)).toBeGreaterThan(0.6);
    const talk = w.offseason!.contracts[best.id];
    const love = best.attachment;
    expect(offerIkusei(w, best.id)).toEqual({ result: 'refused' });
    // 交渉の1回目と数え、このあとも年俸を提示できる
    expect([best.teamId, talk.status, talk.refused, ikuseiTries(w, best.id)]).toEqual([1, 'pending', 1, 2]);
    expect(best.attachment).toBeLessThan(love);
    expect(offerIkusei(w, best.id)).toEqual({ result: 'refused' });
    expect(offerIkusei(w, best.id)).toEqual({ result: 'left' });
    expect([best.teamId, talk.status]).toEqual([null, 'released']);
    let agreed = false;
    for (let i = 0; i < 20 && !agreed; i++) {
      const x = base();
      x.rngState += i * 7919;
      const p = x.players.find((q) => q.id === worst.id)!;
      const r = offerIkusei(x, p.id);
      if ('error' in r || r.result !== 'agreed') continue;
      agreed = true;
      expect([p.contract, p.salary, x.offseason!.contracts[p.id].status]).toEqual(['ikusei', MIN_SALARY_IKUSEI, 'agreed']);
    }
    expect(agreed).toBe(true);
  });

  it('戦力の整理でも、育成契約を1回断られただけでは退団しない', () => {
    const w = base();
    settle(w); refuseAbroad(w); finishContracts(w); autoFa(w); autoActive(w);
    expect(w.offseason!.phase).toBe('roster');
    const p = w.players.filter((x) => x.teamId === 1 && !x.retired && !x.foreign && !x.deal && x.contract === 'roster' && !lockedReason(w, x)).sort((a, b) => overall(b) - overall(a))[0];
    expect(ikuseiChance(w, p)).toBe(0);
    expect([offerIkusei(w, p.id), p.teamId]).toEqual([{ result: 'refused' }, 1]);
    expect([offerIkusei(w, p.id), p.teamId]).toEqual([{ result: 'refused' }, 1]);
    expect(offerIkusei(w, p.id)).toEqual({ result: 'left' });
    expect(p.teamId).not.toBe(1);
  });
});

describe('他球団の年俸の見直しと合同トライアウト', () => {
  it('お金が足りなくても、力のある選手は自由契約にしない（譲るか減俸で残す）', () => {
    const w = base();
    // 赤字の球団は助っ人から手放すので、日本人選手だけを見る
    const good = new Set(w.players.filter((p) => p.teamId === 2 && !p.retired && !p.foreign && worthKeeping(p)).map((p) => p.id));
    const pay = () => w.players.filter((p) => p.teamId === 2 && !p.retired).reduce((s, p) => s + p.salary, 0);
    const before = pay();
    w.clubs![2].balance = -300000;
    aiCutPayroll(w, 2);
    expect(pay()).toBeLessThan(before);
    for (const id of good) expect(w.players.find((p) => p.id === id)!.retired).toBe(false);
  });

  it('候補に主力級はほとんどおらず、見える評価は本当の値とずれる。獲ったあとは取り消せない', () => {
    const w = base();
    settle(w); refuseAbroad(w); finishContracts(w); autoFa(w); autoActive(w);
    const c = tryoutCandidates(w);
    expect(c.length).toBeGreaterThanOrEqual(50);
    expect(c.filter((p) => overall(p) >= AI_KEEP_ALWAYS + 3).length).toBeLessThanOrEqual(1);
    expect(c.filter((p) => overall(p) >= 60).length).toBeLessThan(c.length * 0.2);
    expect(c.filter((p) => Math.abs(tryoutValue(w, p).now - overall(p)) > 1).length).toBeGreaterThan(c.length * 0.4);
    const p = c.slice().sort((a, b) => a.salary - b.salary)[0];
    while (userRosterCount(w).roster >= 70) releasePlayer(w, w.players.find((x) => x.teamId === 1 && !x.retired && x.contract === 'roster' && !x.pitch && x.mainPos !== 'C')!.id);
    w.finance!.balance = 500000;
    const money = w.finance!.balance;
    expect(signTryout(w, p.id, 'roster')).toBeNull();
    releasePlayer(w, p.id);
    expect(w.finance!.balance).toBe(money - p.salary);
    expect(tryoutCandidates(w)).not.toContain(p);
  });

  it('年俸を減らしたい球団からの金銭トレードは、出す選手なしで受けられる', () => {
    const w = base();
    settle(w); refuseAbroad(w); finishContracts(w); autoFa(w); autoActive(w);
    const p = w.players.filter((x) => x.teamId === 3 && !x.retired && x.contract === 'roster' && !x.pitch && !x.foreign && x.proYears > 1 && !w.trade?.moved.includes(x.id)).sort((a, b) => a.salary - b.salary)[0];
    w.finance!.balance = 500000;
    w.trade!.offers = [{ teamId: 3, give: [], get: [p.id], cash: 1000, sale: true }];
    while (userRosterCount(w).roster >= 70) releasePlayer(w, w.players.find((x) => x.teamId === 1 && !x.retired && x.contract === 'roster' && !x.pitch && x.mainPos !== 'C')!.id);
    const money = w.finance!.balance;
    expect(answerOffer(w, 0, true)).toBeNull();
    expect(p.teamId).toBe(1);
    expect(w.finance!.balance).toBe(money - 1000);
  });
});
