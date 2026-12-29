// 打順・守備・投手陣の自動編成（AIと、ユーザーの初期設定に使う）
import { FIT, ROLE_DROP, ROLE_FIT } from '../../config/balance';
import { SETUP_SIZE } from '../../config/league';
import type { PlayBonus } from '../priority';
import { pitcherOverall } from '../ratings';
import type { FieldPos, PitcherRole, Player, Tactics, Team } from '../types';
import type { GameTeam, LineupSlot } from './types';

/** 本職以外を守るときの最低限の適性 */
const DEFAULT_FIT: Record<FieldPos, number> = { C: 10, '1B': 55, '2B': 25, '3B': 30, SS: 15, OF: 40 };
/** 守備の重さ（ポジションごと） */
const DEF_WEIGHT: Record<FieldPos, number> = { C: 0.5, SS: 0.45, '2B': 0.35, '3B': 0.25, OF: 0.25, '1B': 0.1 };
/** 守備位置を決める順番（難しいポジションから） */
const FILL_ORDER: FieldPos[] = ['C', 'SS', '2B', '3B', 'OF', 'OF', 'OF', '1B'];

export function fitAt(p: Player, pos: FieldPos): number {
  return p.posFit[pos] ?? DEFAULT_FIT[pos];
}

/** 適性が足りないときに、その試合で能力から引くポイント */
export const fitDrop = (fit: number): number => (fit >= FIT.ok ? 0 : FIT.base + (FIT.ok - fit) * FIT.per);
/** その守備位置で出たときに、巧打・長打・走塁から引くポイント（指名打者・代打・代走・投手は0） */
export const posDrop = (p: Player, pos: LineupSlot['pos'] | 'PH'): number => (p.pitch || pos === 'DH' || pos === 'P' || pos === 'PH' || pos === 'PR' ? 0 : fitDrop(fitAt(p, pos)));

/** 投手の役割の適性（0〜100。本職は100） */
export function roleFit(p: Player, role: PitcherRole): number {
  if (p.role === role || !p.pitch) return 100;
  const line = (v: number, f: { slope: number; at50: number; range: readonly [number, number] }) => Math.max(f.range[0], Math.min(f.range[1], (v - 50) * f.slope + f.at50));
  if (role === 'SP') return line(p.pitch.stamina, ROLE_FIT.toSp);
  const best = Math.max(p.pitch.velocity, p.pitch.breaking);
  if (p.role === 'SP') return line(best, role === 'RP' ? ROLE_FIT.spToRp : ROLE_FIT.spToCl);
  return role === 'RP' ? ROLE_FIT.clToRp : line(best, ROLE_FIT.toCl);
}
/** その役割で投げたときに、速球・制球・変化球から引くポイント */
export function roleDrop(p: Player, role: PitcherRole): number {
  const fit = roleFit(p, role);
  return fit >= FIT.ok ? (100 - fit) * ROLE_DROP.ok : ROLE_DROP.base + (FIT.ok - fit) * ROLE_DROP.per;
}

/** その守備位置での守備力（適性で割り引く） */
export function defenseAt(p: Player, pos: FieldPos): number {
  return p.bat.defense * (0.4 + 0.6 * (fitAt(p, pos) / 100));
}

const offense = (p: Player) => p.bat.contact * 0.5 + p.bat.power * 0.4 + p.bat.speed * 0.1;
const valueAt = (p: Player, pos: FieldPos) => (offense(p) - posDrop(p, pos)) * (1 - DEF_WEIGHT[pos]) + defenseAt(p, pos) * DEF_WEIGHT[pos];

/** 9人（またはDHなしの8人＋投手）の打順を組む */
export function battingOrder(hitters: { player: Player; pos: LineupSlot['pos'] }[]): LineupSlot[] {
  const pool = hitters.filter((h) => h.pos !== 'P');
  const pitcher = hitters.find((h) => h.pos === 'P');
  const take = (score: (p: Player) => number) => {
    let best = 0;
    for (let i = 1; i < pool.length; i++) if (score(pool[i].player) > score(pool[best].player)) best = i;
    return pool.splice(best, 1)[0];
  };
  const order: (LineupSlot | undefined)[] = new Array(9);
  order[3] = take((p) => p.bat.power + p.bat.contact * 0.4); // 4番
  order[2] = take((p) => p.bat.contact + p.bat.power * 0.8); // 3番
  order[0] = take((p) => p.bat.contact + p.bat.speed * 0.8); // 1番
  order[4] = take((p) => p.bat.power + p.bat.contact * 0.5); // 5番
  order[1] = take((p) => p.bat.contact + p.bat.speed * 0.3); // 2番
  const restSlots = pitcher ? [5, 6, 7] : [5, 6, 7, 8];
  for (const s of restSlots) order[s] = take((p) => offense(p));
  if (pitcher) order[8] = pitcher;
  return order as LineupSlot[];
}

/** 本職・サブ以外の位置を守らせるときの減点（ほかに守れる選手がいれば、そちらを使うように大きくする） */
const MISFIT_BASE = 15;
/** 「守れる」とみなす適性 */
export const FIT_OK = FIT.ok;
const misfit = (p: Player, pos: FieldPos) => Math.max(0, FIT_OK - fitAt(p, pos)) + (p.posFit[pos] == null ? MISFIT_BASE : 0);

/** 埋め方の表：意味のある mask（外野の3つは前から順に埋める）と、次に埋められる位置 */
const plans = new Map<number, { full: number; masks: number[]; steps: number[][] }>();
function plan(n: number): { full: number; masks: number[]; steps: number[][] } {
  let out = plans.get(n);
  if (out) return out;
  const of = FILL_ORDER.flatMap((x, i) => (x === 'OF' ? [i] : []));
  const full = (1 << n) - 1;
  const has = (m: number, s: number) => (m & (1 << s)) !== 0;
  const masks: number[] = [];
  for (let m = 0; m <= full; m++) if (of.every((s, k) => !has(m, s) || k === 0 || has(m, of[k - 1]))) masks.push(m);
  const steps = masks.map((m) => Array.from({ length: n }, (_, s) => s).filter((s) => !has(m, s) && (!of.includes(s) || of.indexOf(s) === of.filter((x) => has(m, x)).length)));
  plans.set(n, (out = { full, masks, steps }));
  return out;
}

/**
 * 野手の中から守備位置を決める。8つの位置（dh なら指名打者も）の組み合わせを全部比べて、合計がいちばんよいものを選ぶ。
 * prefer は、優先して使う選手。本職かサブで守れる選手を優先し、どうしても足りないときだけ、ほかの位置の選手を回す
 */
export function assignDefense(fielders: Player[], dh = false, prefer?: PlayBonus): { player: Player; pos: FieldPos | 'DH' }[] {
  const slots: (FieldPos | 'DH')[] = dh && fielders.length > FILL_ORDER.length ? [...FILL_ORDER, 'DH'] : FILL_ORDER;
  const { full, masks, steps } = plan(slots.length);
  // best[mask] ＝ mask の位置を埋めたときの、いちばんよい合計
  const best = new Float64Array(full + 1).fill(-Infinity);
  best[0] = 0;
  const choice: Int8Array[] = [];
  for (const p of fielders) {
    const pick = new Int8Array(full + 1).fill(-1);
    const score = slots.map((pos) => (pos === 'DH' ? offense(p) : valueAt(p, pos) - misfit(p, pos)) + (prefer?.get(p.id) ?? 0));
    // 大きい mask から見れば、同じ選手を2回使うことがない
    for (let k = masks.length - 1; k >= 0; k--) {
      const mask = masks[k];
      const base = best[mask];
      if (base === -Infinity) continue;
      for (const s of steps[k]) {
        const m = mask | (1 << s);
        const v = base + score[s];
        if (v > best[m]) {
          best[m] = v;
          pick[m] = s;
        }
      }
    }
    choice.push(pick);
  }
  // 人数が足りなければ、埋められた中でいちばん多く、いちばんよい形にする
  const bits = (m: number) => { let n = 0; for (let x = m; x; x &= x - 1) n++; return n; };
  let mask = 0;
  for (let m = 0; m <= full; m++) if (best[m] > -Infinity && (bits(m) > bits(mask) || (bits(m) === bits(mask) && best[m] > best[mask]))) mask = m;
  const result: { player: Player; pos: FieldPos | 'DH' }[] = [];
  for (let i = fielders.length - 1; i >= 0; i--) {
    const s = choice[i][mask];
    if (s < 0) continue;
    result.push({ player: fielders[i], pos: slots[s] });
    mask &= ~(1 << s);
  }
  return result.reverse();
}

/** 空いている枠を、残りの選手の中でその位置にいちばん合う選手で埋める（難しい守備位置から）。足りなければ null */
export function fillSlots(slots: { player: Player | null; pos: LineupSlot['pos'] }[], pool: Player[], prefer?: PlayBonus): { player: Player; pos: LineupSlot['pos'] }[] | null {
  const used = new Set(slots.flatMap((s) => (s.player ? [s.player.id] : [])));
  const out = slots.map((s) => ({ ...s }));
  const hard = (pos: LineupSlot['pos']) => { const i = FILL_ORDER.indexOf(pos as FieldPos); return i < 0 ? 99 : i; };
  for (const s of out.filter((x) => !x.player).sort((a, b) => hard(a.pos) - hard(b.pos))) {
    const score = (p: Player) => (s.pos === 'DH' ? offense(p) : valueAt(p, s.pos as FieldPos) - misfit(p, s.pos as FieldPos)) + (prefer?.get(p.id) ?? 0);
    const best = pool.filter((p) => !used.has(p.id)).sort((a, b) => score(b) - score(a))[0];
    if (!best) return null;
    s.player = best;
    used.add(best.id);
  }
  return out as { player: Player; pos: LineupSlot['pos'] }[];
}

const pOverall = (p: Player) => (p.pitch ? pitcherOverall(p.pitch, p.role ?? 'RP') : 0);

export interface BuildOptions {
  dh: boolean;
  starter?: Player;
  tactics?: Tactics;
  /** 打順の指定（DHありの9人）。DHなしの試合では DH を外して9番に投手を入れる */
  lineup?: { player: Player; pos: LineupSlot['pos'] }[];
  /** 抑えの指定 */
  closer?: Player | null;
  /** 勝ちパターン（7回・8回）の指定。足りなければ自動で補う */
  setup?: Player[];
  /** 勝ちパターンの人数（決めていなければ2人） */
  setupSize?: number;
  /** 優先して使う選手（自動で組むとき） */
  prefer?: PlayBonus;
}

/** 選手一覧から1試合の編成を自動で作る */
export function buildGameTeam(team: Team, players: Player[], opts: BuildOptions): GameTeam {
  const pitchers = players.filter((p) => p.mainPos === 'P');
  const fielders = players.filter((p) => p.mainPos !== 'P');
  const starters = pitchers.filter((p) => p.role === 'SP').sort((a, b) => pOverall(b) - pOverall(a));
  const starter = opts.starter ?? starters[0] ?? pitchers[0];

  let lineup: LineupSlot[];
  const used = new Set<number>();
  if (opts.lineup && opts.lineup.length === 9) {
    lineup = opts.lineup.map((s) => ({ player: s.player, pos: s.pos }));
    if (!opts.dh) {
      lineup = lineup.filter((s) => s.pos !== 'DH');
      lineup.push({ player: starter, pos: 'P' });
    }
    for (const s of lineup) used.add(s.player.id);
  } else {
    const hitters: { player: Player; pos: LineupSlot['pos'] }[] = assignDefense(fielders, opts.dh, opts.prefer);
    for (const h of hitters) used.add(h.player.id);
    if (!opts.dh) hitters.push({ player: starter, pos: 'P' });
    lineup = battingOrder(hitters);
  }
  const bench = fielders.filter((p) => !used.has(p.id)).sort((a, b) => offense(b) - offense(a));

  const relievers = pitchers.filter((p) => p.id !== starter.id && p.role !== 'SP').sort((a, b) => pOverall(b) - pOverall(a));
  const inPen = (p: Player | null | undefined) => !!p && pitchers.includes(p) && p.id !== starter.id;
  const closer = opts.closer !== undefined && inPen(opts.closer) ? opts.closer! : (relievers.find((p) => p.role === 'CL') ?? relievers.slice().sort((a, b) => pOverall(b) - roleDrop(b, 'CL') - (pOverall(a) - roleDrop(a, 'CL')))[0] ?? starters.find((p) => p.id !== starter.id) ?? null);
  const rest = relievers.filter((p) => p !== closer);
  const setupPick = (opts.setup ?? []).filter((p) => inPen(p) && p !== closer);
  // 先発以外の先発投手は、中継ぎが足りないときだけ勝ちパターンに入れる
  const otherStarters = starters.filter((p) => p.id !== starter.id && p !== closer);
  const setup = [...setupPick, ...[...rest, ...otherStarters].filter((p) => !setupPick.includes(p))].slice(0, opts.setupSize ?? SETUP_SIZE);
  const bullpen = rest.filter((p) => !setup.includes(p));
  return {
    team,
    lineup,
    bench,
    starter,
    setup,
    closer,
    // 先発以外の先発投手も、ロングリリーフとして最後に置く
    bullpen: [...bullpen, ...otherStarters.filter((p) => !setup.includes(p))],
    tactics: opts.tactics ?? { offense: 'normal', pitching: 'normal' },
  };
}
