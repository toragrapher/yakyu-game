import { describe, expect, it } from 'vitest';
import { USE_REST, WEAR } from '../src/config/wear';
import { SUB_LOAD } from '../src/config/ops';
import { fadeWear, initWear, wearDays, wearFactor, wearFielder, wearOf, wearPitcher, wearWord } from '../src/core/wear';
import { advanceDays, createWorld } from '../src/core/season/advance';
import { levelPlayers, makeGameTeam } from '../src/core/season/gameTeam';
import { startPostseason, runPostseason } from '../src/core/season/postseason';
import { runOffseasonAuto } from '../src/core/offseason/offseason';
import { overall } from '../src/core/ratings';
import type { LeagueConfig, Player } from '../src/core/types';
import type { World } from '../src/core/season/types';

const cfg = (): LeagueConfig => ({ teamCounts: [4, 4], games: 30, interleague: { mode: 'none', games: 0 }, dh: [true, true], postseason: { teams: [2, 2], advantage: true } });
const world = (seed = 1, user = 1): World => createWorld(seed, cfg(), 2027, user);
const mine = (w: World) => levelPlayers(w, 1, 'first').filter((p) => p.mainPos !== 'P');
const team = (w: World) => makeGameTeam(w, w.teams.find((t) => t.id === 1)!, 'first', true)!;

describe('勤続疲労', () => {
  it('出場と登板でたまる。途中出場と二軍は軽く、ポストシーズンは重い。日がたつと抜ける', () => {
    const p = { wear: 10 } as Player;
    wearFielder(p, false, false, 1);
    expect(p.wear).toBeCloseTo(10 + WEAR.fielder);
    wearFielder(p, true, true, 1);
    expect(p.wear).toBeCloseTo(10 + WEAR.fielder + WEAR.catcher * SUB_LOAD);
    const q = { wear: 0 } as Player;
    wearPitcher(q, 20, false, WEAR.postseason);
    expect(q.wear).toBeCloseTo((20 * WEAR.perPitch + WEAR.relief) * WEAR.postseason);
    wearDays(q, 1000);
    expect(q.wear).toBe(0);
    q.wear = 99.9;
    for (let i = 0; i < 20; i++) wearPitcher(q, 100, true, 3);
    expect(q.wear).toBe(100);
  });

  it('オフに抜ける。年齢が高いほど残る', () => {
    const left = (age: number) => { const p = { age, wear: 60 } as Player; fadeWear(p); return wearOf(p); };
    expect(left(24)).toBe(27);
    expect(left(33)).toBeGreaterThan(left(24));
    expect(left(45)).toBeLessThanOrEqual(60 * WEAR.keepMax);
  });

  it('疲労・けが・治る日数の倍率だけが上がり、能力は変わらない', () => {
    const w = world();
    const p = mine(w)[0];
    const before = [overall(p), JSON.stringify(p.bat)];
    p.wear = 100;
    expect([wearFactor(p, 'fatigue'), wearFactor(p, 'injury'), wearFactor(p, 'heal')]).toEqual([1.6, 2, 1.5]);
    expect([overall(p), JSON.stringify(p.bat)]).toEqual(before);
    expect(wearWord(p)).toBe('重い');
    p.wear = 0;
    expect(wearWord(p)).toBe('なし');
    expect(wearFactor(p, 'fatigue')).toBe(1);
  });

  it('初めからいる主力は年齢に応じてたまっていて、前のセーブにも1回だけ入る（後から入団した選手は0から）。何年続けても範囲に収まる', () => {
    const w = world(3, -1);
    const old = w.players.filter((p) => overall(p) >= 60 && !p.foreign);
    expect(old.some((p) => wearOf(p) > 0)).toBe(true);
    old[0].wear = 77;
    initWear(w);
    expect(old[0].wear).toBe(77);
    delete old[1].wear;
    initWear(w);
    expect(old[1].wear).toBeUndefined();
    for (let y = 0; y < 2; y++) { advanceDays(w, 999); runPostseason(w); runOffseasonAuto(w); }
    for (const p of w.players) { expect(wearOf(p)).toBeGreaterThanOrEqual(0); expect(wearOf(p)).toBeLessThanOrEqual(100); }
  });
});

describe('起用の方針', () => {
  const tire = (w: World, v: number) => { for (const p of mine(w)) p.fatigue = 0; const top = team(w).lineup.map((s) => s.player); top.forEach((p, i) => (p.fatigue = v + i)); return top; };

  it('休養を多めに：疲れた主力から3人までを休ませる。守備位置はそろい、休養日の選手は控えにも入らない', () => {
    const w = world();
    const top = tire(w, 20);
    w.season.settings[1].tactics.use = 'rest';
    const gt = team(w);
    const off = w.season.restDay!;
    expect(off.length).toBeGreaterThan(0);
    expect(off.length).toBeLessThanOrEqual(USE_REST.perGame);
    const ids = new Set([...gt.lineup.map((s) => s.player.id), ...gt.bench.map((p) => p.id)]);
    for (const id of off) { expect(top.some((p) => p.id === id)).toBe(true); expect(ids.has(id)).toBe(false); }
    expect(gt.lineup.map((s) => s.pos).sort()).toEqual(['1B', '2B', '3B', 'C', 'DH', 'OF', 'OF', 'OF', 'SS'].sort());
  });

  it('手で決めた打順でも、休む選手の枠だけを控えで埋め、疲れが取れたら元に戻す', () => {
    const w = world();
    const set = team(w).lineup.map((s) => ({ playerId: s.player.id, pos: s.pos as 'C' }));
    w.season.settings[1].lineup = set;
    tire(w, 20);
    w.season.settings[1].tactics.use = 'rest';
    const gt = team(w);
    const off = new Set(w.season.restDay);
    expect(off.size).toBeGreaterThan(0);
    gt.lineup.forEach((s, i) => { if (!off.has(set[i].playerId)) expect(s.player.id).toBe(set[i].playerId); });
    expect(w.season.settings[1].lineup).toEqual(set);
    for (const p of mine(w)) p.fatigue = 0;
    expect(team(w).lineup.map((s) => s.player.id)).toEqual(set.map((x) => x.playerId));
    // 標準とメンバー固定は、手で決めた打順を休ませない
    for (const use of ['normal', 'fixed'] as const) {
      tire(w, 90);
      w.season.settings[1].tactics.use = use;
      expect(team(w).lineup.map((s) => s.player.id)).toEqual(set.map((x) => x.playerId));
    }
  });

  it('自動のスタメン：標準は疲れた野手を外し、メンバー固定は外さない', () => {
    const w = world();
    const top = team(w).lineup.map((s) => s.player.id).sort();
    for (const p of mine(w)) p.fatigue = top.includes(p.id) ? 0 : 5;
    const star = mine(w).find((p) => p.id === top[0])!;
    star.fatigue = 60;
    expect(team(w).lineup.some((s) => s.player === star)).toBe(false);
    w.season.settings[1].tactics.use = 'fixed';
    expect(team(w).lineup.map((s) => s.player.id).sort()).toEqual(top);
  });

  it('ポストシーズンは、休養を多めにしていても主力を休ませない', () => {
    const w = world(5);
    advanceDays(w, 999);
    startPostseason(w);
    w.season.settings[1].tactics.use = 'rest';
    for (const p of mine(w)) p.fatigue = 40;
    team(w);
    expect(w.season.restDay).toEqual([]);
  });

  it('他球団も、3つの方針から選ぶ', () => {
    const uses = new Set<string>();
    for (let s = 1; s <= 4; s++) { const w = world(s); for (const t of w.teams) if (t.id !== 1) uses.add(w.season.settings[t.id].tactics.use ?? 'normal'); }
    expect(uses).toEqual(new Set(['fixed', 'normal', 'rest']));
  });
});
