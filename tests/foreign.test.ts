import { describe, expect, it } from 'vitest';
import { FOREIGN_FIRST_TEAM_LIMIT, ROSTER_LIMIT } from '../src/config/league';
import { autoBonus, processTalks, sendOffer } from '../src/core/negotiation';
import { foreignCount, marketClosed, refreshForeignPool } from '../src/core/foreign';
import { openLocker, lockerProblem } from '../src/core/locker';
import { Rng } from '../src/core/rng';
import { advanceDay, createWorld } from '../src/core/season/advance';
import { runOffseasonAuto } from '../src/core/offseason/offseason';
import { runPostseason } from '../src/core/season/postseason';
import type { World } from '../src/core/season/types';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: null, interleague: { mode: 'period' as const, games: 18 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });
const onFirst = (w: World, id: number) => w.players.filter((p) => p.foreign && w.season.firstTeam[id].includes(p.id)).length;

describe('助っ人外国人', () => {
  it('一軍の助っ人は、シーズンを通して4人まで。期限を過ぎると候補は消える', () => {
    const w = createWorld(3, cfg(), 2027);
    refreshForeignPool(w, new Rng(1));
    while (!w.season.finished) {
      advanceDay(w);
      for (const t of w.teams) expect(onFirst(w, t.id)).toBeLessThanOrEqual(FOREIGN_FIRST_TEAM_LIMIT);
    }
    expect(w.foreign).toBeUndefined();
    expect(marketClosed(w)).not.toBeNull();
  });

  it('合意すると契約金をその場で払い、支配下に入る。資金や枠が足りないと条件を出せない', () => {
    const w = createWorld(4, cfg(), 2027);
    refreshForeignPool(w, new Rng(1));
    const p = w.foreign!.candidates[0];
    const terms = { salary: p.salary * 2, years: 3, bonus: p.salary, firstTeam: true };
    const rng = new Rng(1);
    w.finance!.balance = -1e7;
    expect(sendOffer(w, rng, p.id, terms)).toContain('資金');
    w.finance!.balance = 1e7;
    const mine = () => w.players.filter((x) => x.teamId === w.userTeamId && x.contract === 'roster' && !x.retired);
    const cut = mine().filter((x) => x.level !== 'first');
    while (mine().length < ROSTER_LIMIT) { const q = w.players.find((x) => x.teamId === 2 && x.contract === 'roster')!; q.teamId = w.userTeamId; }
    expect(sendOffer(w, rng, p.id, terms)).toContain('70人');
    while (mine().length >= ROSTER_LIMIT) cut.pop()!.teamId = null;
    const n = foreignCount(w, w.userTeamId);
    expect(sendOffer(w, rng, p.id, terms)).toBeNull();
    const before = w.finance!.balance;
    processTalks(w, rng, '2027-05-01');
    expect(w.talks![p.id].status).toBe('signed');
    expect(w.finance!.balance).toBe(before - autoBonus('foreign', terms.salary));
    expect(p.salary).toBe(terms.salary);
    expect(foreignCount(w, w.userTeamId)).toBe(n + 1);
    expect(w.foreign!.candidates.some((x) => x.id === p.id)).toBe(false);
    expect(sendOffer(w, rng, p.id, terms)).not.toBeNull();
  });

  it('ロッカーで助っ人を5人一軍に入れると、確定できない', () => {
    const w = createWorld(5, cfg(), 2027);
    const L = openLocker(w);
    expect(lockerProblem(w, L)).toBeNull();
    const extra = w.players.filter((p) => p.teamId === w.userTeamId && p.mainPos !== 'P' && !p.foreign && w.season.firstTeam[w.userTeamId].includes(p.id)).slice(0, 5);
    for (const p of extra) p.foreign = true;
    expect(lockerProblem(w, L)).toContain('助っ人');
  });

  it('AI球団は、オフシーズンの後も支配下70人以内で、助っ人を補う', () => {
    const w = createWorld(6, cfg(), 2027, -1);
    while (!w.season.finished) advanceDay(w);
    runPostseason(w);
    runOffseasonAuto(w);
    let total = 0;
    for (const t of w.teams) {
      expect(w.players.filter((p) => p.teamId === t.id && p.contract === 'roster' && !p.retired).length).toBeLessThanOrEqual(ROSTER_LIMIT);
      total += foreignCount(w, t.id);
    }
    expect(total / w.teams.length).toBeGreaterThan(2);
  });
});
