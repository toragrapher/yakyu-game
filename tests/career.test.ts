import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { careerOf, careerRanking, checkFeats, clubsOf, decideHall, estimatePast, nominateHall, pitchOf, RECORD_KINDS } from '../src/core/career';
import { fullName } from '../src/core/labels';
import { ensureNumbers, freeNumbers, setNumber } from '../src/core/numbers';
import { closeYear, runOffseasonAuto } from '../src/core/offseason/offseason';
import { advanceDays, createWorld } from '../src/core/season/advance';
import { runPostseason } from '../src/core/season/postseason';
import type { World } from '../src/core/season/types';
import { emptyBat, emptyPitch, emptySeason } from '../src/core/season/stats';
import type { GameResult } from '../src/core/sim/types';
import type { Player } from '../src/core/types';
import { transferPlayers } from '../src/core/transfer';
import { upgradeWorld } from '../src/core/upgrade';
import { makeBackup, readBackup, restoreBackup } from '../src/save/backup';
import { loadWorld, saveWorld } from '../src/save/db';
import { playDraft } from './helpers';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: 60, interleague: { mode: 'none' as const, games: 0 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });
const world = (seed: number) => createWorld(seed, cfg(), 2027, 1);
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const mine = (w: World) => w.players.filter((p) => p.teamId === 1 && !p.retired);
const noDupes = (w: World) => { for (const t of w.teams) { const n = w.players.filter((p) => p.teamId === t.id && !p.retired).map((p) => p.no); expect(n.every((x) => x != null)).toBe(true); expect(new Set(n).size).toBe(n.length); } };

describe('年度別と通算の成績', () => {
  it('年度を締めると一軍の成績が残り、通算は推定の分と実際の合計になる。翌年も二重に数えない', () => {
    const w = world(3);
    advanceDays(w, 999);
    runPostseason(w);
    playDraft(w, 2, 0);
    const [id, s] = Object.entries(clone(w.season.stats.first)).filter(([k, x]) => x.bat.h > 20 && mine(w).some((p) => p.id === Number(k))).sort((a, b) => b[1].bat.h - a[1].bat.h)[0];
    const p = w.players.find((x) => x.id === Number(id))!;
    const before = careerOf(w, p);
    closeYear(w);
    expect(p.years!.at(-1)!.y).toBe(2027);
    expect(careerOf(w, p)).toEqual(before);
    expect(before.bat.h).toBe((p.past?.b?.[3] ?? 0) + s.bat.h);
    expect(careerOf(w, p, 1).bat.h).toBe(s.bat.h);
    const best = Math.max(...Object.values(w.season.stats.first).map((x) => x.bat.hr));
    expect(w.records!.season.hr[0].v).toBe(best);
    expect(p.years!.length).toBe(1);
    for (const a of w.offseason!.awards) expect(w.players.find((x) => x.id === a.playerId)!.years!.at(-1)!.a).toContain(a.title);
  });

  it('過去の推定は、同じ選手なら同じ結果で、若い選手ほど少なく、ゲームの乱数を動かさない', () => {
    const w = world(4);
    const state = w.rngState;
    const old = w.players.filter((p) => p.proYears > 10 && !p.pitch && !p.foreign)[0];
    expect(estimatePast(w, old, old.proYears)).toEqual(old.past);
    expect(w.rngState).toBe(state);
    expect(w.players.filter((p) => p.proYears === 0).every((p) => !p.past)).toBe(true);
    const h = (lo: number, hi: number) => { const xs = w.players.filter((p) => !p.pitch && p.age >= lo && p.age <= hi); return xs.reduce((a, p) => a + (p.past?.b?.[3] ?? 0), 0) / xs.length; };
    expect(h(32, 36)).toBeGreaterThan(h(22, 25) * 3);
    // 現実の最高記録（3000本台）を、最初から超えている選手はいない
    expect(careerRanking(w, RECORD_KINDS.find((k) => k.key === 'h')!, false)[0].v).toBeLessThan(3000);
  });

  it('引退して消えた選手も、通算の記録に残る', () => {
    const w = createWorld(5, cfg(), 2027, -1);
    const k = RECORD_KINDS.find((x) => x.key === 'h')!;
    const top = careerRanking(w, k, false)[0];
    for (let i = 0; i < 2; i++) { advanceDays(w, 999); runPostseason(w); const p = w.players.find((x) => x.id === top.id); if (p) p.age = 45; runOffseasonAuto(w); }
    expect(w.players.some((p) => p.id === top.id)).toBe(false);
    expect(careerRanking(w, k, false).some((x) => x.id === top.id)).toBe(true);
    noDupes(w);
  });

  it('記録ができる前のセーブも、年度の途中と年度を締めた後のどちらからでも続けられる', () => {
    const w = world(6);
    advanceDays(w, 999); runPostseason(w); playDraft(w, 2, 0); closeYear(w);
    const strip = clone(w);
    delete strip.records;
    for (const p of strip.players) { delete p.no; delete p.noTeam; delete p.years; delete p.past; delete p.moves; }
    const up = upgradeWorld(strip);
    const p = up.players.find((x) => x.years?.length)!;
    expect(p.years!.map((y) => y.y)).toEqual([2027]);
    noDupes(up);
    const again = JSON.stringify(up);
    expect(JSON.stringify(upgradeWorld(up))).toBe(again);
  });
});

describe('記録の達成', () => {
  const setup = () => {
    const w = world(7);
    const h = mine(w).find((p) => !p.pitch)!;
    const p = mine(w).find((x) => x.pitch)!;
    return { w, h, p, players: new Map(w.players.map((x) => [x.id, x])) };
  };
  const game = (hId: number, pId: number, bat: object, pit: object, over: Partial<GameResult> = {}): GameResult => ({
    awayId: 1, homeId: 2, score: [3, 0], hits: [6, 2], errors: [0, 0], batting: [[{ ...emptyBat(), playerId: hId, order: 1, pos: 'C', ...bat }], []],
    pitching: [[{ ...emptyPitch(), playerId: pId, starter: true, enterLead: 0, decision: null, outs: 27, bf: 30, ...pit }], []], ...over,
  } as unknown as GameResult);

  it('節目をまたいだ試合だけで知らせる', () => {
    const { w, h, p, players } = setup();
    const set = (n: number) => { w.season.stats.first[h.id] = emptySeason(); w.season.stats.first[p.id] = emptySeason(); w.season.stats.first[h.id].bat.h = n; };
    h.past = undefined;
    set(1001);
    expect(checkFeats(w, game(h.id, p.id, { h: 2 }, {}), '2027-05-01', players)).toEqual([expect.stringMatching(new RegExp(`^${fullName(h)}が通算1,000安打を達成しました（.*ファン\\+.*）$`))]);
    set(1002);
    expect(checkFeats(w, game(h.id, p.id, { h: 1 }, {}), '2027-05-02', players)).toEqual([]);
    expect(w.season.news.filter((n) => n.text.startsWith('【記録】'))).toHaveLength(1);
  });

  it('ノーヒットノーラン・完全試合・サイクル安打を見分ける', () => {
    const { w, h, p, players } = setup();
    w.season.stats.first[h.id] = emptySeason(); w.season.stats.first[p.id] = emptySeason();
    expect(checkFeats(w, game(h.id, p.id, {}, { bf: 29 }, { hits: [6, 0] }), 'd', players)[0]).toContain('ノーヒットノーラン');
    expect(checkFeats(w, game(h.id, p.id, {}, { bf: 27 }, { hits: [6, 0] }), 'd', players)[0]).toContain('完全試合');
    expect(checkFeats(w, game(h.id, p.id, {}, { outs: 24, bf: 24 }, { hits: [6, 0] }), 'd', players)).toEqual([]);
    expect(checkFeats(w, game(h.id, p.id, { h: 4, d: 1, t: 1, hr: 1 }, {}), 'd', players)[0]).toContain('サイクル安打');
    expect(checkFeats(w, game(h.id, p.id, { h: 3, d: 1, t: 1, hr: 1 }, {}), 'd', players)).toEqual([]);
  });
});

describe('背番号と殿堂', () => {
  it('番号は重ならず、移籍しても重ならず、使われている番号には変えられない', () => {
    const w = world(8);
    noDupes(w);
    const a = mine(w).filter((p) => p.contract === 'roster').slice(0, 3);
    transferPlayers(w, a.map((player) => ({ player, to: 2 })), '2027-05-01');
    noDupes(w);
    expect(a[0].moves!.at(-1)).toMatchObject({ t: 2, how: 'トレード' });
    const [x, y] = mine(w).filter((p) => p.contract === 'roster');
    expect(setNumber(w, x, y.no!)).not.toBeNull();
    const n = freeNumbers(w, x)[0];
    expect(setNumber(w, x, n)).toBeNull();
    ensureNumbers(w);
    expect(x.no).toBe(n);
  });

  it('長く在籍した名選手だけが候補になり、永久欠番はほかの選手が使えない', () => {
    const w = world(9);
    const p = mine(w).find((x) => x.pitch)!;
    const year = (y: number, t: number) => ({ y, t, p: Object.values({ ...emptyPitch(), g: 25, w: 17, outs: 500 }) });
    p.past = undefined;
    p.years = Array.from({ length: 11 }, (_, i) => year(2027 + i, 2));
    expect(pitchOf(p.years[0].p).w).toBe(17);
    expect(nominateHall(w, p)).toBe(false);
    p.years = Array.from({ length: 11 }, (_, i) => year(2027 + i, 1));
    expect(nominateHall(w, p)).toBe(true);
    const no = p.no!;
    p.retired = true; p.teamId = null;
    decideHall(w, p.id, true, true);
    expect(w.records!.pending).toHaveLength(0);
    expect(w.records!.hall[0].retiredNo).toBe(true);
    const q = mine(w).find((x) => x.contract === 'roster')!;
    expect(freeNumbers(w, q)).not.toContain(no);
  });
});

describe('セーブの控え', () => {
  it('書き出して読み込むと中身が同じで、続きも同じ結果になる', async () => {
    const w = upgradeWorld(world(10));
    advanceDays(w, 5);
    await saveWorld(w, 1);
    const f = await makeBackup(1);
    expect(f.name).toMatch(/^yakyu-\d{8}-\d{4}\.json$/);
    const got = readBackup(f.text);
    expect(JSON.stringify(got.world)).toBe(JSON.stringify(w));
    await restoreBackup(got.world, 2);
    const back = (await loadWorld(2))!.world;
    advanceDays(back, 5); advanceDays(w, 5);
    expect(JSON.stringify(back)).toBe(JSON.stringify(w));
  });

  it('壊れたファイル・別のファイル・新しい版の控えは断る', async () => {
    await saveWorld(world(11), 3);
    const { text } = await makeBackup(3);
    const f = JSON.parse(text);
    expect(() => readBackup(text.slice(0, 5000))).toThrow('壊れている');
    expect(() => readBackup('{"a":1}')).toThrow('このゲームの控えではありません');
    expect(() => readBackup(JSON.stringify({ ...f, version: 99 }))).toThrow('新しい版');
    expect(() => readBackup(JSON.stringify({ ...f, world: { ...f.world, players: [] } }))).toThrow('足りません');
    expect(() => readBackup(JSON.stringify({ ...f, world: { ...f.world, season: { ...f.world.season, stats: undefined } } }))).toThrow('足りません');
  });

  it('所属した球団を古い順に出す。最後が前の所属で、記録のない選手は空', () => {
    const p = (x: Partial<Player>) => ({ draftTeamId: null, ...x }) as Player;
    expect(clubsOf(p({}))).toEqual([]);
    expect(clubsOf(p({ draftTeamId: 3, noTeam: 3 }))).toEqual([3]);
    expect(clubsOf(p({ draftTeamId: 3, noTeam: 5, moves: [{ y: 2027, t: 3, how: '1位で入団' }, { y: 2029, t: 7, how: 'トレード' }, { y: 2030, t: 7, how: '覚醒' }, { y: 2031, t: 5, how: 'FA' }] }))).toEqual([3, 7, 5]);
    expect(clubsOf(p({ draftTeamId: null, noTeam: 1, years: [{ y: 2027, t: 4 }, { y: 2028, t: 4 }], moves: [{ y: 2029, t: 1, how: 'トレード' }] }))).toEqual([4, 1]);
  });
});
