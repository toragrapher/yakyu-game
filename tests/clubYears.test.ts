import { describe, expect, it } from 'vitest';
import { addClubYear, clubYears } from '../src/core/clubYears';
import type { World } from '../src/core/season/types';
import type { Player } from '../src/core/types';

const world = (year: number, closed = false) => ({ season: { year }, records: { from: 2027 }, ...(closed ? { offseason: { year } } : {}) }) as unknown as World;
const man = (x: Partial<Player>) => ({ teamId: 1, draftTeamId: null, proYears: 5, ...x }) as Player;
/** 年度を締める */
const close = (year: number, p: Player) => { addClubYear(world(year), p); p.proYears++; };

describe('所属年数', () => {
  it('生え抜きは、プロ年数と同じ', () => {
    const p = man({ draftTeamId: 1, proYears: 0, moves: [{ y: 2027, t: 1, how: '1位で入団' }] });
    for (const y of [2028, 2029, 2030]) close(y, p);
    expect([clubYears(world(2030, true), p), p.proYears]).toEqual([3, 3]);
  });
  it('球団が変わると0に戻り、次に年度を締めると1年になる', () => {
    const p = man({ draftTeamId: 1 });
    close(2028, p);
    expect(clubYears(world(2028, true), p)).toBe(6);
    p.teamId = 2;
    expect(clubYears(world(2028, true), p)).toBe(0);
    close(2029, p);
    expect(clubYears(world(2029, true), p)).toBe(1);
  });
  it('数え始める前のセーブは、入団の記録から求める', () => {
    const w = world(2030, true);
    // 設立のときからいる選手と、合同トライアウトの選手は、2027年から
    expect(clubYears(w, man({}))).toBe(4);
    expect(clubYears(w, man({ moves: [{ y: 2027, t: 1, how: '合同トライアウト' }] }))).toBe(4);
    // オフに来た選手は次の年から、シーズン中に来て出場した選手はその年から
    expect(clubYears(w, man({ moves: [{ y: 2028, t: 1, how: 'FA' }] }))).toBe(2);
    expect(clubYears(w, man({ moves: [{ y: 2028, t: 1, how: 'トレード' }], years: [{ y: 2028, t: 1 }] }))).toBe(3);
    expect(clubYears(w, man({ moves: [{ y: 2030, t: 1, how: '自由契約から入団' }] }))).toBe(0);
    // 支配下に上がっただけでは、数え直さない
    expect(clubYears(w, man({ draftTeamId: 1, proYears: 3, moves: [{ y: 2029, t: 1, how: '育成から支配下へ' }] }))).toBe(3);
  });
});
