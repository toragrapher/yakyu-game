import { describe, expect, it } from 'vitest';
import { FIRST_TEAM_SIZE, ROSTER_LIMIT } from '../src/config/league';
import { overall } from '../src/core/ratings';
import { Rng } from '../src/core/rng';
import { advanceDays, createWorld } from '../src/core/season/advance';
import { aiJudge, answerOffer, monthlyTradeOffers, proposeTrade, rivalReport, tradeBlocked, tradeValue } from '../src/core/trade';
import { rosterOf } from '../src/core/transfer';
import type { World } from '../src/core/season/types';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: null, interleague: { mode: 'period' as const, games: 18 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });
const make = (seed: number) => {
  const w = createWorld(seed, cfg(), 2027);
  w.finance!.balance = 1e7;
  return w;
};
const best = (w: World, id: number) => rosterOf(w, id).filter((p) => !tradeBlocked(w, p)).sort((a, b) => tradeValue(b) - tradeValue(a));

describe('トレード', () => {
  it('釣り合わない条件は、理由をつけて断られる。3回断られると話を聞かない', () => {
    const w = make(1);
    const mine = best(w, w.userTeamId);
    const plan = { teamId: 2, give: [mine[mine.length - 1].id], get: [best(w, 2)[0].id], cash: 0 };
    for (let i = 0; i < 3; i++) {
      const r = proposeTrade(w, plan);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.reason.length).toBeGreaterThan(5);
    }
    const r = proposeTrade(w, plan);
    expect(!r.ok && r.reason).toContain('もう話ができません');
  });

  it('弱い選手を3人まとめても、主力は獲れない', () => {
    const w = make(2);
    const weak = best(w, w.userTeamId).slice(-6, -3);
    const star = rosterOf(w, 2).filter((p) => !tradeBlocked(w, p)).sort((a, b) => overall(b) - overall(a))[0];
    expect(aiJudge(w, { teamId: 2, give: weak.map((p) => p.id), get: [star.id], cash: 30000 })).not.toBeNull();
  });

  it('成立すると所属が入れ替わり、一軍の人数と支配下の上限が保たれ、年俸は日割りになる', () => {
    const w = make(3);
    advanceDays(w, 60);
    const give = best(w, w.userTeamId).filter((p) => p.level === 'first' && !p.injury)[0];
    const get = best(w, 2).filter((p) => !p.injury && tradeValue(p) < tradeValue(give) * 0.4 && tradeValue(p) > 0)[0];
    const r = proposeTrade(w, { teamId: 2, give: [give.id], get: [get.id], cash: 0 });
    expect(r).toEqual({ ok: true });
    expect(give.teamId).toBe(2);
    expect(get.teamId).toBe(w.userTeamId);
    for (const id of [2, w.userTeamId]) {
      expect(w.season.firstTeam[id].length).toBe(FIRST_TEAM_SIZE);
      expect(new Set(w.season.firstTeam[id]).size).toBe(FIRST_TEAM_SIZE);
      expect(w.season.firstTeam[id].every((x) => w.players.find((p) => p.id === x)!.teamId === id)).toBe(true);
      expect(rosterOf(w, id).length).toBeLessThanOrEqual(ROSTER_LIMIT);
    }
    expect(w.season.leftPay).toBeGreaterThan(0);
    expect(w.season.joinedAt![get.id]).toBeGreaterThan(0);
    expect(tradeBlocked(w, get)).toContain('今年移籍');
    advanceDays(w, 99999);
    expect(w.season.finished).toBe(true);
  });

  it('相手からの打診は、そのまま受けられる', () => {
    const w = make(4);
    const rng = new Rng(9);
    for (let i = 0; i < 30 && !w.trade?.offers.length; i++) monthlyTradeOffers(w, rng);
    const o = w.trade!.offers[0];
    expect(o).toBeTruthy();
    expect(aiJudge(w, o)).toBeNull();
    expect(answerOffer(w, 0, true)).toBeNull();
    expect(w.players.find((p) => p.id === o.get[0])!.teamId).toBe(w.userTeamId);
    expect(w.trade!.offers.length).toBe(0);
  });

  it('期限を過ぎると、トレードはできない', () => {
    const w = make(5);
    while (w.season.schedule.days[w.season.dayIndex].date < '2027-08-02') advanceDays(w, 1);
    const r = proposeTrade(w, { teamId: 2, give: [best(w, w.userTeamId)[0].id], get: [best(w, 2)[20].id], cash: 0 });
    expect(!r.ok && r.reason).toContain('期限');
  });

  it('他球団の選手の報告は、本当の総合を含み、見るたびに変わらない', () => {
    const w = make(6);
    for (const p of rosterOf(w, 3)) {
      const r = rivalReport(w, p);
      expect(r.now[0]).toBeLessThanOrEqual(overall(p) + 1);
      expect(r.now[1]).toBeGreaterThanOrEqual(overall(p) - 1);
      expect(rivalReport(w, p)).toEqual(r);
    }
  });
});
