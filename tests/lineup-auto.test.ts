import { describe, expect, it } from 'vitest';
import { PITCHER_MIN, ROTATION_MIN, ROTATION_SIZE, SETUP_MIN } from '../src/config/league';
import { PRIORITY_KEEP } from '../src/config/priority';
import { commitLocker, openLocker, reliefOf, resetToAuto, swapSlots } from '../src/core/locker';
import { isPriority, togglePriority } from '../src/core/priority';
import { advanceDays, createWorld } from '../src/core/season/advance';
import { selectFirstTeam } from '../src/core/season/firstTeam';
import { levelPlayers, makeGameTeam } from '../src/core/season/gameTeam';
import { pitchingPlan } from '../src/core/season/pitchingPlan';
import { demote, promote, reviewRoster, rosterValue } from '../src/core/season/roster';
import type { World } from '../src/core/season/types';
import { startNextSeason } from '../src/core/offseason/offseason';

const world = (seed: number): World => createWorld(seed, { teamCounts: [6, 6], games: 60, interleague: { mode: 'none', games: 0 }, dh: [true, true], postseason: { teams: [3, 3], advantage: true } }, 2027, 1);
const DAY = '2027-05-01';
const get = (w: World, id: number) => w.players.find((p) => p.id === id)!;
/** 先発5人以上・勝ちパターン1人以上・抑えがそろい、同じ選手が2か所にいない */
const full = (L: { rotation: (number | null)[]; setup: (number | null)[]; closer: number | null }) => {
  const ids = [...L.rotation, ...L.setup, L.closer].filter((x) => x != null);
  expect(L.rotation).toHaveLength(ROTATION_SIZE);
  expect(L.rotation.filter((x) => x != null).length).toBeGreaterThanOrEqual(ROTATION_MIN);
  expect(L.setup.filter((x) => x != null).length).toBeGreaterThanOrEqual(SETUP_MIN);
  expect(L.closer).not.toBeNull();
  expect(new Set(ids).size).toBe(ids.length);
};

describe('投手の自動編成', () => {
  it('手で決めた先発・勝ちパターン・抑えが一軍を外れても、枠は空かない。残った選手の枠は動かない', () => {
    const w = world(1);
    const L = openLocker(w);
    // 手動の設定にする
    expect(swapSlots(w, L, { k: 'relief', id: reliefOf(w, L)[0] }, { k: 'setup', i: 0 }, DAY)).toBeNull();
    expect(commitLocker(w, L, DAY)).toBeNull();
    const st = w.season.settings[1];
    const gone = [st.rotation![0], st.rotation![2], st.rotation![5], st.closer!, st.setup![1]];
    for (const id of gone) {
      const p = get(w, id);
      const up = w.players.find((x) => x.teamId === 1 && x.level === 'farm' && x.contract === 'roster' && x.pitch && !x.injury && !x.foreign && x.role === (p.role === 'SP' ? 'SP' : 'RP') && !gone.includes(x.id))!;
      demote(w, p, DAY);
      promote(w, up);
    }
    const M = openLocker(w);
    full(M);
    for (const i of [1, 3, 4]) expect(M.rotation[i]).toBe(st.rotation![i]);
    expect(M.setup[0]).toBe(st.setup![0]);
    // 野手だけを動かして確定しても、投手の設定（外れている選手の枠）は変わらない
    const before = JSON.stringify([st.rotation, st.setup, st.closer]);
    expect(swapSlots(w, M, { k: 'lineup', i: 0 }, { k: 'lineup', i: 1 }, DAY)).toBeNull();
    expect(commitLocker(w, M, DAY)).toBeNull();
    expect(JSON.stringify([st.rotation, st.setup, st.closer])).toBe(before);
    // 試合にも、抑えと勝ちパターンがそろって臨む
    const gt = makeGameTeam(w, w.teams[0], 'first', true)!;
    expect(gt.closer).not.toBeNull();
    expect(gt.setup).toHaveLength(2);
  });

  it('枠を空けたまま確定しても自動で埋まる。外したばかりの投手は、ほかにいれば戻さない', () => {
    const w = world(2);
    const L = openLocker(w);
    const out = [L.rotation[0]!, L.rotation[1]!];
    const closer = L.closer!;
    expect(swapSlots(w, L, { k: 'rot', i: 1 }, { k: 'area', name: 'relief' }, DAY)).toBeNull();
    expect(swapSlots(w, L, { k: 'rot', i: 0 }, { k: 'area', name: 'relief' }, DAY)).toBeNull();
    expect(swapSlots(w, L, { k: 'closer' }, { k: 'area', name: 'relief' }, DAY)).toBeNull();
    expect(commitLocker(w, L, DAY)).toBeNull();
    const M = openLocker(w);
    full(M);
    for (const id of out) expect(M.rotation).not.toContain(id);
    expect(M.closer).not.toBe(closer);
  });

  it('先発は5人、セットアッパーは1人まで減らせる。それより少なければ自動で埋まる', () => {
    const w = world(8);
    const L = openLocker(w);
    const relief = { k: 'area', name: 'relief' } as const;
    expect(swapSlots(w, L, { k: 'rot', i: 5 }, relief, DAY)).toBeNull();
    expect(swapSlots(w, L, { k: 'setup', i: 0 }, relief, DAY)).toBeNull();
    const keep = [L.rotation.slice(0, 5), L.setup[1], L.closer];
    expect(commitLocker(w, L, DAY)).toBeNull();
    const M = openLocker(w);
    expect([M.rotation.slice(0, 5), M.setup[1], M.closer]).toEqual(keep);
    expect([M.rotation[5], M.setup[0]]).toEqual([null, null]);
    const gt = makeGameTeam(w, w.teams[0], 'first', true)!;
    expect(gt.setup.map((p) => p.id)).toEqual([keep[1]]);
    // さらに減らしても、最低の人数までは埋まる
    for (const s of [{ k: 'rot', i: 4 }, { k: 'rot', i: 3 }, { k: 'setup', i: 1 }, { k: 'closer' }] as const) expect(swapSlots(w, M, s, relief, DAY)).toBeNull();
    expect(commitLocker(w, M, DAY)).toBeNull();
    const N = openLocker(w);
    expect(N.rotation.filter((x) => x != null)).toHaveLength(5);
    expect(N.setup.filter((x) => x != null)).toHaveLength(1);
    expect(N.closer).not.toBeNull();
    // 5人にした球団は、入れ替えのあとも5人のまま
    advanceDays(w, 30);
    expect(openLocker(w).rotation.filter((x) => x != null)).toHaveLength(5);
    // 自動に戻すと、6人と2人に戻る
    const R = openLocker(w);
    resetToAuto(w, R, 'pitching');
    expect(commitLocker(w, R, DAY)).toBeNull();
    expect(w.season.settings[1].rotation).toBeNull();
    expect(openLocker(w).setup.every((x) => x != null)).toBe(true);
  });

  it('先発や抑えの本職が何人しかいなくても、役割はすべて埋まる', () => {
    const w = world(3);
    const ps = w.players.filter((p) => p.teamId === 1 && p.pitch && p.contract === 'roster');
    const sp = ps.filter((p) => p.role === 'SP');
    const rp = ps.filter((p) => p.role !== 'SP');
    for (const list of [[...sp.slice(0, 3), ...rp.slice(0, 10)], sp.slice(0, 13), rp.slice(0, 13), [...sp.slice(0, 5), ...rp.slice(0, 5)]]) {
      const plan = pitchingPlan(w, 1, list);
      const ids = [...plan.rotation, ...plan.setup, plan.closer!].map((p) => p.id);
      expect(new Set(ids).size).toBe(ids.length);
      // 本職の先発が足りないときは、中継ぎを無理に6人目に回さず、5人で組む
      expect(plan.rotation).toHaveLength(list.filter((p) => p.role === 'SP').length >= 6 ? 6 : 5);
      expect(plan.setup).toHaveLength(2);
      expect(plan.closer).not.toBeNull();
    }
  });

  it('自動の入れ替えは、足りない先発を二軍から補う', () => {
    const w = world(4);
    const sps = levelPlayers(w, 1, 'first').filter((p) => p.role === 'SP');
    const rps = w.players.filter((p) => p.teamId === 1 && p.level === 'farm' && p.contract === 'roster' && p.pitch && p.role !== 'SP' && !p.foreign);
    const n = Math.min(3, rps.length);
    for (let i = 0; i < n; i++) { demote(w, sps[i], '2027-04-01'); promote(w, rps[i]); }
    const count = () => levelPlayers(w, 1, 'first').filter((p) => p.role === 'SP').length;
    for (let i = 0; i < 4; i++) reviewRoster(w, 1, `2027-05-${String(1 + i * 7).padStart(2, '0')}`);
    expect(count()).toBeGreaterThanOrEqual(PITCHER_MIN.SP);
  });

  it('シーズンを通して、どの日にロッカーを開いても枠がそろっている', () => {
    const w = world(5);
    const L = openLocker(w);
    swapSlots(w, L, { k: 'relief', id: reliefOf(w, L)[0] }, { k: 'closer' }, DAY);
    commitLocker(w, L, w.season.schedule.days[0].date);
    for (let i = 0; i < 12 && !w.season.finished; i++) { advanceDays(w, 5); full(openLocker(w)); }
  });
});

describe('優先して使う選手', () => {
  it('入れると二軍に落ちにくく、上がりやすい。何人でも選べ、育成は選べない', () => {
    const w = world(6);
    const first = levelPlayers(w, 1, 'first').filter((p) => p.mainPos === 'OF').sort((a, b) => rosterValue(w, a) - rosterValue(w, b));
    const weak = first[0];
    const rival = w.players.find((p) => p.teamId === 1 && p.level === 'farm' && p.contract === 'roster' && p.mainPos === 'OF' && !p.foreign)!;
    // 一軍でいちばん弱い野手より、二軍の1人だけが少し上
    const set = (p: typeof weak, v: number) => { for (const k of ['contact', 'power', 'speed', 'defense'] as const) p.bat[k] = v; };
    for (const p of w.players) if (p.teamId === 1 && !p.pitch) set(p, p === weak ? 45 : p === rival ? 45 + PRIORITY_KEEP - 4 : p.level === 'first' ? 70 : 20);
    expect(togglePriority(w, weak.id)).toBeNull();
    expect(isPriority(w, weak)).toBe(true);
    expect(reviewRoster(w, 1, DAY).some((m) => m.down === weak)).toBe(false);
    expect(togglePriority(w, weak.id)).toBeNull();
    expect(reviewRoster(w, 1, DAY).some((m) => m.down === weak)).toBe(true);
    // 開幕の一軍にも選ばれやすくなる
    const all = w.players.filter((p) => p.teamId === 1);
    expect(selectFirstTeam(all, [weak.id]).fielders).toContain(weak);
    const ik = all.find((p) => p.contract === 'ikusei')!;
    expect(togglePriority(w, ik.id)).toContain('育成');
    const rest = all.filter((p) => p.contract === 'roster');
    // 人数の上限はない。全員を選んでも、入れ替えと編成は動く
    for (const p of rest) expect(togglePriority(w, p.id)).toBeNull();
    expect(w.season.settings[1].priority).toHaveLength(rest.length);
    reviewRoster(w, 1, '2027-06-01');
    full(openLocker(w));
  });

  it('自動のスタメンと先発に選ばれやすくなり、翌年にも引き継がれる', () => {
    const w = world(7);
    const L = openLocker(w);
    const bench = levelPlayers(w, 1, 'first').filter((p) => !p.pitch && p.mainPos !== 'C' && !L.lineup.some((x) => x.playerId === p.id)).sort((a, b) => rosterValue(w, b) - rosterValue(w, a))[0];
    const at = (id: number) => openLocker(w).lineup.some((x) => x.playerId === id);
    expect(at(bench.id)).toBe(false);
    for (const k of ['contact', 'power', 'speed', 'defense'] as const) bench.bat[k] += 3;
    const was = at(bench.id);
    togglePriority(w, bench.id);
    expect(at(bench.id) || was).toBe(true);
    const M = openLocker(w);
    resetToAuto(w, M, 'pitching');
    full(M);
    startNextSeason(w);
    expect(w.season.settings[1].priority).toContain(bench.id);
  });
});
