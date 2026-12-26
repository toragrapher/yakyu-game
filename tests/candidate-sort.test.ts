import { describe, expect, it } from 'vitest';
import { compareSeen, secondKeysFor, sortCandidates, sortKeysFor } from '../src/core/candidateSort';
import { overall, rankOf } from '../src/core/ratings';
import { createWorld } from '../src/core/season/advance';

const players = createWorld(3, { teamCounts: [6, 6], games: 60, interleague: { mode: 'none', games: 0 }, dh: [true, true], postseason: { teams: [3, 3], advantage: true } }, 2027, 1).players;
const order = 'SABCDEFG';
/** 第1条件で並び、同じものの中では第2条件で並んでいるか */
const ordered = <T>(list: T[], a: (x: T) => number, b: (x: T) => number) => list.every((x, i) => i === 0 || a(list[i - 1]) < a(x) || (a(list[i - 1]) === a(x) && b(list[i - 1]) <= b(x)));

describe('初期メンバーを選ぶ画面の並べ替え', () => {
  it('同じランクの選手どうしは、必ず第2条件で並ぶ（見えない細かい数字では並べない）', () => {
    const bats = players.filter((p) => !p.pitch);
    const rank = (v: number) => order.indexOf(rankOf(v));
    const byPower = sortCandidates(bats, { key: 'power', desc: true }, { key: 'speed', desc: true });
    expect(ordered(byPower, (p) => rank(p.bat.power), (p) => rank(p.bat.speed))).toBe(true);
    const young = sortCandidates(bats, { key: 'power', desc: true }, { key: 'age', desc: false });
    expect(ordered(young, (p) => rank(p.bat.power), (p) => p.age)).toBe(true);
    const low = sortCandidates(bats, { key: 'pot', desc: true }, { key: 'now', desc: false });
    expect(low).toHaveLength(bats.length);
  });

  it('総合と年齢は、画面の数字が同じ選手どうしを第2条件で並べる', () => {
    const l = sortCandidates(players, { key: 'now', desc: true }, { key: 'age', desc: false });
    expect(ordered(l, (p) => -Math.round(overall(p)), (p) => p.age)).toBe(true);
    const a = sortCandidates(players, { key: 'age', desc: false }, { key: 'now', desc: true });
    expect(ordered(a, (p) => p.age, (p) => -Math.round(overall(p)))).toBe(true);
  });

  it('第2条件がなければ、第1条件の細かい差で並ぶ。対象外の選手は、低い順でも下に来る', () => {
    const l = sortCandidates(players, { key: 'power', desc: false }, null);
    const n = players.filter((p) => !p.pitch).length;
    expect(l.slice(0, n).every((p) => !p.pitch)).toBe(true);
    expect(l.slice(0, n).every((p, i) => i === 0 || l[i - 1].bat.power <= p.bat.power)).toBe(true);
  });

  it('選べる条件は、絞り込みと第1条件に合うものだけ', () => {
    expect(sortKeysFor('P')).not.toContain('power');
    expect(sortKeysFor('OF')).not.toContain('velocity');
    expect(sortKeysFor('all')).toHaveLength(12);
    expect(secondKeysFor('all', 'value')).toEqual([]);
    expect(secondKeysFor('all', 'power')).toEqual(['now', 'pot', 'age', 'contact', 'speed', 'defense']);
    expect(secondKeysFor('all', 'age')).toContain('velocity');
  });
});

describe('能力が幅でしかわからない選手の並べ替え', () => {
  it('画面のランクの幅が高い順に並び、同じ幅なら次の条件で決まる', () => {
    const top = { now: [80, 90], pot: [40, 45] } as const;
    const same1 = { now: [60, 64], pot: [85, 95] } as const;
    const same2 = { now: [61, 64], pot: [40, 45] } as const;
    const list = [same2, same1, top].sort((a, b) => compareSeen(a, b));
    expect(rankOf(60)).toBe(rankOf(61));
    // 細かい数字は same2 が上でも、ランクが同じなので、将来性の高い same1 が先
    expect(list).toEqual([top, same1, same2]);
    expect([top, same2, same1].sort((a, b) => compareSeen(a, b, ['pot', 'now']))[0]).toBe(same1);
  });
});
