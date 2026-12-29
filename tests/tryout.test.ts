import { describe, expect, it } from 'vitest';
import { ROSTER_LIMIT } from '../src/config/league';
import { autoPick, chooseMethod, finishFounding, startFounding, type NewTeamInput } from '../src/core/founding';
import { autoRoster, autoActive, autoFa, closeYear, finishCamp, finishContracts, finishRoster, releasePlayer, syncFirstYear } from '../src/core/offseason/offseason';
import { advanceDays, createWorld } from '../src/core/season/advance';
import { runPostseason } from '../src/core/season/postseason';
import { TRYOUT_MIN_CATCHERS } from '../src/config/founding';
import { Rng } from '../src/core/rng';
import { autoFillTryout, openingShortfall, signTryout, topUpCatchers, tryoutCandidates, tryoutSigned } from '../src/core/tryout';
import type { LeagueConfig } from '../src/core/types';
import { playDraft, refuseAbroad } from './helpers';

const cfg = (): LeagueConfig => ({
  teamCounts: [6, 6], games: null, interleague: { mode: 'period', games: 18 }, dh: [true, true], postseason: { teams: [3, 3], advantage: true },
});
const team: NewTeamInput = {
  name: '湘南シーガルズ', shortName: '湘南', homePref: '神奈川県',
  stadium: { name: '湘南スタジアム', size: 'normal', fence: 'normal', terrace: false, dome: false, turf: 'natural', seaside: true },
  logo: { shape: 'shield', motif: 'wave', text: 'S', main: '#0b3d91', sub: '#f2a900' }, colorMain: '#0b3d91', colorSub: '#f2a900',
};

function toRosterPhase(method: 'omakase' | 'expansion' | 'tryout', seed = 1) {
  const f = startFounding(seed, 2027, cfg(), 0, team);
  chooseMethod(f, method);
  if (method !== 'omakase') autoPick(f);
  const w = finishFounding(f);
  playDraft(w, 5, 0);
  syncFirstYear(w);
  return w;
}

describe('合同トライアウト（初年度の戦力の整理）', () => {
  it('ドラフトの前には獲れず、戦力の整理で獲れる。すぐに自由契約にすると、1年分の年俸を払う', () => {
    const f = startFounding(1, 2027, cfg(), 0, team);
    chooseMethod(f, 'expansion');
    autoPick(f);
    const w0 = finishFounding(f);
    expect(signTryout(w0, w0.tryout!.pool[0], 'roster')).not.toBeNull();

    const w = toRosterPhase('expansion');
    const c = tryoutCandidates(w)[0];
    expect(signTryout(w, c.id, 'ikusei')).toBeNull();
    expect(c.teamId).toBe(w.userTeamId);
    expect(c.contract).toBe('ikusei');
    expect(tryoutSigned(w).map((p) => p.id)).toContain(c.id);
    const before = w.finance!.balance;
    releasePlayer(w, c.id);
    expect(c.teamId).toBeNull();
    expect(w.finance!.balance).toBe(before - c.salary);
    expect(tryoutCandidates(w).map((p) => p.id)).not.toContain(c.id);
  });

  it('開幕に必要な人数が足りないと戦力の整理を終えられず、おまかせで埋めると終えられる', () => {
    for (const method of ['omakase', 'expansion', 'tryout'] as const) {
      const w = toRosterPhase(method, 3);
      expect(openingShortfall(w).length).toBeGreaterThan(0);
      expect(finishRoster(w)).not.toBeNull();
      autoFillTryout(w);
      expect(openingShortfall(w)).toEqual([]);
      const roster = w.players.filter((p) => p.teamId === w.userTeamId && !p.retired && p.contract === 'roster').length;
      expect(roster).toBeLessThanOrEqual(ROSTER_LIMIT);
      const left = tryoutCandidates(w);
      expect(finishRoster(w)).toBeNull();
      // 獲らなかった候補は、ほかの球団と契約するか、いなくなる
      expect(left.every((p) => p.retired || (p.teamId != null && p.teamId !== w.userTeamId))).toBe(true);
      expect(w.tryout).toBeUndefined();
    }
  });
});

describe('毎年の合同トライアウト', () => {
  it('人数が足りない球団でも、2年目以降の開幕にたどり着ける', () => {
    const w = createWorld(21, { teamCounts: [6, 6], games: null, interleague: { mode: 'period', games: 18 }, dh: [true, true], postseason: { teams: [3, 3], advantage: true } }, 2027);
    advanceDays(w, 99999);
    runPostseason(w);
    playDraft(w, 2, 0);
    closeYear(w);
    // 投手を大きく減らして、交渉をすべて終える
    w.players.filter((p) => p.teamId === w.userTeamId && p.mainPos === 'P').slice(0, 20).forEach((p) => { p.teamId = null; p.retired = true; });
    for (const c of Object.values(w.offseason!.contracts)) c.status = 'agreed';
    refuseAbroad(w); expect(finishContracts(w)).toBeNull();
    autoFa(w);
    autoActive(w);
    expect(w.tryout!.pool.length).toBeGreaterThan(0);
    expect(finishRoster(w)).not.toBeNull();
    autoRoster(w);
    autoFillTryout(w);
    expect(finishRoster(w)).toBeNull();
    expect(finishCamp(w, 'home-farm')).toBeNull();
    expect(w.tryout).toBeUndefined();
    expect(w.season.year).toBe(2028);
  });

  it('捕手の候補が足りなければ足すので、必ず開幕の人数をそろえられる', () => {
    const w = createWorld(3, { teamCounts: [6, 6], games: 60, interleague: { mode: 'none', games: 0 }, dh: [true, true], postseason: { teams: [3, 3], advantage: true } }, 2027);
    const cs = w.players.filter((p) => p.mainPos === 'C' && p.teamId === 2);
    w.tryout = { pool: cs.slice(0, 1).map((p) => p.id), signed: [] };
    cs[0].teamId = null;
    topUpCatchers(w, new Rng(1));
    expect(tryoutCandidates(w).filter((p) => p.mainPos === 'C').length).toBe(TRYOUT_MIN_CATCHERS);
    const n = w.players.length;
    topUpCatchers(w, new Rng(2));
    expect(w.players.length).toBe(n);
  });
});
