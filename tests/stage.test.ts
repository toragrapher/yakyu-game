import { describe, expect, it } from 'vitest';
import { STAGE_ATTACHMENT, STAGE_GROWTH, STAGE_KEEP } from '../src/config/stage';
import { omenChance } from '../src/core/awakening';
import { createWorld, advanceDays } from '../src/core/season/advance';
import { runPostseason, startPostseason } from '../src/core/season/postseason';
import { fadeStage, stageGrowth, stagePlayers } from '../src/core/stage';

describe('ポストシーズンの経験', () => {
  const w = createWorld(11, { teamCounts: [6, 6], games: null, interleague: { mode: 'period', games: 18 }, dh: [true, true], postseason: { teams: [3, 3], advantage: true } }, 2027, 1);
  advanceDays(w, 999);
  const before = new Map(w.players.map((p) => [p.id, p.attachment]));
  startPostseason(w);
  runPostseason(w);
  const ps = w.season.postseason!;
  const inIt = new Set(ps.seeds.flat());

  it('出場した選手だけが経験を積み、愛着が上がる', () => {
    for (const t of w.teams) expect(stagePlayers(w, t.id).length > 0).toBe(inIt.has(t.id));
    for (const p of w.players) {
      const s = p.stage;
      if (!s) { expect(p.attachment).toBe(before.get(p.id)); continue; }
      expect(s.g).toBeGreaterThan(0);
      expect(p.attachment).toBe(Math.min(100, before.get(p.id)! + s.love));
      expect(s.love).toBeLessThanOrEqual(STAGE_ATTACHMENT.max + STAGE_ATTACHMENT.champion);
    }
  });
  it('日本一の球団の選手は、愛着が余分に上がる', () => {
    for (const p of stagePlayers(w, ps.championId!)) expect(p.stage!.love).toBeGreaterThan(STAGE_ATTACHMENT.champion);
  });
  it('経験があると、伸びと覚醒の前ぶれが増える。上限は超えない', () => {
    for (const p of stagePlayers(w, ps.championId!)) {
      expect(stageGrowth(w, p)).toBeGreaterThan(1);
      expect(stageGrowth(w, p)).toBeLessThanOrEqual(1 + STAGE_GROWTH.max);
      const now = omenChance(w, p);
      const keep = p.stage;
      delete p.stage;
      const without = omenChance(w, p);
      p.stage = keep;
      if (without > 0) expect(now).toBeGreaterThan(without);
    }
  });
  it('年度を締めるたびに薄れ、やがて消える。次の年の伸びには効かない', () => {
    const p = stagePlayers(w, ps.championId!)[0];
    const e = p.stage!.exp;
    fadeStage(p, 2027);
    expect(p.stage!.exp).toBe(Math.round(e * STAGE_KEEP));
    for (let y = 2028; y < 2045; y++) fadeStage(p, y);
    expect(p.stage).toBeUndefined();
    expect(stageGrowth(w, p)).toBe(1);
  });
});
