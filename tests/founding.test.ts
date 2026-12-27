import { describe, expect, it } from 'vitest';
import { INITIAL_MEMBERS, ROOKIE_MAX, ROOKIE_RIVAL_MAX, ROOKIE_RIVALS_PER_PICK } from '../src/config/founding';
import { ROSTER_LIMIT } from '../src/config/league';
import { autoPick, canPick, chooseMethod, finishFounding, isRookieCandidate, pick, startFounding, unpick, type NewTeamInput } from '../src/core/founding';
import { overall } from '../src/core/ratings';
import { advanceDays } from '../src/core/season/advance';
import type { LeagueConfig } from '../src/core/types';
import { completeFirstYear } from './helpers';

const cfg = (a = 7, b = 6): LeagueConfig => ({
  teamCounts: [a, b], games: null, interleague: { mode: 'period', games: 18 }, dh: [true, false], postseason: { teams: [3, 3], advantage: true },
});
const team: NewTeamInput = {
  name: '湘南シーガルズ', shortName: '湘南', homePref: '神奈川県',
  stadium: { name: '湘南スタジアム', size: 'normal', fence: 'normal', terrace: false, dome: false, turf: 'natural', seaside: true },
  logo: { shape: 'shield', motif: 'wave', text: 'S', main: '#0b3d91', sub: '#f2a900' }, colorMain: '#0b3d91', colorSub: '#f2a900',
};

describe('球団設立', () => {
  for (const method of ['omakase', 'expansion', 'tryout'] as const) {
    it(`${method}：球団数どおりにでき、全球団が支配下70人以内・試合ができる`, () => {
      const f = startFounding(1, 2027, cfg(), 1, team);
      chooseMethod(f, method);
      if (method !== 'omakase') autoPick(f);
      const w = finishFounding(f);
      expect(w.teams.filter((t) => t.league === 0).length).toBe(7);
      expect(w.teams.filter((t) => t.league === 1).length).toBe(6);
      const me = w.teams.find((t) => t.id === w.userTeamId)!;
      expect(me.league).toBe(1);
      expect(me.name).toBe('湘南シーガルズ');
      // 自球団は、どの方式でもちょうど30人・育成0人で始まる
      const mineNow = w.players.filter((p) => p.teamId === me.id && !p.retired);
      expect(mineNow.length).toBe(INITIAL_MEMBERS);
      expect(mineNow.filter((p) => p.contract === 'ikusei').length).toBe(0);
      expect(w.tryout!.pool.length).toBeGreaterThan(0);
      for (const t of w.teams.filter((x) => x.id !== me.id)) {
        const roster = w.players.filter((p) => p.teamId === t.id && p.contract === 'roster' && !p.retired);
        expect(roster.length).toBeLessThanOrEqual(ROSTER_LIMIT);
        expect(roster.length).toBeGreaterThanOrEqual(60);
        expect(roster.filter((p) => p.mainPos === 'C').length).toBeGreaterThanOrEqual(3);
      }
      // 同名の選手はいない
      const names = w.players.map((p) => `${p.familyName} ${p.givenName}`);
      expect(new Set(names).size).toBe(names.length);
      completeFirstYear(w);
      expect(w.season.firstTeam[me.id].length).toBe(29);
      advanceDays(w, 20);
      expect(w.season.standings.first[me.id].w + w.season.standings.first[me.id].l + w.season.standings.first[me.id].t).toBeGreaterThan(0);
      expect(w.season.standings.farm[me.id].w + w.season.standings.farm[me.id].l + w.season.standings.farm[me.id].t).toBeGreaterThan(0);
    });
  }

  it('エクスパンション：指名の上限と、取り消すと元の球団に戻る', () => {
    const f = startFounding(2, 2027, cfg(), 0, team);
    chooseMethod(f, 'expansion');
    const id = f.pool[0];
    const from = f.players.find((p) => p.id === id)!.teamId;
    expect(pick(f, id)).toBeNull();
    expect(f.players.find((p) => p.id === id)!.teamId).toBe(f.userTeamId);
    unpick(f, id);
    expect(f.players.find((p) => p.id === id)!.teamId).toBe(from);
    autoPick(f);
    expect(f.picks.length).toBe(INITIAL_MEMBERS);
    const other = f.pool.find((x) => !f.picks.includes(x))!;
    expect(canPick(f, other)).not.toBeNull();
  });

  it('トライアウト：合計30人と新人の上限、選び直すと候補が消える', () => {
    const f = startFounding(3, 2027, cfg(), 0, team);
    chooseMethod(f, 'tryout');
    autoPick(f);
    const picked = f.picks.map((id) => f.players.find((p) => p.id === id)!);
    expect(picked.filter((p) => isRookieCandidate(f, p)).length).toBeLessThanOrEqual(ROOKIE_MAX);
    expect(picked.length).toBe(INITIAL_MEMBERS);
    const before = f.players.length;
    chooseMethod(f, 'omakase');
    expect(f.players.length).toBeLessThan(before);
    expect(f.players.filter((p) => p.teamId === f.userTeamId).length).toBe(0);
  });

  it('おまかせ：主力の力は、ほかの球団の平均よりはっきり下になる', () => {
    const gaps = [1, 2, 3].map((seed) => {
      const f = startFounding(seed, 2027, cfg(6, 6), 0, team);
      chooseMethod(f, 'omakase');
      const w = finishFounding(f);
      const top = (id: number) => w.players.filter((p) => p.teamId === id && !p.retired).map(overall).sort((a, b) => b - a).slice(0, 20).reduce((a, b) => a + b, 0) / 20;
      const others = w.teams.filter((t) => t.id !== w.userTeamId).map((t) => top(t.id));
      return top(w.userTeamId) - others.reduce((a, b) => a + b, 0) / others.length;
    });
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    expect(mean).toBeLessThan(-3);
    expect(mean).toBeGreaterThan(-8);
  });

  it('トライアウト：新人を獲るたびに他球団も獲り、同じ選手は獲れない。新人は取り消せないが、自由契約は取り消せる', () => {
    const f = startFounding(5, 2027, cfg(6, 6), 0, team);
    chooseMethod(f, 'tryout');
    const rookies = () => f.pool.map((id) => f.players.find((p) => p.id === id)!).filter((p) => isRookieCandidate(f, p) && p.teamId == null);
    const vet = f.pool.map((id) => f.players.find((p) => p.id === id)!).find((p) => !isRookieCandidate(f, p))!;
    expect(pick(f, vet.id)).toBeNull();
    expect(f.rivals.length).toBe(0);
    unpick(f, vet.id);
    expect(f.picks.length).toBe(0);
    const mine = rookies()[0];
    expect(pick(f, mine.id)).toBeNull();
    expect(f.rivals.length).toBe(ROOKIE_RIVALS_PER_PICK);
    expect(pick(f, f.rivals[0].playerId)).toContain('他球団');
    unpick(f, mine.id);
    expect(f.picks).toEqual([mine.id]);
    autoPick(f);
    const w = finishFounding(f);
    for (const t of w.teams.filter((x) => !x.isUser)) {
      const got = f.rivals.filter((x) => x.teamId === t.id);
      expect(got.length).toBe(ROOKIE_RIVAL_MAX);
      for (const x of got) expect(w.players.find((p) => p.id === x.playerId)!.teamId).toBe(t.id);
    }
  });

  it('30人ちょうどでないと設立を終えられない', () => {
    const f = startFounding(4, 2027, cfg(), 0, team);
    chooseMethod(f, 'expansion');
    autoPick(f);
    unpick(f, f.picks[0]);
    expect(() => finishFounding(f)).toThrow();
  });
});
