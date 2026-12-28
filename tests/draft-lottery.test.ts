import { describe, expect, it } from 'vitest';
import { PROSPECT_QUOTA } from '../src/config/draft';
import { available, beginRound1, lotteryOdds, submitRound1 } from '../src/core/draft';
import { potentialOverall } from '../src/core/ratings';
import { advanceDays, createWorld } from '../src/core/season/advance';
import { runPostseason } from '../src/core/season/postseason';
import { winPct } from '../src/core/season/standings';
import type { World } from '../src/core/season/types';
import { readMoney } from '../src/ui/moneyInput';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: 20, interleague: { mode: 'none' as const, games: 0 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });

describe('1位指名の入札とくじ', () => {
  it('確率の合計は1で、早く選ぶほど少しだけ高い', () => {
    for (let n = 2; n <= 8; n++) {
      const o = lotteryOdds(n);
      expect(o.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
      for (let i = 1; i < n; i++) expect(o[i]).toBeLessThan(o[i - 1]);
      expect(o[0] / o[n - 1]).toBeCloseTo(1.25, 6);
    }
  });

  it('弱い球団から選び、実際の当たり方も確率どおり。入札は1人に偏らない', () => {
    const w = createWorld(3, cfg(), 2027, -1);
    advanceDays(w, 9999);
    runPostseason(w);
    const base = JSON.stringify(w);
    let first = 0;
    let expected = 0;
    let lots = 0;
    const most: number[] = [];
    for (let i = 0; i < 250; i++) {
      const x = JSON.parse(base) as World;
      x.rngState = (i * 7919 + 13) >>> 0;
      beginRound1(x);
      submitRound1(x, null);
      const bids = x.draft!.events![0];
      if (bids.kind === 'bids') {
        const c = new Map<number, number>();
        for (const b of bids.bids) c.set(b.playerId, (c.get(b.playerId) ?? 0) + 1);
        most.push(Math.max(...c.values()));
      }
      for (const e of x.draft!.events!) {
        if (e.kind !== 'lottery') continue;
        // 同じリーグの中では、弱い球団が先（両リーグの交互の並びは draft-order.test.ts で確かめる）
        for (const lg of [0, 1]) {
          const pct = e.teams.filter((t) => x.teams.find((y) => y.id === t)!.league === lg).map((t) => winPct(x.season.standings.first[t]));
          expect(pct).toEqual(pct.slice().sort((a, b) => a - b));
        }
        expect(e.choices[e.winnerId]).toBe(e.winning);
        lots++;
        expected += lotteryOdds(e.teams.length)[0];
        if (e.winnerId === e.teams[0]) first++;
      }
    }
    expect(lots).toBeGreaterThan(400);
    expect(Math.abs(first - expected) / Math.sqrt(lots * 0.25)).toBeLessThan(3.5);
    // 12球団のうち、いちばん人気の選手への入札は平均で半分より少ない
    expect(most.reduce((a, b) => a + b, 0) / most.length).toBeLessThan(5.5);
  });

  it('有望な候補が、毎年まとまった人数いる', () => {
    const need = PROSPECT_QUOTA.reduce((s, q) => s + q.perTeam, 0) * 12;
    for (let seed = 1; seed <= 5; seed++) {
      const list = available(createWorld(seed, cfg(), 2027).draft!);
      expect(list.length).toBe(144);
      expect(list.filter((p) => potentialOverall(p) >= 70).length).toBeGreaterThan(need * 0.4);
    }
  });
});

describe('金額の入力', () => {
  it('区切りや全角の数字を読める', () => {
    expect(readMoney('39,650')).toBe(39650);
    expect(readMoney('１２，３４０')).toBe(12340);
    expect(readMoney('')).toBe(0);
    expect(readMoney(undefined)).toBe(0);
  });
});
