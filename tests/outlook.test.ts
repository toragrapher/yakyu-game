import { describe, expect, it } from 'vitest';
import { OUTLOOK_RETIRE, SLOTS } from '../src/config/outlook';
import { projected, rosterOutlook } from '../src/core/outlook';
import { overall, potentialOverall } from '../src/core/ratings';
import { createWorld } from '../src/core/season/advance';
import { outlookCard } from '../src/ui/outlook';

const world = (seed: number) => createWorld(seed, { teamCounts: [6, 6], games: 60, interleague: { mode: 'none', games: 0 }, dh: [true, true], postseason: { teams: [3, 3], advantage: true } }, 2027);

describe('3年後の戦力図', () => {
  it('若手は能力の上限まで伸び、ピークを過ぎた選手は落ち、年齢が高ければ引退と見る', () => {
    const w = world(1);
    let up = 0;
    let down = 0;
    for (const p of w.players) {
      expect(projected(p, 0)).toBeCloseTo(overall(p));
      const v = projected(p, 3);
      if (p.age + 3 >= OUTLOOK_RETIRE) { expect(v).toBeNull(); continue; }
      if (v == null) continue;
      expect(v).toBeLessThanOrEqual(Math.max(overall(p), potentialOverall(p)) + 0.01);
      if (p.age <= 19 && potentialOverall(p) > overall(p) + 8) { expect(v).toBeGreaterThan(overall(p)); up++; }
      if (p.age >= 31 && p.growthType === 'normal') { expect(v).toBeLessThan(overall(p)); down++; }
    }
    expect(up).toBeGreaterThan(5);
    expect(down).toBeGreaterThan(5);
  });

  it('枠ごとの人数を守り、いなくなる枠を知らせる。助っ人は先の見込みに入れない', () => {
    const w = world(2);
    const list = rosterOutlook(w);
    expect(list.map((s) => s.key)).toEqual(SLOTS.map((s) => s.key));
    for (const s of list) for (const [i, rows] of s.years.entries()) {
      expect(rows.length).toBeLessThanOrEqual(s.count);
      if (i) expect(rows.some((r) => r.p.foreign)).toBe(false);
      rows.forEach((r, j) => { if (j) expect(r.value).toBeLessThanOrEqual(rows[j - 1].value); });
    }
    for (const p of w.players) if (p.teamId === w.userTeamId && p.mainPos === 'C') p.age = 38;
    expect(rosterOutlook(w).find((s) => s.key === 'C')!.worry).toBe('empty');
  });

  it('見込みの総合を、数字では出さない', () => {
    const w = world(3);
    const html = outlookCard(w).replace(/data-player="\d+"/g, '');
    const nums = (html.replace(/<[^>]*>/g, ' ').match(/\d+(\.\d+)?/g) ?? []).map(Number);
    // 出てよい数字は、年齢と「3年後」「あと◯人」「35歳以上」だけ
    const ages = new Set(w.players.filter((p) => p.teamId === w.userTeamId).flatMap((p) => [p.age, p.age + 1, p.age + 3]));
    for (const n of nums) expect(ages.has(n) || n <= 7 || n === 35).toBe(true);
  });
});
