import { describe, expect, it } from 'vitest';
import { EARLY_CUT_MEMORY, REFUSE_BASE, REFUSE_DEMOTE_SHARE, REFUSE_MAX, REFUSE_PER_CUT, REFUSE_PER_RETIRE, REFUSE_RETIRE_MIN } from '../src/config/draft';
import { IKUSEI_YEARS } from '../src/config/growth';
import { ikuseiDue, ikuseiYears, promoteIkusei } from '../src/core/ikusei';
import { earlyCuts, earlyDemotions, lockedReason, noteEarlyCut, noteRetire, refuseChance, reputation, retirees } from '../src/core/keep';
import { autoActive, autoFa, closeYear, demoteToIkusei, finishContracts, finishRoster, letDeclareFa, makeOffer, offerIkusei, releasePlayer } from '../src/core/offseason/offseason';
import { advanceDays, createWorld } from '../src/core/season/advance';
import { runPostseason } from '../src/core/season/postseason';
import type { World } from '../src/core/season/types';
import { upgradeWorld } from '../src/core/upgrade';
import { playDraft, refuseAbroad } from './helpers';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: 60, interleague: { mode: 'none' as const, games: 0 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
/** 契約更改の前（ドラフトは支配下2人・育成1人）と、戦力の整理に入ったところ */
const closed = (() => { let w: World | null = null; return () => { if (!w) { w = createWorld(41, cfg(), 2027, 1); w.finance!.balance = 2_000_000; advanceDays(w, 999); runPostseason(w); playDraft(w, 2, 1); closeYear(w); } return clone(w); }; })();
const roster = (() => { let w: World | null = null; return () => {
  if (!w) {
    w = closed();
    for (const c of Object.values(w.offseason!.contracts)) while (c.status === 'pending') { const r = makeOffer(w, c.playerId, c.wish); if ('error' in r) releasePlayer(w, c.playerId); else if (r.result !== 'agreed' && w.offseason!.faInfo?.[c.playerId]) letDeclareFa(w, c.playerId); }
    refuseAbroad(w);
    finishContracts(w); autoFa(w); autoActive(w);
  }
  return clone(w);
}; })();
const joined = (w: World) => w.draft!.picks.filter((x) => !x.refused);
const find = (w: World, id: number) => w.players.find((p) => p.id === id)!;

describe('獲ったばかりの選手', () => {
  it('新人と、現役ドラフトで獲った選手は、その冬は自由契約にも育成契約にもできない（他球団も同じ）', () => {
    const w = roster();
    const rookie = find(w, joined(w).find((x) => x.teamId === 1 && !x.ikusei)!.playerId);
    const got = find(w, w.offseason!.active!.picks.find((x) => x.teamId === 1)!.playerId);
    for (const p of [rookie, got]) {
      expect(lockedReason(w, p)).toContain('次の年の契約更改まで');
      expect(releasePlayer(w, p.id)).toBe(lockedReason(w, p));
      expect(demoteToIkusei(w, p.id)).toBe(lockedReason(w, p));
      expect(offerIkusei(w, p.id)).toHaveProperty('error');
      expect([p.teamId, p.contract]).toEqual([1, 'roster']);
    }
    // 他球団の新人と現役ドラフトの選手も、1人も手放されていない
    for (const x of joined(w)) expect(find(w, x.playerId).teamId).toBe(x.teamId);
    for (const x of w.offseason!.active!.picks) expect(find(w, x.playerId).teamId).toBe(x.teamId);
    // 前からいる選手は、これまでどおり手放せる
    const old = w.players.find((p) => p.teamId === 1 && !p.retired && p.contract === 'roster' && !lockedReason(w, p) && !p.deal)!;
    expect(releasePlayer(w, old.id)).toBeNull();
    // 次の年は手放せる
    w.draft = null; w.offseason!.active = undefined;
    expect(releasePlayer(w, rookie.id)).toBeNull();
  });
});

describe('指名拒否', () => {
  it('獲って3年以内の新人を手放すほど起きやすく、古い分と、よそから来た選手・育成の期限の選手は数えない', () => {
    const w = closed();
    w.retirees = {};
    const start = refuseChance(w, 1);
    const mine = w.players.filter((p) => p.teamId === 1 && !p.retired && p.contract === 'roster' && !lockedReason(w, p) && !p.deal);
    const [a, b, c, d] = mine;
    Object.assign(a, { draftTeamId: 1, proYears: 2 });
    Object.assign(b, { draftTeamId: 1, proYears: 3 });
    Object.assign(c, { draftTeamId: 1, proYears: 4 });
    Object.assign(d, { draftTeamId: 5, proYears: 1 });
    const before = earlyCuts(w, 1);
    for (const p of [a, b, c, d]) releasePlayer(w, p.id);
    expect(earlyCuts(w, 1)).toBe(before + 2);
    expect(refuseChance(w, 1)).toBeCloseTo(Math.min(REFUSE_MAX, start + 2 * REFUSE_PER_CUT));
    const ik = w.players.find((p) => p.teamId === 1 && p.contract === 'ikusei' && !lockedReason(w, p))!;
    Object.assign(ik, { draftTeamId: 1, proYears: 3, ikuseiFrom: 2025 });
    noteEarlyCut(w, ik, 1);
    expect(earlyCuts(w, 1)).toBe(before + 2);
    w.offseason!.year += EARLY_CUT_MEMORY;
    expect(earlyCuts(w, 1)).toBe(0);
    expect(reputation(w, 1).word).toBe('良い');
    expect(refuseChance(w, 1)).toBe(REFUSE_BASE);
  });

  it('育成落ちは自由契約の4分の1だけ数え、その後に自由契約にしたら1人分に数え直す', () => {
    const w = closed();
    w.retirees = {}; w.earlyCuts = {};
    const p = w.players.find((x) => x.teamId === 1 && !x.retired && x.contract === 'roster' && !lockedReason(w, x) && !x.deal)!;
    Object.assign(p, { draftTeamId: 1, proYears: 2 });
    expect(demoteToIkusei(w, p.id)).toBeNull();
    expect([earlyCuts(w, 1), earlyDemotions(w, 1)]).toEqual([0, 1]);
    expect(refuseChance(w, 1)).toBeCloseTo(REFUSE_BASE + REFUSE_PER_CUT * REFUSE_DEMOTE_SHARE);
    expect(releasePlayer(w, p.id)).toBeNull();
    expect([earlyCuts(w, 1), earlyDemotions(w, 1)]).toEqual([1, 0]);
    expect(refuseChance(w, 1)).toBeCloseTo(REFUSE_BASE + REFUSE_PER_CUT);
  });

  it('その球団で引退した選手がいるほど起きにくい。下がるのは半分までで、古い分は忘れる', () => {
    const w = closed();
    // 年度を締めたときの引退が、所属していた球団ごとに残っている
    for (const t of w.teams) expect(retirees(w, t.id)).toBe(w.offseason!.retired.filter((r) => r.teamId === t.id).length);
    w.retirees = {};
    w.earlyCuts = { 1: [1, 2, 3, 4].map((id) => ({ y: 2027, id })) };
    const start = refuseChance(w, 1);
    expect(reputation(w, 1).word).toBe('悪い');
    const ps = w.players.slice(0, 14);
    noteRetire(w, ps[0], 1);
    noteRetire(w, ps[0], 1);
    expect(refuseChance(w, 1)).toBeCloseTo(start * (1 - REFUSE_PER_RETIRE));
    for (const p of ps) noteRetire(w, p, 1);
    expect(refuseChance(w, 1)).toBeCloseTo(start * REFUSE_RETIRE_MIN);
    expect(reputation(w, 1)).toEqual({ word: '普通', cuts: 4, demoted: 0, retired: 14 });
    w.offseason!.year += EARLY_CUT_MEMORY;
    expect(retirees(w, 1)).toBe(0);
  });

  it('拒否した選手は入団せず、契約金が戻る', () => {
    const w = createWorld(43, cfg(), 2027, 1);
    w.finance!.balance = 2_000_000;
    advanceDays(w, 999);
    runPostseason(w);
    w.earlyCuts = Object.fromEntries(w.teams.map((t) => [t.id, Array.from({ length: 12 }, (_, i) => ({ y: 2027, id: -i }))]));
    const n = w.players.length;
    playDraft(w, 6, 3);
    const picks = w.draft!.picks;
    const refused = picks.filter((x) => x.refused);
    expect(refused.length / picks.length).toBeGreaterThan(REFUSE_MAX * 0.6);
    expect(refused.length / picks.length).toBeLessThan(REFUSE_MAX * 1.4);
    expect(w.players.length).toBe(n + picks.length - refused.length);
    for (const x of refused) expect(w.players.some((p) => p.id === x.playerId)).toBe(false);
    const paid = w.finance!.ledger.filter((x) => x.label.includes('契約金')).reduce((s, x) => s + x.amount, 0);
    expect(paid).toBe(-picks.filter((x) => x.teamId === 1 && !x.refused).reduce((s, x) => s + x.bonus, 0));
    expect(w.season.news.some((x) => x.text.includes('入団を拒否しました'))).toBe(true);
  });
});

describe('育成は最長3年', () => {
  it('3年を終えた選手がいる間は次へ進めず、支配下に上げるか自由契約にすると進める。上げた選手は、その冬は育成に戻せない', () => {
    const w = roster();
    const rookie = find(w, joined(w).find((x) => x.teamId === 1 && x.ikusei)!.playerId);
    expect(ikuseiYears(w, rookie)).toBe(0);
    const iks = w.players.filter((p) => p.teamId === 1 && !p.retired && p.contract === 'ikusei' && p.id !== rookie.id);
    for (const p of iks) p.ikuseiFrom = 2027;
    const [a, b] = iks;
    a.ikuseiFrom = b.ikuseiFrom = 2027 - IKUSEI_YEARS + 1;
    expect([ikuseiYears(w, a), ikuseiDue(w, a)]).toEqual([IKUSEI_YEARS, true]);
    expect(finishRoster(w)).toContain('育成契約の期限');
    expect(promoteIkusei(w, a.id)).toBeNull();
    expect(a.ikuseiFrom).toBeUndefined();
    expect(demoteToIkusei(w, a.id)).toContain('戻せません');
    expect(releasePlayer(w, b.id)).toBeNull();
    expect(finishRoster(w) ?? '').not.toContain('育成契約の期限');
    // 他球団にも、期限を過ぎた育成選手は残っていない
    expect(w.players.filter((p) => p.teamId != null && !p.retired && p.contract === 'ikusei' && p.teamId !== 1 && ikuseiDue(w, p))).toEqual([]);
  });

  it('数え始める前のセーブ：育成で入団した選手は入団の次の年から、ほかは今の年から数える', () => {
    const w = createWorld(44, cfg(), 2030, 1);
    const [a, b] = w.players.filter((p) => p.teamId === 1 && p.contract === 'ikusei');
    for (const p of [a, b]) delete p.ikuseiFrom;
    a.moves = [{ y: 2028, t: 1, how: '育成2位で入団' }];
    b.moves = [{ y: 2025, t: 1, how: '3位で入団' }];
    upgradeWorld(w);
    expect([a.ikuseiFrom, b.ikuseiFrom]).toEqual([2029, 2030]);
    expect([ikuseiYears(w, a), ikuseiYears(w, b)]).toEqual([1, 0]);
  });
});
