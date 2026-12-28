import { describe, expect, it } from 'vitest';
import { FIRST_TEAM_SIZE, FOREIGN_FIRST_TEAM_LIMIT } from '../src/config/league';
import { coverInjuries, healInjuries } from '../src/core/injury';
import { commitLocker, lineupSubs, openLocker, resetToAuto, swapSlots } from '../src/core/locker';
import { togglePriority } from '../src/core/priority';
import { advanceDay, advanceDays, createWorld } from '../src/core/season/advance';
import { levelPlayers, makeGameTeam } from '../src/core/season/gameTeam';
import { demote, fillForeign, foreignOnFirst, promote } from '../src/core/season/roster';
import type { World } from '../src/core/season/types';

const world = (seed: number): World => createWorld(seed, { teamCounts: [6, 6], games: 60, interleague: { mode: 'none', games: 0 }, dh: [true, true], postseason: { teams: [3, 3], advantage: true } }, 2027, 1);
const DAY = '2027-05-01';
const get = (w: World, id: number) => w.players.find((p) => p.id === id)!;
const manual = (w: World) => {
  const L = openLocker(w);
  expect(swapSlots(w, L, { k: 'lineup', i: 0 }, { k: 'lineup', i: 8 }, DAY)).toBeNull();
  expect(commitLocker(w, L, DAY)).toBeNull();
  return L.lineup.map((x) => ({ ...x }));
};

describe('手で決めた打順', () => {
  it('スタメンの1人がけがをしても、ほかの8人の打順と守備位置は変わらない。治って一軍に戻れば、元の打順に戻る', () => {
    const w = world(1);
    const want = manual(w);
    const star = get(w, want[3].playerId!);
    togglePriority(w, star.id);
    star.injury = { name: '試験', days: 5 };
    coverInjuries(w, 1, DAY);
    expect(star.level).toBe('farm');
    const L = openLocker(w);
    expect(L.lineupManual).toBe(true);
    for (let i = 0; i < 9; i++) if (i !== 3) expect(L.lineup[i]).toEqual(want[i]);
    expect(L.lineup[3].pos).toBe(want[3].pos);
    expect(L.lineup[3].playerId).not.toBe(star.id);
    expect(lineupSubs(w, L).map((x) => x.out.id)).toEqual([star.id]);
    // 試合にも、画面と同じ打順で出る
    expect(makeGameTeam(w, w.teams[0], 'first', true)!.lineup.map((s) => ({ playerId: s.player.id, pos: s.pos }))).toEqual(L.lineup);
    // 投手だけを動かして確定しても、元の打順の設定は消えない
    resetToAuto(w, L, 'pitching');
    expect(commitLocker(w, L, DAY)).toBeNull();
    healInjuries(w, 9, '2027-05-10');
    expect(star.level).toBe('first');
    expect(openLocker(w).lineup).toEqual(want);
  });

  it('シーズンを通して、一軍に残っている選手の打順は変わらない', () => {
    for (const seed of [2, 3]) {
      const w = world(seed);
      const want = manual(w);
      for (let i = 0; i < 12 && !w.season.finished; i++) {
        advanceDays(w, 5);
        const reg = new Set(levelPlayers(w, 1, 'first').filter((p) => !p.injury).map((p) => p.id));
        if (want.filter((x) => reg.has(x.playerId!)).length < 5) break;
        const L = openLocker(w);
        want.forEach((x, n) => { if (reg.has(x.playerId!)) expect(L.lineup[n]).toEqual(x); });
        expect(new Set(L.lineup.map((x) => x.playerId)).size).toBe(9);
      }
    }
  });
});

describe('けがからの復帰と、助っ人の枠', () => {
  it('優先して使う選手は、治ったその日に一軍へ戻る。優先でない選手は自動では戻らない', () => {
    for (const pri of [true, false]) {
      const w = world(4);
      const p = levelPlayers(w, 1, 'first').find((x) => x.mainPos === 'OF' && !x.foreign)!;
      if (pri) togglePriority(w, p.id);
      p.injury = { name: '試験', days: 3 };
      coverInjuries(w, 1, DAY);
      expect(p.level).toBe('farm');
      healInjuries(w, 1, '2027-05-02');
      expect(p.level).toBe('farm');
      healInjuries(w, 3, '2027-05-05');
      expect(p.level).toBe(pri ? 'first' : 'farm');
      expect(w.season.firstTeam[1].length).toBeLessThanOrEqual(FIRST_TEAM_SIZE);
      expect(w.season.news.some((n) => n.text.includes('登録し直しました'))).toBe(pri);
    }
  });

  it('助っ人が一軍を外れたら、枠の都合で二軍にいた、力が上の助っ人を上げる。弱ければ上げない', () => {
    const w = world(5);
    const first = () => levelPlayers(w, 1, 'first').filter((p) => p.foreign);
    // 一軍の枠を助っ人でいっぱいにする
    const spare = w.players.filter((p) => p.teamId !== 1 && p.foreign && p.mainPos === 'OF').slice(0, 2);
    for (const p of spare) { p.teamId = 1; p.level = 'farm'; for (const t of w.teams) w.season.firstTeam[t.id] = w.season.firstTeam[t.id].filter((x) => x !== p.id); }
    while (first().length < FOREIGN_FIRST_TEAM_LIMIT) { const [up, down] = [spare[0], levelPlayers(w, 1, 'first').find((p) => p.mainPos === 'OF' && !p.foreign)!]; demote(w, down, DAY); promote(w, up); }
    w.season.foreignGap = {};
    const wait = spare[1];
    const set = (v: number) => { for (const k of ['contact', 'power', 'speed', 'defense'] as const) wait.bat[k] = v; };
    const out = first().find((p) => p !== wait)!;
    out.injury = { name: '試験', days: 40 };
    set(20);
    const copy = JSON.parse(JSON.stringify(w)) as World;
    coverInjuries(copy, 1, DAY);
    expect(get(copy, wait.id).level).toBe('farm');
    set(90);
    coverInjuries(w, 1, DAY);
    expect(wait.level).toBe('first');
    expect(foreignOnFirst(w, 1)).toBeLessThanOrEqual(FOREIGN_FIRST_TEAM_LIMIT);
    expect(w.season.firstTeam[1].length).toBeLessThanOrEqual(FIRST_TEAM_SIZE);
  });

  it('自動の入れ替えがオンなら、手で助っ人を落とした次の試合の前に見直す。オフなら動かさない', () => {
    for (const auto of [true, false]) {
      const w = world(6);
      w.season.settings[1].autoRoster = auto;
      const f = w.players.filter((p) => p.teamId === 1 && p.foreign && p.level === 'farm' && !p.injury)[0] ?? (() => { const p = w.players.find((x) => x.teamId === 2 && x.foreign && !x.pitch)!; p.teamId = 1; p.level = 'farm'; w.season.firstTeam[2] = w.season.firstTeam[2].filter((x) => x !== p.id); return p; })();
      if (f.pitch) Object.assign(f.pitch, { velocity: 95, control: 95, breaking: 95 }); else Object.assign(f.bat, { contact: 95, power: 95, speed: 95, defense: 95 });
      const down = levelPlayers(w, 1, 'first').find((p) => p.foreign && p !== f && !!p.pitch === !!f.pitch)!;
      const sub = w.players.find((p) => p.teamId === 1 && p.level === 'farm' && !p.foreign && p.contract === 'roster' && p.mainPos === down.mainPos && !p.injury)!;
      demote(w, down, DAY);
      promote(w, sub);
      advanceDay(w);
      expect(f.level).toBe(auto ? 'first' : 'farm');
      expect(fillForeign(w, 1, DAY).every((m) => m.up !== down)).toBe(true);
    }
  });
});
