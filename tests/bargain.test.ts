import { describe, expect, it } from 'vitest';
import { ADVISE, BARGAIN } from '../src/config/contract';
import { bargain, bargainWord, regularYears } from '../src/core/bargain';
import { packBat } from '../src/core/career';
import { acceptChance, computeWish } from '../src/core/offseason/contract';
import { adviseChance, adviseRetire, canAdvise, closeYear } from '../src/core/offseason/offseason';
import { advanceDays, createWorld } from '../src/core/season/advance';
import { runPostseason } from '../src/core/season/postseason';
import { emptyBat } from '../src/core/season/stats';
import { hireCoach } from '../src/core/training';
import { markOffTodo, offTodoLeft } from '../src/core/offTodo';
import type { World } from '../src/core/season/types';
import type { Player } from '../src/core/types';
import { playDraft } from './helpers';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: 60, interleague: { mode: 'none' as const, games: 0 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const closed = (() => { let w: World | null = null; return () => { if (!w) { w = createWorld(51, cfg(), 2027, 1); advanceDays(w, 999); runPostseason(w); playDraft(w, 2, 0); closeYear(w); } return clone(w); }; })();
const line = (y: number, pa: number) => ({ y, t: 1, b: packBat({ ...emptyBat(), pa, g: pa / 4 }), p: undefined }) as unknown as NonNullable<Player['years']>[number];
const fielder = (w: World) => w.players.find((p) => p.teamId === 1 && !p.pitch && !p.foreign && p.contract === 'roster' && w.offseason!.contracts[p.id])!;

describe('交渉力', () => {
  it('新人は弱く、長く主力だった選手は強い。強い選手ほど高く求め、安い提示を受けない', () => {
    const w = closed();
    const p = fielder(w);
    p.personality = 'mypace';
    p.attachment = 50;
    const as = (proYears: number, years: number) => { p.proYears = proYears; delete p.past; p.years = Array.from({ length: years }, (_, i) => line(2020 + i, 500)); return { word: bargainWord(p), v: bargain(p), wish: computeWish(w, p), low: acceptChance(p, 780, 1000, 1), high: acceptChance(p, 950, 1000, 1) }; };
    const [rookie, star] = [as(1, 0), as(12, 6)];
    expect([rookie.word, star.word]).toEqual(['弱い', '強い']);
    expect(star.v).toBe(1);
    expect(star.wish).toBeGreaterThan(rookie.wish);
    expect(rookie.low).toBeGreaterThan(0.3);
    expect(star.low).toBe(0);
    expect(star.high).toBeLessThan(rookie.high);
    // 実績があれば、出番の少ない年でも簡単には折れない
    expect(acceptChance(p, 780, 1000, 0)).toBeLessThan(0.45);
    as(1, 0);
    expect(acceptChance(p, 780, 1000, 0)).toBeGreaterThan(0.45);
  });

  it('控えの年は少しだけ数え、救援投手も登板の数で主力と数える', () => {
    const w = closed();
    const p = fielder(w);
    delete p.past;
    p.years = [line(2025, 42), line(2026, 900)];
    expect(regularYears(p)).toBeCloseTo(42 / BARGAIN.pa + 1);
    const words = new Set(w.players.filter((x) => x.teamId != null && !x.retired).map(bargainWord));
    expect(words.size).toBe(3);
  });
});

describe('引退を勧める', () => {
  it('ベテランにだけ1年に1回勧められる。受けるとその冬に引退してコーチの候補に入り、雇える。断られると愛着が下がる', () => {
    let [yes, no] = [0, 0];
    for (let i = 0; i < 40 && !(yes && no); i++) {
      const w = closed();
      const p = fielder(w);
      expect(canAdvise(w, { ...p, age: ADVISE.age - 1 })).toBe(false);
      Object.assign(p, { age: 35, attachment: 50, proYears: 13 });
      expect(canAdvise(w, p)).toBe(true);
      w.rngState += i * 7919;
      for (const key of ['coach', 'ticket'] as const) markOffTodo(w, key, true);
      const r = adviseRetire(w, p.id);
      expect(canAdvise(w, p)).toBe(false);
      expect(adviseRetire(w, p.id)).toHaveProperty('error');
      if ('error' in r) throw new Error(r.error);
      if (r.result === 'refused') {
        no++;
        expect(w.offseason!.done).toContain('coach');
        expect([p.teamId, p.attachment, w.offseason!.contracts[p.id].status]).toEqual([1, 50 - ADVISE.attachmentDown, 'pending']);
        continue;
      }
      yes++;
      expect([p.teamId, p.retired, w.offseason!.contracts[p.id].status]).toEqual([null, true, 'retired']);
      expect(w.offseason!.retired.some((x) => x.teamId === 1 && x.age === 35)).toBe(true);
      const c = w.club!.coachPool!.filter((x) => x.ex?.playerId === p.id);
      expect(c).toHaveLength(1);
      // コーチの準備だけ、完了が外れて、もう一度知らせる
      expect(w.offseason!.done).toEqual(['ticket']);
      expect(offTodoLeft(w).some((x) => x.key === 'coach')).toBe(true);
      expect(hireCoach(w, c[0].id, 1e9)).toBeNull();
      expect(w.club!.coaches![c[0].kind]!.ex!.playerId).toBe(p.id);
    }
    expect([yes > 0, no > 0]).toEqual([true, true]);
  });

  it('年をとり、出番が少なく、愛着が強いほど受けやすい', () => {
    const w = closed();
    const p = fielder(w);
    const at = (o: Partial<Player>, played = false) => { const q = { ...p, attachment: 50, ...o }; if (!played) delete w.season.stats.first[p.id]; return adviseChance(w, q as Player); };
    const played = adviseChance(w, { ...p, age: 34, attachment: 50 });
    expect(at({ age: 38 })).toBeGreaterThan(at({ age: 33 }));
    expect(at({ age: 34, attachment: 90 })).toBeGreaterThan(at({ age: 34, attachment: 20 }));
    expect(at({ age: 34 })).toBeGreaterThanOrEqual(played);
  });

  it('その年に引退した実績のある選手も、同じ冬からコーチの候補に出る', () => {
    const w = closed();
    const names = new Set(w.offseason!.retired.map((x) => x.name.replace(/\s/g, '')));
    const ex = w.club!.coachPool!.filter((x) => x.ex);
    expect(ex.length).toBeGreaterThan(0);
    for (const c of ex) expect(names.has(c.name.replace(/\s/g, ''))).toBe(true);
  });
});
