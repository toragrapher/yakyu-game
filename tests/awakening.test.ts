import { describe, expect, it } from 'vitest';
import { AWAKEN_MAX } from '../src/config/awakening';
import { abilitiesOf } from '../src/core/abilities';
import { adaptChances, awaken, closeAdapt, fitNotes, monthlyAwakening, omenChance, parkFit } from '../src/core/awakening';
import { potentialOverall } from '../src/core/ratings';
import { Rng } from '../src/core/rng';
import '../src/core/offseason/offseason';
import { createWorld } from '../src/core/season/advance';
import { emptyBat, emptySeason } from '../src/core/season/stats';
import type { World } from '../src/core/season/types';
import { transferPlayers } from '../src/core/transfer';
import { upgradeWorld } from '../src/core/upgrade';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: 60, interleague: { mode: 'none' as const, games: 0 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });
const world = (seed: number) => createWorld(seed, cfg(), 2027, 1);
const hitter = (w: World, team = 1) => w.players.find((p) => p.teamId === team && !p.pitch && !p.foreign && p.contract === 'roster' && !p.retired)!;

describe('覚醒', () => {
  it('1〜2の能力と、その上限が大きく上がり、お知らせと画面の出来事が出る', () => {
    for (let s = 1; s <= 12; s++) {
      const w = world(3);
      const p = hitter(w);
      for (const k of ['contact', 'power', 'speed', 'defense'] as const) { p.bat[k] = 55; p.batCap[k] = 60; }
      const pot = potentialOverall(p);
      awaken(w, new Rng(s), p, '2027-06-01');
      const up = Object.values(abilitiesOf(p)).filter((v) => v > 55);
      expect([1, 2]).toContain(up.length);
      for (const v of up) { expect(v - 55).toBeGreaterThanOrEqual(8); expect(v - 55).toBeLessThanOrEqual(18); }
      expect(potentialOverall(p)).toBeGreaterThan(pot);
      expect(w.season.news[0].text).toContain('【覚醒】');
      expect(w.moments).toHaveLength(1);
      expect(p.awakes).toEqual([2027]);
    }
  });

  it('若手で、出場が多いほど前ぶれが出やすく、ベテランや覚醒したばかりの選手には出ない', () => {
    const w = world(4);
    w.season.dayIndex = Math.floor(w.season.schedule.days.length / 2);
    const p = hitter(w);
    p.age = 24;
    const bench = omenChance(w, p);
    w.season.stats.first[p.id] = { ...emptySeason(), bat: { ...emptyBat(), g: 60, pa: 250, ab: 230, h: 60, bb: 20 } };
    const regular = omenChance(w, p);
    expect(regular).toBeGreaterThan(bench * 4);
    p.age = 35;
    expect(omenChance(w, p)).toBe(0);
    p.age = 24;
    p.awakes = [2026];
    expect(omenChance(w, p)).toBe(0);
    p.awakes = Array.from({ length: AWAKEN_MAX }, (_, i) => 2010 + i);
    expect(omenChance(w, p)).toBe(0);
  });

  it('前ぶれは次の月に結果が出て消える。一軍にいるほうが二軍より覚醒しやすい', () => {
    const rate = (level: 'first' | 'farm') => {
      let n = 0;
      for (let s = 0; s < 120; s++) {
        const w = { ...base, players: [structuredClone(hitter(base))], season: { ...base.season, news: [] }, moments: [] } as World;
        const p = w.players[0];
        p.level = level;
        p.omen = { date: '2027-05-01', say: '' };
        monthlyAwakening(w, new Rng(s), '2027-06-01');
        if (p.awakes) n++;
        expect(p.omen).toBeUndefined();
      }
      return n / 120;
    };
    const base = world(5);
    const [a, b] = [rate('first'), rate('farm')];
    expect(a).toBeGreaterThan(b);
    expect(a).toBeLessThan(0.8);
    expect(b).toBeGreaterThan(0.2);
  });
});

describe('移籍による開花・不適応', () => {
  it('移籍して20日以上たって月が替わると結果が出て、今季だけのものは年度末に元へ戻る', () => {
    let seen = 0;
    for (let s = 0; s < 60; s++) {
      const w = world(6);
      const p = hitter(w, 2);
      transferPlayers(w, [{ player: p, to: 1 }], '2027-05-25');
      const before = { ...abilitiesOf(p) };
      monthlyAwakening(w, new Rng(s), '2027-06-01');
      expect(p.fresh).toBeDefined();
      expect(p.adapt).toBeUndefined();
      delete p.omen;
      monthlyAwakening(w, new Rng(s + 100), '2027-07-01');
      expect(p.fresh).toBeUndefined();
      if (!p.adapt || p.awakes) continue;
      seen++;
      const diff = Object.entries(abilitiesOf(p)).filter(([k, v]) => v !== before[k]);
      expect(diff).toHaveLength(2);
      for (const [k, v] of diff) expect(Math.sign(v - before[k])).toBe(p.adapt.kind === 'bloom' ? 1 : -1);
      const forever = p.adapt.forever;
      closeAdapt(w, '2027-11-01');
      if (forever) expect(abilitiesOf(p)).not.toEqual(before);
      else expect(abilitiesOf(p)).toEqual(before);
      if (seen >= 6) break;
    }
    expect(seen).toBeGreaterThanOrEqual(6);
  });

  it('地元の球団に来た地元志向の選手は、開花しやすく、なじめないことが少ない', () => {
    const w = world(7);
    const p = hitter(w);
    const t = w.teams.find((x) => x.id === 1)!;
    p.personality = 'local';
    p.birthPref = t.homePref;
    const [b1, m1] = adaptChances(w, p);
    p.birthPref = t.homePref === '東京都' ? '大阪府' : '東京都';
    const [b2, m2] = adaptChances(w, p);
    expect(b1).toBeGreaterThan(b2);
    expect(m1).toBeLessThan(m2);
    p.birthPref = t.homePref;
    expect(fitNotes(w, p, 1).some((x) => x.text === '地元の出身')).toBe(true);
  });

  it('長打力のある打者は狭い球場が合い、広い球場は合わない。投手は逆', () => {
    const w = world(8);
    const h = hitter(w);
    const p = w.players.find((x) => x.pitch)!;
    h.bat.power = 80;
    const base = { name: '', fence: 'normal' as const, dome: false, turf: 'natural' as const, seaside: false };
    const small = { ...base, size: 'small' as const, terrace: true };
    const large = { ...base, size: 'large' as const, terrace: false };
    expect([parkFit(h, small), parkFit(h, large), parkFit(p, small), parkFit(p, large)]).toEqual([1, -1, -1, 1]);
  });
});

describe('契約更改の途中のセーブ', () => {
  it('まだ合意していない、一軍に出ていない選手の希望額を下げ直す。合意した選手は変えない', () => {
    const w = world(9);
    const [a, b] = w.players.filter((p) => p.teamId === 1 && !p.foreign && p.contract === 'roster');
    a.salary = b.salary = 1000;
    w.offseason = { year: 2027, phase: 'contracts', awards: [], retired: [], released: [], contracts: {
      [a.id]: { playerId: a.id, current: 1000, wish: 3500, refused: 1, status: 'pending', salary: null },
      [b.id]: { playerId: b.id, current: 1000, wish: 3500, refused: 0, status: 'agreed', salary: 3500 },
    } };
    upgradeWorld(w);
    expect(w.offseason!.contracts[a.id].wish).toBeLessThanOrEqual(1000);
    expect(w.offseason!.contracts[b.id].wish).toBe(3500);
  });
});
