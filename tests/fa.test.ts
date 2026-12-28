import { beforeAll, describe, expect, it } from 'vitest';
import { ACTIVE_LIST_MIN } from '../src/config/activeDraft';
import { FA_DAYS_PER_YEAR, FA_PROTECT } from '../src/config/fa';
import { activeCandidates, activeChoices, pickActive, submitActiveList, toggleActiveList } from '../src/core/activeDraft';
import { compensation, hasFaRight, protectCandidates, receiveCompensation, resolveFa, submitProtect, unprotected } from '../src/core/fa';
import {
  answerFa, autoActive, autoFa, closeYear, finishActive, finishContracts, finishFa, letDeclareFa, makeOffer, voteActiveDraft,
} from '../src/core/offseason/offseason';
import { sendOffer } from '../src/core/negotiation';
import { overall } from '../src/core/ratings';
import { Rng } from '../src/core/rng';
import { advanceDays, createWorld } from '../src/core/season/advance';
import { runPostseason } from '../src/core/season/postseason';
import type { World } from '../src/core/season/types';
import { rosterOf } from '../src/core/transfer';
import { playDraft, refuseAbroad } from './helpers';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: 60, interleague: { mode: 'none' as const, games: 0 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });

/** 年度を締める直前の世界（1つだけ作って使い回す） */
let base = '';
beforeAll(() => {
  const w = createWorld(11, cfg(), 2027);
  advanceDays(w, 99999);
  runPostseason(w);
  playDraft(w, 2, 0);
  w.finance!.balance = 5e6;
  // FAの仕組みを見るテストなので、他球団のお金も足りることにする
  for (const c of Object.values(w.clubs!)) c.balance = 5e6;
  base = JSON.stringify(w);
});
const closed = (seed = 0): World => {
  const w = JSON.parse(base) as World;
  if (seed) w.rngState = new Rng(seed).state;
  // 自球団の主力2人に、FA権を持たせる
  for (const p of rosterOf(w, w.userTeamId).filter((x) => !x.foreign).sort((a, b) => b.salary - a.salary).slice(0, 2)) p.faDays = 99 * FA_DAYS_PER_YEAR;
  closeYear(w);
  return w;
};
const agreeAll = (w: World) => {
  for (const c of Object.values(w.offseason!.contracts)) for (let i = 0; i < 5 && c.status === 'pending'; i++) makeOffer(w, c.playerId, c.wish);
};
const mineFa = (w: World) => Object.entries(w.offseason!.faInfo!).filter(([, x]) => x.from === w.userTeamId).map(([id]) => Number(id));

describe('FA', () => {
  it('1年に数える日数には上限があり、権利は年数で決まる', () => {
    const w = closed();
    for (const p of w.players.filter((x) => x.teamId != null && !x.foreign)) expect(p.faDays).toBeGreaterThanOrEqual(0);
    const n = Object.keys(w.offseason!.faInfo!).length;
    expect(n).toBeGreaterThan(5);
    expect(n).toBeLessThan(150);
    expect(mineFa(w).length).toBeGreaterThanOrEqual(2);
  });

  it('宣言した自球団の選手が他球団へ移ると、金銭か人的補償を選べる', () => {
    let done = 0;
    for (let seed = 1; seed <= 12 && done < 2; seed++) {
      const w = closed();
      const id = mineFa(w).find((x) => w.offseason!.faInfo![x].rank !== 'C')!;
      expect(letDeclareFa(w, id)).toBeNull();
      agreeAll(w);
      refuseAbroad(w); expect(finishContracts(w)).toBeNull();
      expect(w.offseason!.phase).toBe('fa');
      expect(finishFa(w)).not.toBeNull();
      resolveFa(w, new Rng(seed));
      const fa = w.offseason!.fa!;
      const due = fa.due.find((d) => d.playerId === id);
      if (!due) continue;
      const [moneyOnly, withPlayer] = compensation(w.offseason!.faInfo![id]);
      expect(moneyOnly).toBeGreaterThan(withPlayer);
      const before = w.finance!.balance;
      const pool = unprotected(w, due.to);
      if (done === 0) {
        expect(receiveCompensation(w, id, pool[0].id)).toBeNull();
        expect(pool[0].teamId).toBe(w.userTeamId);
        expect(w.finance!.balance - before).toBe(withPlayer);
      } else {
        expect(receiveCompensation(w, id, null)).toBeNull();
        expect(w.finance!.balance - before).toBe(moneyOnly);
      }
      expect(receiveCompensation(w, id, null)).not.toBeNull();
      done++;
    }
    expect(done).toBe(2);
  });

  it('他球団の選手を獲ると、プロテクトの外から取られるか、金銭を払う。条件を出せるのは2人まで', () => {
    let got = false;
    for (let seed = 1; seed <= 20 && !got; seed++) {
      const w = closed(seed);
      agreeAll(w);
      refuseAbroad(w); finishContracts(w);
      const fa = w.offseason!.fa!;
      const out = fa.list.filter((x) => w.offseason!.faInfo![x.playerId].from !== w.userTeamId);
      if (out.length < 2) continue;
      const terms = (x: { wish: number }, k: number) => ({ salary: Math.round(x.wish * k), years: 4, bonus: 0, firstTeam: true });
      const rng = new Rng(seed);
      expect(sendOffer(w, rng, out[0].playerId, terms(out[0], 0.5))).not.toBeNull();
      expect(sendOffer(w, rng, out[0].playerId, terms(out[0], 2))).toBeNull();
      expect(sendOffer(w, rng, out[1].playerId, terms(out[1], 2))).toBeNull();
      if (out[2]) expect(sendOffer(w, rng, out[2].playerId, terms(out[2], 2))).toContain('2人まで');
      answerFa(w);
      const mine = fa.due.filter((d) => d.to === w.userTeamId);
      if (!mine.length) continue;
      got = true;
      expect(fa.protect!.length).toBe(Math.min(FA_PROTECT, protectCandidates(w).length));
      for (const d of fa.due.filter((x) => x.from === w.userTeamId)) receiveCompensation(w, d.playerId, null);
      // 自球団から出た選手の補償金を受け取った後と比べる
      const before = w.finance!.balance;
      const kept = [...fa.protect!];
      expect(submitProtect(w)).toBeNull();
      expect(w.finance!.balance).toBeLessThan(before + 1);
      for (const id of kept) expect(w.players.find((p) => p.id === id)!.teamId).toBe(w.userTeamId);
      expect(fa.phase).toBe('done');
      // 権利は使い切り、次は4年後
      expect(hasFaRight(w.players.find((p) => p.id === mine[0].playerId)!)).toBe(false);
    }
    expect(got).toBe(true);
  });
});

describe('現役ドラフト', () => {
  const ready = () => {
    const w = closed();
    agreeAll(w);
    refuseAbroad(w); finishContracts(w);
    autoFa(w);
    expect(w.offseason!.phase).toBe('active');
    return w;
  };

  it('どの球団も、1人を獲って1人が出る。助っ人・高年俸・新人は出ない', () => {
    for (const vote of [0, 1, 2, 3, 4]) {
      const w = ready();
      const a = w.offseason!.active!;
      const size = new Map(w.teams.map((t) => [t.id, rosterOf(w, t.id).length]));
      for (const t of w.teams) {
        expect(a.lists[t.id].length).toBeGreaterThanOrEqual(ACTIVE_LIST_MIN);
        const ok = new Set(activeCandidates(w, t.id).map((p) => p.id));
        for (const id of a.lists[t.id]) expect(ok.has(id)).toBe(true);
      }
      expect(submitActiveList(w)).toBeNull();
      const others = Object.entries(a.lists).filter(([t]) => Number(t) !== w.userTeamId).flatMap(([, x]) => x);
      expect(voteActiveDraft(w, a.lists[w.userTeamId][0])).not.toBeNull();
      expect(voteActiveDraft(w, others[vote * 3])).toBeNull();
      if (a.phase === 'pick') {
        const c = activeChoices(w);
        expect(pickActive(w, c[c.length - 1].id)).toBeNull();
      }
      expect(a.phase).toBe('done');
      expect(new Set(a.picks.map((x) => x.teamId)).size).toBe(w.teams.length);
      expect(new Set(a.picks.map((x) => x.from)).size).toBe(w.teams.length);
      for (const x of a.picks) expect(x.from).not.toBe(x.teamId);
      for (const t of w.teams) expect(rosterOf(w, t.id).length).toBe(size.get(t.id));
      expect(finishActive(w)).toBeNull();
      expect(w.offseason!.phase).toBe('roster');
    }
  });

  it('出す選手は、2人以上でないと決められない', () => {
    const w = ready();
    const a = w.offseason!.active!;
    for (const id of [...a.lists[w.userTeamId]]) toggleActiveList(w, id);
    expect(submitActiveList(w)).not.toBeNull();
    const star = rosterOf(w, w.userTeamId).sort((x, y) => overall(y) - overall(x))[0];
    expect(toggleActiveList(w, star.id)).not.toBeNull();
    for (const p of activeCandidates(w, w.userTeamId).slice(0, 2)) expect(toggleActiveList(w, p.id)).toBeNull();
    expect(submitActiveList(w)).toBeNull();
    autoActive(w);
    expect(w.offseason!.phase).toBe('roster');
  });
});
