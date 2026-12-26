import { describe, expect, it } from 'vitest';
import { FAREWELL, INCENTIVES, PLAY_PROMISE, REQUEST_ATTACHMENT, REQUEST_EXPIRE } from '../src/config/relations';
import { addAlumni, announceRetirements, farewellPlayers, holdFarewell, joinAlumni, lastHomeDate } from '../src/core/farewell';
import { availableFunds } from '../src/core/finance';
import { computeGate } from '../src/core/gate';
import { incentiveKinds, incentiveWorth, pendingIncentives, setIncentive, settleIncentives } from '../src/core/incentive';
import { bulkTerms, satisfaction, sendOffer } from '../src/core/negotiation';
import { closeYear } from '../src/core/offseason/offseason';
import { answerRequest, monthlyRequest, openRequests, processRequests } from '../src/core/requests';
import { Rng } from '../src/core/rng';
import { advanceDays, createWorld } from '../src/core/season/advance';
import { addDays } from '../src/core/season/dates';
import { runPostseason } from '../src/core/season/postseason';
import { emptyBat, emptySeason } from '../src/core/season/stats';
import type { PlayerRequest, RequestKind, World } from '../src/core/season/types';
import type { Player } from '../src/core/types';
import { playDraft } from './helpers';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: 60, interleague: { mode: 'none' as const, games: 0 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });
const world = (seed: number) => createWorld(seed, cfg(), 2027, 1);
const hitter = (w: World, skip = 0) => w.players.filter((p) => p.teamId === 1 && !p.pitch && !p.foreign && p.contract === 'roster' && !p.retired)[skip];
const ask = (w: World, p: Player, kind: RequestKind, date: string): PlayerRequest => { const r: PlayerRequest = { id: 1, playerId: p.id, name: 'テスト', kind, date, words: '', status: 'open' }; w.requests = [r]; return r; };

describe('選手からの相談', () => {
  it('月に1件までで、返事をしていない相談がある間は増えない', () => {
    const w = world(3);
    w.season.dayIndex = 30;
    for (let i = 0; i < 12 && !openRequests(w).length; i++) monthlyRequest(w, new Rng(i), '2027-06-01');
    expect(openRequests(w)).toHaveLength(1);
    for (let i = 0; i < 12; i++) monthlyRequest(w, new Rng(i), '2027-07-01');
    expect(openRequests(w)).toHaveLength(1);
    expect(w.season.news[0].text).toContain('【相談】');
  });

  it('約束を守ると愛着が上がり、破ると大きく下がって、ほかの選手の信用も落ちる', () => {
    const run = (keep: boolean) => {
      const w = world(4);
      const p = hitter(w);
      p.attachment = 50;
      w.season.stats.first[p.id] = emptySeason();
      const today = w.season.schedule.days[0].date;
      const r = ask(w, p, 'play', today);
      answerRequest(w, new Rng(1), 1, 'promise');
      expect(r.status).toBe('promised');
      const start = p.attachment;
      if (keep) { p.firstTeamDays += PLAY_PROMISE.firstDays; w.season.stats.first[p.id].bat.pa += PLAY_PROMISE.pa; }
      processRequests(w, addDays(r.due!, 1));
      return { r, d: p.attachment - start, broken: w.broken?.length ?? 0 };
    };
    const [good, bad] = [run(true), run(false)];
    expect([good.r.status, good.d, good.broken]).toEqual(['done', REQUEST_ATTACHMENT.kept, 0]);
    expect([bad.r.status, bad.d, bad.broken]).toEqual(['broken', REQUEST_ATTACHMENT.broken, 1]);
  });

  it('けがで出られない間は約束の期限が延び、返事をしないと愛着が下がる', () => {
    const w = world(5);
    const p = hitter(w);
    const r = ask(w, p, 'play', '2027-05-01');
    answerRequest(w, new Rng(1), 1, 'promise');
    p.injury = { name: '肉離れ', days: 40 };
    const due = r.due!;
    processRequests(w, addDays(due, 1));
    expect(r.status).toBe('promised');
    expect(r.due! > due).toBe(true);
    const q = hitter(w, 1);
    const before = q.attachment;
    ask(w, q, 'contract', '2027-06-01');
    processRequests(w, addDays('2027-06-01', REQUEST_EXPIRE));
    expect(q.attachment).toBe(Math.max(0, before + REQUEST_ATTACHMENT.ignore));
  });

  it('移籍の約束は、トレードで出すと果たしたことになる', () => {
    const w = world(6);
    const p = hitter(w);
    const r = ask(w, p, 'trade', '2027-05-01');
    answerRequest(w, new Rng(1), 1, 'promise');
    p.teamId = 2;
    processRequests(w, '2027-05-20');
    expect(r.status).toBe('done');
    expect(w.broken ?? []).toEqual([]);
  });
});

describe('出来高払い', () => {
  it('達成したときだけ払い、達成しなければ払わない。使える資金からは先に引いておく', () => {
    const run = (pa: number) => {
      const w = world(7);
      const p = hitter(w);
      setIncentive(w, p, { kind: 'pa', amount: 3000 }, 1);
      expect(p.incentive!.part).toBeUndefined();
      w.season.stats.first[p.id] = { ...emptySeason(), bat: { ...emptyBat(), pa } };
      const paid: number[] = [];
      settleIncentives(w, [], (_, a) => paid.push(a));
      return { paid, left: p.incentive };
    };
    expect(run(INCENTIVES.pa.need).paid).toEqual([-3000]);
    expect(run(INCENTIVES.pa.need - 1).paid).toEqual([]);
    expect(run(10).left).toBeUndefined();
    const w = world(7);
    w.finance!.balance = 9000000;
    const p = hitter(w);
    setIncentive(w, p, { kind: 'pa', amount: 3000 }, 1);
    expect(pendingIncentives(w, 1)).toBe(3000);
    // 途中で入団した年は、残り試合に合わせて条件が軽くなる
    w.season.dayIndex = Math.floor(w.season.schedule.days.length / 2);
    setIncentive(w, p, { kind: 'pa', amount: 3000 }, 1);
    w.season.stats.first[p.id] = { ...emptySeason(), bat: { ...emptyBat(), pa: 210 } };
    const paid: number[] = [];
    settleIncentives(w, [], (_, a) => paid.push(a));
    expect(paid).toEqual([-3000]);
  });

  it('付けられる条件は役割で決まり、交渉では年俸より割り引いて見られる', () => {
    const w = world(8);
    expect(incentiveKinds(hitter(w))).toEqual(['pa', 'hr', 'title']);
    expect(incentiveKinds(w.players.find((p) => p.role === 'SP')!)).toEqual(['ip', 'title']);
    expect(incentiveWorth({ kind: 'pa', amount: 1000 })).toBeLessThan(1000);
    const c = w.foreign?.candidates[0];
    if (!c) return;
    w.finance!.balance = 9000000;
    const t = bulkTerms(w, c.id, 0.1);
    const kind = incentiveKinds(c)[0];
    const plain = satisfaction(w, c.id, t);
    const more = satisfaction(w, c.id, { ...t, incentive: { kind, amount: 3000 } });
    const cash = satisfaction(w, c.id, { ...t, salary: t.salary + 3000 });
    expect(more).toBeGreaterThan(plain);
    expect(more).toBeLessThan(cash);
    expect(sendOffer(w, new Rng(1), c.id, { ...t, incentive: { kind, amount: t.salary * 2 } })).toContain('出来高');
    expect(availableFunds(w)).toBeGreaterThan(0);
  });
});

describe('引退試合と、引退した選手のコーチ', () => {
  const veteran = (w: World) => {
    const p = hitter(w);
    p.age = 38; p.proYears = 18;
    for (const k of ['contact', 'power', 'speed', 'defense'] as const) p.bat[k] = 45;
    p.years = [2024, 2025, 2026].map((y) => ({ y, t: 1, b: [100, 300, 270, 80] }));
    p.past = { n: 14, b: [1500, 5500, 5000, 1700, 250, 20, 150, 700, 650, 400, 40, 800, 90, 40, 20, 30, 90] };
    return p;
  };
  it('9月に功労者だけが引退を表明し、年度を締めると必ず引退する。若い選手は表明しない', () => {
    const w = world(9);
    const p = veteran(w);
    announceRetirements(w, '2027-08-01');
    expect(p.retiring).toBeUndefined();
    announceRetirements(w, '2027-09-01');
    expect(p.retiring).toBeDefined();
    expect(w.players.filter((x) => x.retiring).every((x) => x.teamId === 1 && x.age >= 33)).toBe(true);
    p.bat.contact = 99; p.bat.power = 99;
    advanceDays(w, 999); runPostseason(w); playDraft(w, 2, 0); closeYear(w);
    expect(p.retired).toBe(true);
  });

  it('最後のホームゲームで引退試合を行い、観客とファンと愛着が増える。断れば行わない', () => {
    const run = (game?: boolean) => {
      const w = world(10);
      const p = veteran(w);
      p.retiring = { date: '2027-09-01', ...(game === false ? { game: false } : {}) };
      const last = lastHomeDate(w)!;
      const gate = computeGate(w, new Rng(1), 1, 2, last).attendance;
      const light = w.fans![1].light;
      const mate = hitter(w, 1);
      const love = (mate.attachment = 50);
      holdFarewell(w, addDays(last, -1));
      expect(w.moments ?? []).toHaveLength(0);
      holdFarewell(w, last);
      return { gate, fans: w.fans![1].light - light, love: mate.attachment - love, n: (w.moments ?? []).length, left: farewellPlayers(w).length };
    };
    const [yes, no] = [run(), run(false)];
    expect(yes.gate).toBeGreaterThan(no.gate);
    expect([yes.n, yes.love, yes.left]).toEqual([1, FAREWELL.attachment, 0]);
    expect(yes.fans).toBeGreaterThan(0);
    expect([no.n, no.love, no.fans]).toEqual([0, 0, 0]);
  });

  it('実績のある引退選手は、翌年からコーチの候補に出る。元自球団の選手は年俸が安い。雇うと候補から消える', () => {
    const w = world(11);
    const p = veteran(w);
    const twin = { ...structuredClone(p), id: 999999 };
    addAlumni(w, new Rng(1), [{ player: p, team: 1 }, { player: twin, team: 2 }]);
    expect(w.alumni).toHaveLength(2);
    const n = w.club!.coachPool!.length;
    joinAlumni(w);
    expect(w.club!.coachPool!.length).toBe(n);
    w.season.year = 2028;
    joinAlumni(w);
    expect(w.club!.coachPool!.length).toBe(n + 2);
    const c = w.club!.coachPool!.find((x) => x.ex?.playerId === p.id)!;
    expect(c.name).toContain(p.familyName);
    expect(['batting', 'fielding', 'battery']).toContain(c.kind);
    w.club!.coaches![c.kind] = c;
    w.club!.coachPool = [];
    joinAlumni(w);
    expect(w.club!.coachPool!.map((x) => x.ex!.playerId)).toEqual([999999]);
  });
});
