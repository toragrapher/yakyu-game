import { describe, expect, it } from 'vitest';
import { AUTUMN_AGE, AUTUMN_COST, AUTUMN_MAX } from '../src/config/autumn';
import { abilitiesOf } from '../src/core/abilities';
import { autumnCandidates, autumnPicks, pickAutumn, runAutumn } from '../src/core/autumn';
import { overall } from '../src/core/ratings';
import { Rng } from '../src/core/rng';
import { closeYear } from '../src/core/offseason/offseason';
import { advanceDays, createWorld } from '../src/core/season/advance';
import { runPostseason } from '../src/core/season/postseason';
import type { World } from '../src/core/season/types';
import { playDraft } from './helpers';

const world = (seed: number): World => {
  const w = createWorld(seed, { teamCounts: [6, 6], games: 60, interleague: { mode: 'none', games: 0 }, dh: [true, true], postseason: { teams: [3, 3], advantage: true } }, 2027);
  w.finance!.balance = 1e7;
  for (const c of Object.values(w.clubs!)) c.balance = 1e7;
  w.offseason = { year: 2027, phase: 'contracts', date: '2027-11-05', awards: [], retired: [], contracts: {}, released: [] };
  return w;
};

describe('秋の教育リーグ', () => {
  it('若手を4人まで選べて、年齢・時期を守る。押し直すと外れる', () => {
    const w = world(1);
    const c = autumnCandidates(w);
    expect(c.every((p) => p.age <= AUTUMN_AGE && !p.foreign && p.teamId === w.userTeamId)).toBe(true);
    for (const p of c.slice(0, AUTUMN_MAX)) expect(pickAutumn(w, p.id)).toBeNull();
    expect(pickAutumn(w, c[AUTUMN_MAX].id)).toContain(`${AUTUMN_MAX}人まで`);
    expect(pickAutumn(w, c[0].id)).toBeNull();
    expect(autumnPicks(w)).toHaveLength(AUTUMN_MAX - 1);
    const old = w.players.find((p) => p.teamId === w.userTeamId && p.age > AUTUMN_AGE)!;
    expect(pickAutumn(w, old.id)).toContain('歳以下');
    w.offseason!.phase = 'fa';
    expect(pickAutumn(w, c[0].id)).toContain('契約更改の間');
  });

  it('その年のドラフトで獲った選手は、どの球団でも対象に入らない', () => {
    const w = createWorld(2, { teamCounts: [4, 4], games: 30, interleague: { mode: 'none', games: 0 }, dh: [true, true], postseason: { teams: [2, 2], advantage: true } }, 2027);
    advanceDays(w, 999);
    runPostseason(w);
    w.finance!.balance = 1e7;
    playDraft(w, 4, 2);
    closeYear(w);
    expect(w.offseason!.phase).toBe('contracts');
    const rookies = new Set(w.draft!.picks.map((x) => x.playerId));
    for (const t of w.teams) expect(autumnCandidates(w, t.id).some((p) => rookies.has(p.id))).toBe(false);
    const mine = w.players.filter((p) => p.teamId === w.userTeamId && rookies.has(p.id));
    expect(mine.length).toBeGreaterThan(0);
    for (const p of mine) expect(pickAutumn(w, p.id)).not.toBeNull();
    expect(autumnPicks(w)).toEqual([]);
  });

  it('費用を払い、能力は上限を超えず、落ちない。1年に1回だけ。まれに大きくつかみ、疲れた選手はキャンプに出遅れる', () => {
    const n = { big: 0, normal: 0, tired: 0 };
    let gain = 0;
    let people = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const w = world(seed % 4 + 1);
      const before = new Map(w.players.map((p) => [p.id, { a: { ...abilitiesOf(p) }, cap: { ...(p.pitchCap ?? p.batCap) } as unknown as Record<string, number> }]));
      for (const p of autumnCandidates(w).slice(0, AUTUMN_MAX)) pickAutumn(w, p.id);
      const money = w.finance!.balance;
      runAutumn(w, new Rng(seed));
      expect(money - w.finance!.balance).toBe(AUTUMN_COST * AUTUMN_MAX);
      const a = w.offseason!.autumn!;
      expect(a.results).toHaveLength(AUTUMN_MAX);
      for (const r of a.results) {
        n[r.kind]++;
        people++;
        gain += r.after - r.before;
        const p = w.players.find((x) => x.id === r.playerId)!;
        const b = before.get(p.id)!;
        for (const [k, v] of Object.entries(abilitiesOf(p))) {
          expect(v).toBeGreaterThanOrEqual(b.a[k]);
          expect(v).toBeLessThanOrEqual(Math.max(b.a[k], (p.pitchCap ?? p.batCap as unknown as Record<string, number>)[k as never]));
        }
        expect(r.after).toBeCloseTo(overall(p));
      }
      // 他球団も参加するが、結果には出さない
      expect(w.players.some((p) => p.teamId !== w.userTeamId && Object.entries(abilitiesOf(p)).some(([k, v]) => v > before.get(p.id)!.a[k]))).toBe(true);
      const again = JSON.stringify(w.players);
      runAutumn(w, new Rng(99));
      expect(JSON.stringify(w.players)).toBe(again);
      expect(a.tired.filter((t) => w.players.find((p) => p.id === t.id)!.teamId === w.userTeamId).map((t) => t.id)).toEqual(a.results.filter((r) => r.kind === 'tired').map((r) => r.playerId));
      for (const t of a.tired) expect(w.players.find((p) => p.id === t.id)!.injury).toBeUndefined();
    }
    expect(gain / people).toBeGreaterThan(0.3);
    expect(gain / people).toBeLessThan(1.5);
    expect(n.normal).toBeGreaterThan(n.big + n.tired);
    expect(n.big).toBeGreaterThan(3);
    expect(n.tired).toBeGreaterThan(3);
  });
});
