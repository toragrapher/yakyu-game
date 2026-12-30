// 采配方針とヘッドコーチの相性。他球団も同じ計算で、方針とヘッドコーチを選ぶ（他球団の分は画面に出さない）
import { TACTIC_FIT } from '../config/balance';
import { AI_TACTIC, HEAD_FIT, OFFENSE_NAME, PITCHING_NAME, STYLES, type HeadStyle } from '../config/tactics';
import { AI_OPS, OP_NORMAL, OPS, type OpKey, type OpLevel } from '../config/ops';
import { AI_USE_AT, type UseKey } from '../config/wear';
import { clubOf } from './clubs';
import { wearOf } from './wear';
import { overall } from './ratings';
import type { Rng } from './rng';
import type { Coach, World } from './season/types';
import type { OffenseTactic, PitchingTactic, Player, Tactics } from './types';

export const isPitchingStyle = (s: HeadStyle): s is 'quickHook' | 'longStart' => s === 'quickHook' || s === 'longStart';
export const styleName = (s: HeadStyle): string => (isPitchingStyle(s) ? PITCHING_NAME[s] : OFFENSE_NAME[s]);
export const headOf = (w: World, teamId = w.userTeamId): Coach | undefined => clubOf(w, teamId)?.coaches?.head;

export const goodFit = (skill: number) => Math.max(HEAD_FIT.goodMin, HEAD_FIT.good + (skill - 50) * HEAD_FIT.goodPerSkill);
export const badFit = (skill: number) => -Math.max(HEAD_FIT.badMin, HEAD_FIT.bad - (skill - 50) * HEAD_FIT.badPerSkill);

/** 方針とヘッドコーチの相性。得意な方針なら上がり、同じ種類（攻撃か継投）の別の方針なら下がる。「標準」と、いないときは0 */
export function fitOf(head: Pick<Coach, 'style' | 'skill'> | undefined, t: Tactics): { offense: number; pitching: number } {
  const out = { offense: 0, pitching: 0 };
  if (!head?.style) return out;
  const axis = isPitchingStyle(head.style) ? 'pitching' : 'offense';
  if (t[axis] !== 'normal') out[axis] = t[axis] === head.style ? goodFit(head.skill) : badFit(head.skill);
  return out;
}

/** 得意な方針に合わせた采配 */
export const matchTactics = (t: Tactics, s: HeadStyle): Tactics => (isPitchingStyle(s) ? { ...t, pitching: s } : { ...t, offense: s });

/** 選手の顔ぶれから見た、方針ごとの見込みの勝ち数 */
function rosterWorth(w: World, teamId: number): Record<HeadStyle, number> {
  const bats = w.players.filter((p) => p.teamId === teamId && !p.retired && p.mainPos !== 'P').sort((a, b) => overall(b) - overall(a)).slice(0, 9);
  const share = (key: 'power' | 'speed' | 'contact', min: number) => bats.filter((p) => p.bat[key] >= min).length / 9;
  return {
    slugging: AI_TACTIC.slugging * share('power', TACTIC_FIT.slugging.threshold),
    speed: AI_TACTIC.speed * share('speed', TACTIC_FIT.speed.threshold),
    small: AI_TACTIC.small * share('contact', TACTIC_FIT.small.threshold),
    defense: AI_TACTIC.defense, quickHook: AI_TACTIC.quickHook, longStart: AI_TACTIC.longStart,
  };
}

/** そのヘッドコーチを雇ったときの見込み（他球団が選ぶときに使う） */
export function headWorth(w: World, teamId: number): (c: Coach | undefined) => number {
  const v = rosterWorth(w, teamId);
  const best = Math.max(v.slugging, v.speed, v.small, v.defense);
  return (c) => (!c?.style ? 0 : goodFit(c.skill) + (isPitchingStyle(c.style) ? v[c.style] - Math.max(v.quickHook, v.longStart) : v[c.style] - best));
}

/** 顔ぶれから見た、作戦ごとの向き（主力9人と控えの、いちばん効く能力） */
function opTraits(w: World, teamId: number): Record<OpKey, number> {
  const ps = w.players.filter((p) => p.teamId === teamId && !p.retired && p.mainPos !== 'P').sort((a, b) => overall(b) - overall(a));
  const mean = (list: Player[], f: (p: Player) => number) => list.reduce((s, p) => s + f(p), 0) / Math.max(1, list.length);
  const [main, bench] = [ps.slice(0, 9), ps.slice(9, 15)];
  const bat = (p: Player) => p.bat.contact * 0.55 + p.bat.power * 0.45;
  return {
    bunt: -mean(main, (p) => p.bat.power), steal: mean(main, (p) => p.bat.speed), hnr: mean(main, (p) => (p.bat.contact + p.bat.speed) / 2),
    ph: mean(bench, bat) - mean(main, bat), pr: mean(bench, (p) => p.bat.speed), def: mean(bench, (p) => p.bat.defense) - mean(main, (p) => p.bat.defense), ibb: 0,
  };
}

/** 他球団の作戦の頻度：リーグの平均より向いているほど多めにする */
function chooseAiOps(w: World, rng: Rng): Map<number, Partial<Record<OpKey, OpLevel>>> {
  const all = new Map(w.teams.map((t) => [t.id, opTraits(w, t.id)]));
  const mid = Object.fromEntries(OPS.map(({ key }) => [key, [...all.values()].reduce((s, x) => s + x[key], 0) / all.size])) as Record<OpKey, number>;
  return new Map([...all].map(([id, x]) => [id, Object.fromEntries(OPS.map(({ key }) => [key, AI_OPS.fixed.includes(key) ? OP_NORMAL : Math.max(AI_OPS.range[0], Math.min(AI_OPS.range[1], Math.round(OP_NORMAL + (x[key] - mid[key]) / AI_OPS.perLevel + rng.normal(0, AI_OPS.noise))))]))]));
}

/** 他球団の起用の方針：主力の年齢と勤続疲労が高く、控えとの差が小さい球団ほど、休養を多めにする */
function chooseAiUse(w: World): Map<number, UseKey> {
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  const raw = w.teams.map((t) => {
    const ps = w.players.filter((p) => p.teamId === t.id && !p.retired && p.mainPos !== 'P').sort((a, b) => overall(b) - overall(a));
    const [main, bench] = [ps.slice(0, 9), ps.slice(9, 15)];
    return { id: t.id, old: mean(main.map((p) => p.age + wearOf(p) / 10)), gap: mean(main.map(overall)) - mean(bench.map(overall)) };
  });
  const z = (f: (x: (typeof raw)[number]) => number) => {
    const m = mean(raw.map(f));
    const sd = Math.sqrt(mean(raw.map((x) => (f(x) - m) ** 2))) || 1;
    return (x: (typeof raw)[number]) => (f(x) - m) / sd;
  };
  const [old, gap] = [z((x) => x.old), z((x) => x.gap)];
  return new Map(raw.map((x) => { const v = old(x) - gap(x); return [x.id, v > AI_USE_AT ? 'rest' : v < -AI_USE_AT ? 'fixed' : 'normal']; }));
}

/** 他球団の采配を、選手の顔ぶれとヘッドコーチで決める（開幕のとき） */
export function chooseAiTactics(w: World, rng: Rng): void {
  const ops = chooseAiOps(w, rng);
  const use = chooseAiUse(w);
  for (const t of w.teams) {
    const st = w.season.settings[t.id];
    if (t.id === w.userTeamId || !st) continue;
    const v = rosterWorth(w, t.id);
    const head = headOf(w, t.id);
    const pick = <T extends string>(list: T[], score: (x: T) => number) => list.map((x) => ({ x, s: score(x) + rng.normal(0, AI_TACTIC.noise) })).sort((a, b) => b.s - a.s)[0].x;
    const worth = (s: HeadStyle) => { const f = fitOf(head, matchTactics({ offense: 'normal', pitching: 'normal' }, s)); return v[s] + f.offense + f.pitching; };
    st.tactics = {
      offense: pick<OffenseTactic>(['normal', ...STYLES.filter((s) => !isPitchingStyle(s))] as OffenseTactic[], (x) => (x === 'normal' ? 0 : worth(x))),
      pitching: pick<PitchingTactic>(['normal', 'quickHook', 'longStart'], (x) => (x === 'normal' ? 0 : worth(x))),
      use: use.get(t.id),
      ops: ops.get(t.id),
    };
  }
}
