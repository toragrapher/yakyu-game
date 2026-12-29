import { describe, expect, it } from 'vitest';
import { yearEndFans } from '../src/core/gate';
import { answerAbroad, openAsks } from '../src/core/overseas';
import { autoRoster, autoActive, autoFa, closeYear, finishCamp, finishContracts, finishRoster, makeOffer } from '../src/core/offseason/offseason';
import { advanceDays, createWorld } from '../src/core/season/advance';
import { runPostseason } from '../src/core/season/postseason';
import { autoFillTryout } from '../src/core/tryout';
import { upgradeWorld } from '../src/core/upgrade';
import type { World } from '../src/core/season/types';
import { playDraft, refuseAbroad } from './helpers';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: 60, interleague: { mode: 'none' as const, games: 0 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });

/** 前の版のセーブの形にする（あとから増えた記録を取り除く） */
function toOld(w: World): World {
  const o = JSON.parse(JSON.stringify(w)) as World;
  for (const k of ['club', 'clubs', 'foreign', 'trade', 'tenure', 'tryout'] as const) delete o[k];
  for (const k of ['paidMonths', 'payFrom', 'months', 'gameMoney'] as const) delete o.season[k];
  for (const p of o.players) { delete p.foreign; delete p.injury; delete p.faDays; delete p.faMark; delete p.faCount; }
  if (o.offseason) for (const k of ['faInfo', 'fa', 'active', 'growth', 'cutIds'] as const) delete o.offseason[k];
  return o;
}
const finishOff = (w: World) => {
  for (const c of Object.values(w.offseason!.contracts)) while (c.status === 'pending') if ('error' in makeOffer(w, c.playerId, c.wish)) makeOffer(w, c.playerId, c.current);
  for (const a of openAsks(w)) answerAbroad(w, a.playerId, 'refuse');
  refuseAbroad(w); expect(finishContracts(w)).toBeNull();
  autoFa(w);
  autoActive(w);
  autoRoster(w);
  autoFillTryout(w);
  expect(finishRoster(w) ?? finishCamp(w, 'home-farm')).toBeNull();
};

describe('前の版のセーブ', () => {
  it('シーズンの途中・契約更改の途中から、翌年の開幕まで進められる', () => {
    const w = createWorld(7, cfg(), 2027);
    advanceDays(w, 30);
    const mid = upgradeWorld(toOld(w));
    expect(mid.club!.scouts).toBeTruthy();
    advanceDays(mid, 99999);
    runPostseason(mid);
    playDraft(mid, 3, 0);
    closeYear(mid);
    // 年俸は、過ぎた月の分も含めて1年分を払い終える
    expect(mid.season.paidMonths).toBe(7);
    const off = upgradeWorld(toOld(mid));
    expect(off.foreign!.candidates.length).toBeGreaterThan(0);
    finishOff(off);
    expect(off.season.year).toBe(2028);
    expect(off.offseason).toBeNull();
  });
});

describe('ファンの回復', () => {
  it('減ったライト層も増えすぎたライト層も、年度を締めると人気の土台に近づく', () => {
    const w = createWorld(8, cfg(), 2027);
    const f = w.fans![w.userTeamId];
    f.light = 30000;
    yearEndFans(w);
    expect(f.light).toBeGreaterThan(150000);
    expect(f.light).toBeLessThan(400000);
    f.light = 1000000;
    const left = yearEndFans(w);
    // 超えた分の半分が離れるが、基準の人数より少なくはならない
    expect(left).toBeGreaterThan(200000);
    expect(f.light).toBeGreaterThan(400000);
    expect(f.light).toBeLessThan(720000);
  });
});
