import { describe, expect, it } from 'vitest';
import { PROSPECT_QUOTA } from '../src/config/draft';
import { ACADEMY } from '../src/config/revenue';
import { scoutReport, startDraft } from '../src/core/draft';
import { annualCosts } from '../src/core/finance';
import { academyFrom, academyPower, logAcademy, monthlyPromo, setLevel } from '../src/core/promo';
import { potentialOverall } from '../src/core/ratings';
import { createWorld } from '../src/core/season/advance';
import type { World } from '../src/core/season/types';
import { playDraft } from './helpers';
import { runPostseason } from '../src/core/season/postseason';
import { advanceDays } from '../src/core/season/advance';

const world = (seed: number): World => {
  const w = createWorld(seed, { teamCounts: [6, 6], games: 20, interleague: { mode: 'none', games: 0 }, dh: [true, true], postseason: { teams: [3, 3], advantage: true } }, 2027);
  w.finance!.balance = 1e7;
  return w;
};
/** 自球団の段階を lv にして、効く年のドラフト候補を作る */
const draftWith = (seed: number, lv: number) => {
  const w = world(seed);
  for (const p of Object.values(w.promos ?? {})) { delete p.academy; delete p.academyLog; }
  (w.promos ??= {})[w.userTeamId] = { events: {}, ad: 0, local: 0, academy: lv };
  w.promos[w.userTeamId].academyLog = { [2027 - ACADEMY.delay]: lv };
  w.draft = null;
  return { w, d: startDraft(w, 2027) };
};

describe('少年野球アカデミー', () => {
  it('段階を変えられるのは開幕前だけ。費用は年度末に払い、コア層が毎月増える', () => {
    const w = world(1);
    expect(setLevel(w, 'academy', 9)).toBeNull();
    expect(w.promos![w.userTeamId].academy).toBe(ACADEMY.max);
    expect(annualCosts(w).find((x) => x.label === '少年野球アカデミー')!.amount).toBe(ACADEMY.cost[5]);
    const core = w.fans![w.userTeamId].core;
    monthlyPromo(w);
    expect(w.fans![w.userTeamId].core - core).toBeGreaterThanOrEqual(ACADEMY.core[5]);
    w.finance!.balance = 0;
    expect(setLevel(w, 'academy', 0)).toBeNull();
    expect(setLevel(w, 'academy', 5)).toContain('足りません');
    advanceDays(w, 1);
    expect(setLevel(w, 'academy', 1)).toContain('シーズンが始まる前');
  });

  it('効果は3年後から。それまでは候補に出ない', () => {
    const w = world(2);
    setLevel(w, 'academy', 3);
    logAcademy(w);
    expect(academyFrom(w)).toBe(2027 + ACADEMY.delay);
    for (const y of [2027, 2028, 2029]) expect(academyPower(w, w.userTeamId, y)).toBe(0);
    expect(academyPower(w, w.userTeamId, 2030)).toBe(3);
  });

  it('有望な候補の総数は変わらず、卒業生は地元の高校生で、初めから幅が狭い', () => {
    let n = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const { w, d } = draftWith(seed, 5);
      const home = w.teams.find((t) => t.id === w.userTeamId)!.homePref;
      expect(d.candidates).toHaveLength(draftWith(seed, 0).d.candidates.length);
      const mine = d.candidates.filter((p) => d.scout[p.id].academy === w.userTeamId);
      n += mine.length;
      for (const p of mine) {
        expect([p.birthPref, p.career, p.age]).toEqual([home, 'highSchool', 18]);
        const wide = (id: number) => scoutReport(d, d.candidates.find((x) => x.id === id)!).abilities.reduce((s, a) => s + a.range[1] - a.range[0], 0);
        const other = d.candidates.find((x) => d.scout[x.id].academy == null && x.mainPos === p.mainPos);
        if (other) expect(wide(p.id)).toBeLessThan(wide(other.id));
      }
    }
    expect(n / 12).toBeGreaterThan(1);
    expect(n / 12).toBeLessThanOrEqual(2);
    expect(PROSPECT_QUOTA.length).toBe(2);
    expect(draftWith(1, 0).d.candidates.every((p) => draftWith(1, 0).d.scout[p.id].academy == null)).toBe(true);
  });

  it('ほかの球団も指名でき、自球団に入れば愛着が高い', () => {
    const { w, d } = draftWith(3, 5);
    advanceDays(w, 999);
    runPostseason(w);
    const p = d.candidates.filter((x) => d.scout[x.id].academy == null).sort((a, b) => potentialOverall(a) - potentialOverall(b))[0];
    // 必ず自球団が獲れるように、力の低い候補をアカデミー出身にして確かめる
    d.scout[p.id].academy = w.userTeamId;
    p.attachment = 30;
    playDraft(w, 1, 0, true);
    for (const x of w.draft!.picks.filter((k) => !k.refused)) {
      const q = w.players.find((y) => y.id === x.playerId)!;
      if (w.draft!.scout[q.id]?.academy === x.teamId) { expect(q.attachment).toBeGreaterThanOrEqual(ACADEMY.attachment); expect(q.moves!.at(-1)!.how).toContain('アカデミー出身'); }
    }
  });
});
