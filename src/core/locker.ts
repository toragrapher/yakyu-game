// ロッカールーム：一軍・二軍の入れ替えと、打順・投手の役割を「仮」に動かし、確定でまとめて反映する
import { FIRST_TEAM_SIZE, FOREIGN_FIRST_TEAM_LIMIT, ROTATION_SIZE, SETUP_SIZE } from '../config/league';
import { breakPromise, promised } from './deal';
import { prioritySet } from './priority';
import { lineupProblem } from './season/lineupCheck';
import { lineupPlan } from './season/lineupPlan';
import { pitchingPlan, type PitchingSetting } from './season/pitchingPlan';
import { demote, promote } from './season/roster';
import type { World } from './season/types';
import { buildGameTeam } from './sim/lineup';
import type { LineupPos } from './sim/types';
import type { Player } from './types';

export interface LockerState {
  teamId: number;
  /** 一軍に登録する選手 */
  first: number[];
  /** スタメン（打順。DHあり） */
  lineup: { playerId: number | null; pos: LineupPos }[];
  /** 先発ローテ（6枠） */
  rotation: (number | null)[];
  /** セットアッパー（7回・8回） */
  setup: (number | null)[];
  closer: number | null;
  /** 手で動かした（確定すると手動の設定になる） */
  lineupManual: boolean;
  pitchManual: boolean;
  /** 打順を動かしたか（動かしていなければ、確定しても元の設定を変えない。けがの選手が戻れば、元の打順に戻る） */
  lineupChanged: boolean;
  /** 投手の枠を動かしたか（動かしていなければ、確定しても元の設定を変えない） */
  pitchChanged: boolean;
  /** 先発・勝ちパターン・抑えから、手で外した投手（空きを自動で埋めるとき、後回しにする） */
  dropped: number[];
  dirty: boolean;
}

/** 入れ替えの場所 */
export type Slot =
  | { k: 'lineup'; i: number }
  | { k: 'rot'; i: number }
  | { k: 'setup'; i: number }
  | { k: 'closer' }
  | { k: 'bench'; id: number }
  | { k: 'relief'; id: number }
  | { k: 'farm'; id: number }
  | { k: 'area'; name: 'bench' | 'relief' | 'farm' };

const pById = (w: World, id: number) => w.players.find((p) => p.id === id)!;
const isP = (p: Player) => p.mainPos === 'P';

/** 自動で組んだ場合の打順 */
function autoLineup(w: World, teamId: number, first: number[]): LockerState['lineup'] {
  const team = w.teams.find((t) => t.id === teamId)!;
  // 試合と同じ並びで渡す（同じ力の選手がいるとき、画面と試合で打順が変わらないように）
  const reg = new Set(first);
  const players = w.players.filter((p) => reg.has(p.id));
  const gt = buildGameTeam(team, players, { dh: true, prefer: prioritySet(w, teamId) });
  return gt.lineup.map((s) => ({ playerId: s.player.id, pos: s.pos }));
}

/** 先発・勝ちパターン・抑え。set の枠は守り、空いた枠は自動で埋める */
function fillPitching(w: World, teamId: number, first: number[], set: PitchingSetting | null, dropped: number[] = []): Pick<LockerState, 'rotation' | 'setup' | 'closer'> {
  const all = first.map((id) => pById(w, id)).filter(isP);
  const fit = all.filter((p) => !p.injury);
  const plan = pitchingPlan(w, teamId, fit.length >= 10 ? fit : all, set, new Set(dropped));
  const pad = (ps: Player[], n: number): (number | null)[] => Array.from({ length: n }, (_, i) => ps[i]?.id ?? null);
  // セットアッパーが1人だけなら、8回の枠に出す
  const setup = plan.setup.length === 1 ? [null, plan.setup[0].id] : pad(plan.setup, SETUP_SIZE);
  return { rotation: pad(plan.rotation, ROTATION_SIZE), setup, closer: plan.closer?.id ?? null };
}

/** 今の状態からロッカールームを開く */
export function openLocker(w: World, teamId = w.userTeamId): LockerState {
  const s = w.season;
  const first = [...(s.firstTeam[teamId] ?? [])];
  const st = s.settings[teamId];
  // 手で決めた打順は、抜けた選手の枠だけを控えから埋めて出す
  const all = w.players.filter((p) => first.includes(p.id) && !isP(p));
  const fit = all.filter((p) => !p.injury);
  const plan = lineupPlan(st.lineup, fit.length >= 9 ? fit : all, prioritySet(w, teamId));
  const lineup = plan ? plan.map((x) => ({ playerId: x.player.id, pos: x.pos })) : autoLineup(w, teamId, first);
  return {
    teamId,
    first,
    lineup,
    ...fillPitching(w, teamId, first, st),
    lineupManual: !!plan,
    lineupChanged: false,
    pitchManual: !!(st.rotation || st.setup || st.closer != null),
    pitchChanged: false,
    dropped: [],
    dirty: false,
  };
}

/** 手で決めた打順から今抜けている選手と、代わりに入っている選手 */
export function lineupSubs(w: World, L: LockerState): { out: Player; inn: Player }[] {
  const st = w.season.settings[L.teamId]?.lineup;
  if (!st || L.lineupChanged || !L.lineupManual) return [];
  return st.flatMap((x, i) => {
    const [out, inn] = [w.players.find((p) => p.id === x.playerId && p.teamId === L.teamId && !p.retired), L.lineup[i]?.playerId];
    return out && inn != null && inn !== out.id ? [{ out, inn: pById(w, inn) }] : [];
  });
}

/** 控え野手（一軍でスタメンにいない野手） */
export function benchOf(w: World, L: LockerState): number[] {
  const inLineup = new Set(L.lineup.map((x) => x.playerId));
  return L.first.filter((id) => !isP(pById(w, id)) && !inLineup.has(id));
}

/** 中継ぎ（一軍の投手で、先発・勝ちパターン・抑え以外） */
export function reliefOf(w: World, L: LockerState): number[] {
  const used = new Set([...L.rotation, ...L.setup, L.closer].filter((x): x is number => x != null));
  return L.first.filter((id) => isP(pById(w, id)) && !used.has(id));
}

/** 二軍（支配下と育成） */
export function farmOf(w: World, L: LockerState): number[] {
  const reg = new Set(L.first);
  return w.players.filter((p) => p.teamId === L.teamId && !p.retired && !reg.has(p.id)).map((p) => p.id);
}

function occupant(L: LockerState, s: Slot): number | null {
  switch (s.k) {
    case 'lineup': return L.lineup[s.i]?.playerId ?? null;
    case 'rot': return L.rotation[s.i] ?? null;
    case 'setup': return L.setup[s.i] ?? null;
    case 'closer': return L.closer;
    case 'area': return null;
    default: return s.id;
  }
}

type Place = 'fielder' | 'pitcher' | 'farm';
function placeKind(s: Slot): Place {
  if (s.k === 'lineup' || s.k === 'bench' || (s.k === 'area' && s.name === 'bench')) return 'fielder';
  if (s.k === 'farm' || (s.k === 'area' && s.name === 'farm')) return 'farm';
  return 'pitcher';
}

/** 選手を、どの枠からも外す（一軍の登録はそのまま） */
function detach(L: LockerState, id: number): void {
  for (const x of L.lineup) if (x.playerId === id) x.playerId = null;
  L.rotation = L.rotation.map((x) => (x === id ? null : x));
  L.setup = L.setup.map((x) => (x === id ? null : x));
  if (L.closer === id) L.closer = null;
}

function putAt(L: LockerState, s: Slot, id: number | null): void {
  if (id != null) {
    if (placeKind(s) === 'farm') L.first = L.first.filter((x) => x !== id);
    else if (!L.first.includes(id)) L.first.push(id);
  }
  switch (s.k) {
    case 'lineup': L.lineup[s.i].playerId = id; break;
    case 'rot': L.rotation[s.i] = id; break;
    case 'setup': L.setup[s.i] = id; break;
    case 'closer': L.closer = id; break;
    default: break;
  }
}

/**
 * 2つの場所の選手を入れ替える（仮）。片方が空き（枠やエリア）なら移動になる。
 * 入れられない組み合わせなら理由を返す。
 */
export function swapSlots(w: World, L: LockerState, a: Slot, b: Slot, date: string): string | null {
  const ida = occupant(L, a);
  const idb = occupant(L, b);
  if (ida == null && idb == null) return null;
  if (ida === idb) return null;
  const check = (id: number | null, to: Slot): string | null => {
    if (id == null) return null;
    const p = pById(w, id);
    const kind = placeKind(to);
    if (kind === 'fielder' && isP(p)) return '投手は野手の枠に入れられません';
    if (kind === 'pitcher' && !isP(p)) return '野手は投手の枠に入れられません';
    if (kind !== 'farm') {
      if (p.contract !== 'roster') return '育成選手は一軍に登録できません';
      if (p.injury) return `${p.familyName}は故障中です（復帰まで約${p.injury.days}日）`;
      // 確定済みで二軍にいる選手は、再登録の制限を確かめる（仮に落とした選手はリセット扱いなので戻せる）
      const wasFirst = (w.season.firstTeam[L.teamId] ?? []).includes(id);
      const after = w.season.recallAfter[id];
      if (!wasFirst && after && date < after) return `${p.familyName}は${after.slice(5).replace('-', '/')}まで一軍に戻せません`;
    }
    return null;
  };
  const why = check(ida, b) ?? check(idb, a);
  if (why) return why;
  if (a.k === 'lineup' && b.k === 'lineup') {
    // スタメンどうしは打順だけを入れ替える（守備位置は選手に付いていく）
    [L.lineup[a.i], L.lineup[b.i]] = [L.lineup[b.i], L.lineup[a.i]];
    L.lineupManual = L.lineupChanged = true;
    L.dirty = true;
    return null;
  }
  // 先発・勝ちパターン・抑えから中継ぎへ移した投手を覚えておく
  const role = (x: Slot) => x.k === 'rot' || x.k === 'setup' || x.k === 'closer';
  const relief = (x: Slot) => x.k === 'relief' || (x.k === 'area' && x.name === 'relief');
  for (const [id, from, to] of [[ida, a, b], [idb, b, a]] as const) {
    if (id == null) continue;
    if (role(from) && relief(to)) L.dropped.push(id);
    else if (role(to)) L.dropped = L.dropped.filter((x) => x !== id);
  }
  if (ida != null) detach(L, ida);
  if (idb != null) detach(L, idb);
  // 一軍の登録人数は、確定のときにまとめて確かめる
  putAt(L, b, ida);
  putAt(L, a, idb);
  for (const s of [a, b]) {
    const k = placeKind(s);
    if (k === 'fielder' || (k === 'farm' && [ida, idb].some((id) => id != null && !isP(pById(w, id))))) L.lineupManual = L.lineupChanged = true;
    if (k === 'pitcher' || (k === 'farm' && [ida, idb].some((id) => id != null && isP(pById(w, id))))) { L.pitchManual = true; L.pitchChanged = true; }
  }
  // 一軍から外れた選手がスタメン・役割に残らないように
  for (const id of [ida, idb]) if (id != null && !L.first.includes(id)) detach(L, id);
  L.dirty = true;
  return null;
}

/** スタメンの守備位置を変える（仮） */
export function setLineupPos(L: LockerState, i: number, pos: LineupPos): void {
  L.lineup[i].pos = pos;
  L.lineupManual = L.lineupChanged = true;
  L.dirty = true;
}

/** 打順・投手の役割を自動に戻す（仮。一軍の顔ぶれはそのまま） */
export function resetToAuto(w: World, L: LockerState, part: 'lineup' | 'pitching'): void {
  if (part === 'lineup') {
    L.lineup = autoLineup(w, L.teamId, L.first);
    L.lineupManual = false;
    L.lineupChanged = true;
  } else {
    Object.assign(L, fillPitching(w, L.teamId, L.first, null));
    L.pitchManual = false;
    L.pitchChanged = true;
    L.dropped = [];
  }
  L.dirty = true;
}

/** 確定する前の確認（問題があれば理由） */
export function lockerProblem(w: World, L: LockerState): string | null {
  const ps = L.first.map((id) => pById(w, id));
  if (ps.length > FIRST_TEAM_SIZE) return `一軍は${FIRST_TEAM_SIZE}人までです（今${ps.length}人）`;
  const foreign = ps.filter((p) => p.foreign).length;
  if (foreign > FOREIGN_FIRST_TEAM_LIMIT) return `一軍の助っ人は${FOREIGN_FIRST_TEAM_LIMIT}人までです（今${foreign}人）`;
  if (ps.filter((p) => p.mainPos === 'C').length < 2) return '一軍の捕手は2人以上必要です';
  if (ps.filter(isP).length < 10) return '一軍の投手は10人以上必要です';
  if (ps.filter((p) => !isP(p)).length < 10) return '一軍の野手は10人以上必要です';
  if (L.lineupManual) {
    if (L.lineup.some((x) => x.playerId == null)) return 'スタメンに空きがあります';
    const prob = lineupProblem(L.lineup as { playerId: number; pos: LineupPos }[], new Set(ps.filter((p) => !isP(p)).map((p) => p.id)));
    if (prob) return `スタメン：${prob}`;
  }
  return null;
}

/** 確定すると、一軍確約を破ることになる選手 */
export function brokenPromises(w: World, L: LockerState): Player[] {
  const after = new Set(L.first);
  return w.season.firstTeam[L.teamId].filter((id) => !after.has(id)).map((id) => pById(w, id)).filter(promised);
}

/** 確定：一軍・二軍の入れ替えと、打順・投手の設定を反映する */
export function commitLocker(w: World, L: LockerState, date: string): string | null {
  const why = lockerProblem(w, L);
  if (why) return why;
  for (const p of brokenPromises(w, L)) breakPromise(w, p, date);
  const before = new Set(w.season.firstTeam[L.teamId]);
  const after = new Set(L.first);
  for (const id of before) if (!after.has(id)) demote(w, pById(w, id), date);
  for (const id of after) if (!before.has(id)) promote(w, pById(w, id));
  const st = w.season.settings[L.teamId];
  if (L.lineupChanged) st.lineup = L.lineupManual ? L.lineup.map((x) => ({ playerId: x.playerId!, pos: x.pos })) : null;
  if (L.pitchChanged) {
    if (L.pitchManual) {
      // 空けた枠の分だけ人数を減らす。最低の人数（先発5人・セットアッパー1人・守護神）に足りなければ、自動で埋める
      const set = { rotation: L.rotation.filter((x) => x != null), setup: L.setup.filter((x) => x != null), closer: L.closer };
      const f = fillPitching(w, L.teamId, L.first, set, L.dropped);
      st.rotation = f.rotation.filter((x): x is number => x != null);
      st.setup = f.setup.filter((x): x is number => x != null);
      st.closer = f.closer;
    } else {
      st.rotation = null;
      st.setup = null;
      st.closer = null;
    }
  }
  L.dirty = false;
  return null;
}
