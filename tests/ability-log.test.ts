import { describe, expect, it } from 'vitest';
import { abilityTrend } from '../src/core/abilityLog';
import { abilitiesOf } from '../src/core/abilities';
import { runOffseasonAuto } from '../src/core/offseason/offseason';
import { overall } from '../src/core/ratings';
import { advanceDays, createWorld } from '../src/core/season/advance';
import { runPostseason } from '../src/core/season/postseason';
import type { World } from '../src/core/season/types';
import { upgradeWorld } from '../src/core/upgrade';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: null, interleague: { mode: 'period' as const, games: 18 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });

describe('能力の推移', () => {
  it('開幕から始まり、自球団は月ごとに増え、最後の点は今の能力と同じになる', () => {
    const w = createWorld(3, cfg(), 2027, 1);
    const mine = w.players.find((p) => p.teamId === 1 && !p.retired)!;
    const other = w.players.find((p) => p.teamId === 2 && !p.retired)!;
    expect(mine.log).toHaveLength(1);
    advanceDays(w, 70);
    expect(mine.log!.length).toBeGreaterThan(2);
    expect(other.log).toHaveLength(1);
    const t = abilityTrend(w, mine);
    expect(t.labels[0]).toBe('2027年 開幕');
    expect(t.labels.at(-1)).toBe('今');
    expect(t.rows.map((r) => r.values.at(-1))).toEqual([...Object.values(abilitiesOf(mine)).map(Math.round), Math.round(overall(mine))]);
    // 横の位置は、必ず左から右へ進む
    for (let i = 1; i < t.at.length; i++) expect(t.at[i]).toBeGreaterThan(t.at[i - 1]);
  });

  it('年が替わると、前の年の月ごとの控えを片付け、毎年の開幕だけが残る', () => {
    const w = createWorld(4, cfg(), 2027, -1);
    for (let y = 0; y < 2; y++) { advanceDays(w, 999); runPostseason(w); runOffseasonAuto(w); }
    const p = w.players.filter((x) => x.log && x.log.length === 3)[0];
    expect(p.log!.map((x) => x[0])).toEqual([202703, 202803, 202903]);
    expect(w.players.every((x) => (x.log?.length ?? 0) <= 3)).toBe(true);
  });

  it('控えができる前のセーブは、今の能力から始まる。何度読み込んでも増えない', () => {
    const w = createWorld(5, cfg(), 2027, 1);
    advanceDays(w, 40);
    const old = JSON.parse(JSON.stringify(w)) as World;
    for (const p of old.players) delete p.log;
    const up = upgradeWorld(old);
    const p = up.players.find((x) => x.teamId === 1 && !x.retired)!;
    expect(p.log).toHaveLength(1);
    expect(abilityTrend(up, p).labels).toHaveLength(2);
    const again = JSON.stringify(up);
    expect(JSON.stringify(upgradeWorld(up))).toBe(again);
  });
});
