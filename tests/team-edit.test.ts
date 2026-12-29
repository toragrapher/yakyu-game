import { describe, expect, it } from 'vitest';
import { editTeam, lookOf } from '../src/core/teamEdit';
import { advanceDays, createWorld } from '../src/core/season/advance';
import { inkOn, teamChip } from '../src/ui/common';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: 60, interleague: { mode: 'none' as const, games: 0 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });

describe('ほかの球団の名前とロゴの変更', () => {
  it('名前・略称・ロゴ・色・球場名が変わり、本拠地・球場の特性・試合の結果は変わらない', () => {
    const [a, b] = [createWorld(5, cfg(), 2027, 1), createWorld(5, cfg(), 2027, 1)];
    advanceDays(a, 10); advanceDays(b, 10);
    const t = a.teams[3];
    const before = JSON.parse(JSON.stringify(t));
    expect(editTeam(a.teams, t.id, { name: ' 月夜フクロウズ ', shortName: '月夜', stadium: '月夜ドーム', logo: { shape: 'diamond', motif: 'wave', text: 'ツキ', main: '#ffee00', sub: '#101010' } })).toBeNull();
    expect([t.name, t.shortName, t.stadium.name, t.colorMain, t.colorSub, t.logo.text]).toEqual(['月夜フクロウズ', '月夜', '月夜ドーム', '#ffee00', '#101010', 'ツキ']);
    expect([t.homePref, { ...t.stadium, name: '' }]).toEqual([before.homePref, { ...before.stadium, name: '' }]);
    advanceDays(a, 20); advanceDays(b, 20);
    expect(a.season.standings.first).toEqual(b.season.standings.first);
    expect(teamChip(t)).toContain('月夜');
  });

  it('空の名前や、ほかの球団と同じ名前・略称にはできず、そのときは何も変わらない', () => {
    const w = createWorld(6, cfg(), 2027, 1);
    const [t, other] = [w.teams[2], w.teams[5]];
    const before = JSON.stringify(t);
    const x = lookOf(t);
    expect(editTeam(w.teams, t.id, { ...x, name: '　' })).toContain('球団名');
    expect(editTeam(w.teams, t.id, { ...x, shortName: '' })).toContain('略称');
    expect(editTeam(w.teams, t.id, { ...x, stadium: '' })).toContain('球場名');
    expect(editTeam(w.teams, t.id, { ...x, name: other.name })).toContain('同じ');
    expect(editTeam(w.teams, t.id, { ...x, shortName: other.shortName })).toContain('同じ');
    expect(JSON.stringify(t)).toBe(before);
    // もともと略称が重なっている球団も、ロゴだけなら変えられる
    t.shortName = other.shortName;
    expect(editTeam(w.teams, t.id, { ...lookOf(t), logo: { ...t.logo, text: '月' } })).toBeNull();
  });

  it('明るい色の上の文字は黒、暗い色の上は白にする', () => {
    expect([inkOn('#ffee00'), inkOn('#ffffff'), inkOn('#0b2a6f'), inkOn('#c62828')]).toEqual(['#14181f', '#14181f', '#fff', '#fff']);
  });
});
