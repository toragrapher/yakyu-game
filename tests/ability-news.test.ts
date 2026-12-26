import { describe, expect, it } from 'vitest';
import { PEAK_AGES } from '../src/config/generate';
import { DECLINE_MONTHLY_SHARE, SEASON_MONTH_CHANGES } from '../src/config/growth';
import { abilitiesOf } from '../src/core/abilities';
import { describeChange, snapshotAbilities } from '../src/core/abilityNews';
import { declinePerYear } from '../src/core/ageing';
import { closeYear } from '../src/core/offseason/offseason';
import { advanceDays, createWorld } from '../src/core/season/advance';
import { runPostseason } from '../src/core/season/postseason';
import { Rng } from '../src/core/rng';
import { monthlyTraining } from '../src/core/training';
import { playDraft } from './helpers';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: null, interleague: { mode: 'period' as const, games: 18 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });

describe('能力の変化とニュース', () => {
  it('月ごとの衰えは、1年の衰えの決めた割合になる。ピーク中の選手は変わらない', () => {
    const w = createWorld(3, cfg(), 2027);
    const old = w.players.filter((p) => p.age > PEAK_AGES[p.growthType][1] && Object.values(abilitiesOf(p)).every((v) => v > 20));
    const peak = w.players.filter((p) => p.age >= PEAK_AGES[p.growthType][0] && p.age <= PEAK_AGES[p.growthType][1]);
    const sum = (list: typeof old) => list.reduce((s, p) => s + Object.values(abilitiesOf(p)).reduce((a, b) => a + b, 0), 0);
    const [o0, p0] = [sum(old), sum(peak)];
    const rng = new Rng(1);
    for (let m = 0; m < SEASON_MONTH_CHANGES; m++) monthlyTraining(w, rng, `2027-0${m + 4}-01`);
    const expected = old.reduce((s, p) => s + Object.keys(abilitiesOf(p)).reduce((a, k) => a + declinePerYear(p, k), 0), 0) * DECLINE_MONTHLY_SHARE;
    expect((o0 - sum(old)) / expected).toBeGreaterThan(0.9);
    expect((o0 - sum(old)) / expected).toBeLessThan(1.1);
    expect(sum(peak)).toBe(p0);
  });

  it('変わった自球団の選手が全員、1人1行で出る。まとめの人数とも合う', () => {
    const w = createWorld(4, cfg(), 2027);
    const before = snapshotAbilities(w);
    monthlyTraining(w, new Rng(2), '2027-05-01');
    const changed = w.players.filter((p) => before.has(p.id) && describeChange(p, before.get(p.id)!));
    const rows = w.season.news.filter((n) => n.kind === 'up' || n.kind === 'down');
    expect(changed.length).toBeGreaterThan(3);
    expect(rows.length).toBe(changed.length);
    expect(w.season.news[0].kind).toBe('ability');
    expect(w.season.news[0].text).toContain(`4月の成長 ${rows.filter((r) => r.kind === 'up').length}人・衰え ${rows.filter((r) => r.kind === 'down').length}人`);
    for (const r of rows) expect(r.text).toMatch(/^.+：.+\d+→\d+.*、総合\d+/);
  });

  it('シーズン中に月が替わる回数は設定と同じ。年度末の変化もニュースに出る', () => {
    const w = createWorld(5, cfg(), 2027);
    advanceDays(w, 99999);
    expect(w.season.news.filter((n) => n.kind === 'ability').length).toBe(SEASON_MONTH_CHANGES);
    runPostseason(w);
    playDraft(w, 3, 0);
    closeYear(w);
    expect(w.season.news.some((n) => n.kind === 'ability' && n.text.includes('年度末'))).toBe(true);
    expect(w.offseason!.retired.length).toBeGreaterThan(0);
  });
});
