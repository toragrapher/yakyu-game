import { describe, expect, it } from 'vitest';
import { ROSTER_LIMIT } from '../src/config/league';
import { refreshForeignPool } from '../src/core/foreign';
import { startIkusei, promoteProblem } from '../src/core/ikusei';
import { processTalks, sendOffer, waitingTalks, withdrawOffer } from '../src/core/negotiation';
import { offerRoom, pendingJoins, roomProblem } from '../src/core/room';
import { Rng } from '../src/core/rng';
import { createWorld } from '../src/core/season/advance';
import type { World } from '../src/core/season/types';
import { rosterOf } from '../src/core/transfer';
import { tradeBlocked, tradeProblem } from '../src/core/trade';
import type { LeagueConfig } from '../src/core/types';

const cfg = (): LeagueConfig => ({ teamCounts: [4, 4], games: 30, interleague: { mode: 'none', games: 0 }, dh: [true, true], postseason: { teams: [2, 2], advantage: true } });
/** 支配下の空きが room 人の世界 */
const world = (room: number): World => {
  const w = createWorld(4, cfg(), 2027);
  refreshForeignPool(w, new Rng(1));
  w.finance!.balance = 1e8;
  const mine = () => rosterOf(w, w.userTeamId);
  while (mine().length < ROSTER_LIMIT - room) w.players.find((x) => x.teamId === 2 && x.contract === 'roster')!.teamId = w.userTeamId;
  while (mine().length > ROSTER_LIMIT - room) mine().filter((x) => x.level !== 'first').at(-1)!.teamId = null;
  return w;
};
const offer = (w: World, i: number) => { const p = w.foreign!.candidates[i]; return sendOffer(w, new Rng(i + 1), p.id, { salary: p.salary * 3, years: 3, bonus: 0, firstTeam: true }); };

describe('オファーの数と支配下の枠', () => {
  it('回答待ちの分も数えて、空きの数までしか出せない。取り下げれば、また出せる', () => {
    const w = world(2);
    expect(offerRoom(w)).toBe(2);
    expect([offer(w, 0), offer(w, 1)]).toEqual([null, null]);
    expect([offerRoom(w), pendingJoins(w)]).toEqual([0, 2]);
    expect(offer(w, 2)).toContain(`${ROSTER_LIMIT}人まで`);
    expect(roomProblem(w)).toContain('回答待ち2人');
    withdrawOffer(w, w.foreign!.candidates[0].id);
    expect(offerRoom(w)).toBe(1);
    expect(offer(w, 2)).toBeNull();
    expect(waitingTalks(w)).toHaveLength(2);
  });

  it('全員に受けられても、支配下は70人を超えない', () => {
    const w = world(3);
    for (let i = 0; i < 8; i++) offer(w, i);
    expect(waitingTalks(w)).toHaveLength(3);
    processTalks(w, new Rng(3), '2027-05-01');
    expect(Object.values(w.talks!).filter((t) => t.status === 'signed')).toHaveLength(3);
    expect(rosterOf(w, w.userTeamId)).toHaveLength(ROSTER_LIMIT);
    expect(offer(w, 5)).not.toBeNull();
  });

  it('育成契約のオファーは枠を使わない。自球団からFAになった選手への残留の条件も数えない', () => {
    const w = world(1);
    const talk = (id: number, more: object) => ({ playerId: id, name: '', kind: 'free', terms: { salary: 500, years: 1, bonus: 0, firstTeam: false }, sent: '', due: '', tries: 1, status: 'waiting', message: '', hold: 0, ...more }) as never;
    w.talks = { 1: talk(1, { terms: { salary: 240, years: 1, bonus: 0, firstTeam: false, ikusei: true } }) };
    expect(offerRoom(w)).toBe(1);
    w.offseason = { faInfo: { 2: { from: w.userTeamId }, 3: { from: 2 } } } as never;
    w.talks[2] = talk(2, { kind: 'fa' });
    expect(offerRoom(w)).toBe(1);
    w.talks[3] = talk(3, { kind: 'fa' });
    expect(offerRoom(w)).toBe(0);
  });

  it('育成選手を上げるときと、人数の増えるトレードも、回答待ちの分を引いた空きで決まる', () => {
    const w = world(1);
    const young = w.players.find((p) => p.teamId === w.userTeamId && p.contract === 'ikusei') ?? (() => { const p = rosterOf(w, w.userTeamId).filter((x) => x.level !== 'first')[0]; startIkusei(w, p); w.players.find((x) => x.teamId === 2 && x.contract === 'roster')!.teamId = w.userTeamId; return p; })();
    expect(promoteProblem(w, young)).toBeNull();
    expect(offer(w, 0)).toBeNull();
    expect(promoteProblem(w, young)).toContain('回答待ち1人');
    const give = rosterOf(w, w.userTeamId).filter((p) => p.level !== 'first' && !p.foreign && !tradeBlocked(w, p)).slice(0, 1).map((p) => p.id);
    const get = rosterOf(w, 3).filter((p) => p.level !== 'first' && !p.foreign && !tradeBlocked(w, p)).slice(0, 2).map((p) => p.id);
    expect(tradeProblem(w, { teamId: 3, give, get, cash: 0 })).toContain('回答待ち1人');
  });
});
