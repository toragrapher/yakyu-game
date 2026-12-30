// 球団設立：リーグ設定・新球団・AI球団・初期メンバー（3方式）を決めて、最初のシーズンを始める
import { initWear } from './wear';
import { blurSalary } from './tryout';
import { initCareer } from './career';
import { initAiClubs } from './aiClub';
import { initScouts } from './scouts';
import {
  EXPANSION_MAX_PER_TEAM, EXPANSION_PROTECT, FILLER_CAP_SHIFT, INITIAL_MEMBERS, JOINT_TRYOUT_POOL, OMAKASE_GAP, ROOKIE_AGE,
  ROOKIE_CAP_SHIFT, ROOKIE_MAX, ROOKIE_POOL, ROOKIE_RIVAL_MAX, ROOKIE_RIVAL_NOISE, ROOKIE_RIVALS_PER_PICK, SLOT_SLACK, TRYOUT_AGE, TRYOUT_CAP_SHIFT, TRYOUT_POOL,
} from '../config/founding';
import { ROSTER_LIMIT } from '../config/league';
import { IKUSEI_TEMPLATE, ROSTER_TEMPLATE } from '../config/generate';
import { generatePlayer } from './generate/player';
import { NEW_CLUB_FUNDS } from '../config/newClub';
import { equalizeTeams, generateAiTeams } from './generate/team';
import { NameRegistry } from './names';
import { overall, potentialOverall } from './ratings';
import { Rng } from './rng';
import { salaryFor } from './salary';
import { newSeason } from './season/advance';
import { startFirstYear } from './offseason/offseason';
import { ensureDraftCandidates, temperRookie } from './draft';
import { initClub } from './facilities';
import { initCoaches } from './training';
import { refreshFame } from './fame';
import { initFinance } from './finance';
import { initFans } from './gate';
import type { World } from './season/types';
import type { LeagueConfig, MainPos, PitcherRole, Player, Team } from './types';

export type MemberMethod = 'expansion' | 'tryout' | 'omakase';

/** 新球団の情報（画面で入力する部分） */
export type NewTeamInput = Omit<Team, 'id' | 'league' | 'isUser'>;

/** 設立の途中の状態 */
export interface Founding {
  seed: number;
  year: number;
  rngState: number;
  config: LeagueConfig;
  userLeague: 0 | 1;
  teams: Team[];
  players: Player[];
  usedNames: string[];
  nextPlayerId: number;
  userTeamId: number;
  method: MemberMethod | null;
  /** 候補の選手ID（エクスパンション：プロテクト外、トライアウト：自由契約＋新人） */
  pool: number[];
  /** 指名・獲得した選手ID */
  picks: number[];
  /** 特別ドラフトの新人を獲った他球団（獲った順） */
  rivals: { teamId: number; playerId: number }[];
  /** この巡でまだ指名していない他球団 */
  rivalOrder: number[];
}

/** 区分：テンプレートの枠（投手の役割・守備位置） */
function slotKey(p: { mainPos: MainPos; role: PitcherRole | null }): string {
  return p.mainPos === 'P' ? `P:${p.role === 'CL' ? 'RP' : p.role}` : p.mainPos;
}

/** 区分ごとの基本人数（抑えは中継ぎに含める） */
function slotNeeds(template: typeof ROSTER_TEMPLATE): Map<string, { pos: MainPos; role?: PitcherRole; count: number }> {
  const m = new Map<string, { pos: MainPos; role?: PitcherRole; count: number }>();
  for (const t of template) {
    const key = slotKey({ mainPos: t.pos, role: t.role ?? null });
    const cur = m.get(key);
    if (cur) cur.count += t.count;
    else m.set(key, { pos: t.pos, role: t.role === 'CL' ? 'RP' : t.role, count: t.count });
  }
  return m;
}

/** 設立を始める：AI球団を作り、新球団の枠を用意する */
export function startFounding(seed: number, year: number, config: LeagueConfig, userLeague: 0 | 1, team: NewTeamInput): Founding {
  const rng = new Rng(seed);
  const names = new NameRegistry();
  const aiCounts: [number, number] = [config.teamCounts[0], config.teamCounts[1]];
  aiCounts[userLeague] -= 1;
  const { teams, players } = generateAiTeams(rng, names, aiCounts);
  const userTeamId = Math.max(...teams.map((t) => t.id)) + 1;
  const user: Team = { ...team, id: userTeamId, league: userLeague, isUser: true };
  // 新球団と色がかぶらないように、AI球団の名前（愛称）が同じなら変える
  for (const t of teams) if (t.name === user.name) t.name = `${t.name}２`;
  return {
    seed,
    year,
    rngState: rng.state,
    config,
    userLeague,
    teams: [...teams, user],
    players,
    usedNames: names.toArray(),
    nextPlayerId: Math.max(...players.map((p) => p.id)) + 1,
    userTeamId,
    method: null,
    pool: [],
    picks: [],
    rivals: [],
    rivalOrder: [],
  };
}

function withRng<T>(f: Founding, fn: (rng: Rng, names: NameRegistry) => T): T {
  const rng = new Rng(0);
  rng.state = f.rngState;
  const names = new NameRegistry(f.usedNames);
  const out = fn(rng, names);
  f.rngState = rng.state;
  f.usedNames = names.toArray();
  return out;
}

/** 方式を選び、候補を用意する */
export function chooseMethod(f: Founding, method: MemberMethod): void {
  // 前に選んだ方式の候補を片付ける
  resetMethod(f);
  f.method = method;
  if (method === 'expansion') {
    // 各AI球団は評価の高い28人をプロテクトする（今の力と将来性の高いほう）
    const value = (p: Player) => Math.max(overall(p), potentialOverall(p) - 6);
    for (const t of f.teams.filter((x) => !x.isUser)) {
      const roster = f.players.filter((p) => p.teamId === t.id && p.contract === 'roster').sort((a, b) => value(b) - value(a));
      f.pool.push(...roster.slice(EXPANSION_PROTECT).map((p) => p.id));
    }
  } else if (method === 'tryout') {
    withRng(f, (rng, names) => {
      f.pool.push(...makeFreeAgents(f, rng, names, TRYOUT_POOL, TRYOUT_AGE, TRYOUT_CAP_SHIFT, false));
      f.pool.push(...makeFreeAgents(f, rng, names, ROOKIE_POOL, ROOKIE_AGE, ROOKIE_CAP_SHIFT, true));
    });
  }
}

/** 所属のない選手（自由契約・新人）を作る。ポジションは1球団の人数の比率で選ぶ */
function makeFreeAgents(f: Founding, rng: Rng, names: NameRegistry, count: number, age: [number, number], capShift: number, rookie: boolean): number[] {
  const ids: number[] = [];
  for (let i = 0; i < count; i++) {
    const pick = rng.weighted(ROSTER_TEMPLATE.map((x) => [x, x.count] as const));
    const p = generatePlayer(rng, names, f.nextPlayerId++, { pos: pick.pos, role: pick.role, teamId: null, age: rng.int(age[0], age[1]), capShift });
    if (rookie) {
      // 新人はプロ1年目。経歴は年齢から（高校18歳・大学22歳・社会人それ以外）
      temperRookie(p, rng);
      p.proYears = 0;
      p.career = p.age <= 18 ? 'highSchool' : p.age === 22 ? 'college' : p.age < 22 ? 'highSchool' : 'industrial';
      p.salary = salaryFor(p);
    }
    f.players.push(p);
    ids.push(p.id);
  }
  return ids;
}

/** 方式の選び直し：獲得をすべて取り消し、トライアウトの候補は消す */
function resetMethod(f: Founding): void {
  for (const id of f.picks) {
    const p = f.players.find((x) => x.id === id)!;
    p.teamId = p.draftTeamId; // エクスパンションなら元の球団へ
  }
  if (f.method === 'tryout') {
    const pool = new Set(f.pool);
    f.players = f.players.filter((p) => !pool.has(p.id));
  }
  f.pool = [];
  f.picks = [];
  f.rivals = [];
  f.rivalOrder = [];
  f.method = null;
}

/**
 * 他球団が特別ドラフトの新人を n 人指名する（今の力と将来性を見て、いちばんほしい選手から）。
 * 順番は巡ごとにくじで決め、1球団の上限まで続く。指名した選手を返す
 */
function rivalPicks(f: Founding, n: number): Player[] {
  const out: Player[] = [];
  withRng(f, (rng) => {
    for (let i = 0; i < n; i++) {
      const count = (id: number) => f.rivals.filter((x) => x.teamId === id).length;
      if (!f.rivalOrder.length) f.rivalOrder = rng.shuffle(f.teams.filter((t) => !t.isUser && count(t.id) < ROOKIE_RIVAL_MAX).map((t) => t.id));
      const teamId = f.rivalOrder.shift();
      if (teamId == null) return;
      const best = f.players.filter((p) => p.teamId == null && isRookieCandidate(f, p))
        .map((p) => ({ p, v: overall(p) * 0.4 + potentialOverall(p) * 0.6 + rng.normal(0, ROOKIE_RIVAL_NOISE) })).sort((a, b) => b.v - a.v)[0];
      if (!best) return;
      best.p.teamId = teamId;
      best.p.draftTeamId = teamId;
      f.rivals.push({ teamId, playerId: best.p.id });
      out.push(best.p);
    }
  });
  return out;
}

/** トライアウトの候補の中で、新人（特別ドラフト）かどうか */
export function isRookieCandidate(f: Founding, p: Player): boolean {
  return f.method === 'tryout' && f.pool.includes(p.id) && p.proYears === 0;
}

/** 指名・獲得できるか（できないときは理由） */
export function canPick(f: Founding, id: number): string | null {
  if (!f.pool.includes(id)) return '候補にいない選手です';
  if (f.picks.includes(id)) return 'すでに獲得しています';
  const p = f.players.find((x) => x.id === id)!;
  if (f.method === 'tryout' && p.teamId != null) return '他球団が獲得しました';
  const key = slotKey(p);
  const needs = slotNeeds(ROSTER_TEMPLATE).get(key);
  const sameSlot = f.picks.filter((x) => slotKey(f.players.find((y) => y.id === x)!) === key).length;
  if (needs && sameSlot >= needs.count + SLOT_SLACK) return `このポジションはもう十分です（${needs.count + SLOT_SLACK}人まで）`;
  if (f.method === 'expansion') {
    if (f.picks.length >= INITIAL_MEMBERS) return `指名は${INITIAL_MEMBERS}人までです`;
    const fromTeam = f.picks.filter((x) => f.players.find((y) => y.id === x)!.draftTeamId === p.teamId).length;
    if (fromTeam >= expansionMaxPerTeam(f)) return `1球団から${expansionMaxPerTeam(f)}人までです`;
  }
  if (f.method === 'tryout') {
    const rookies = f.picks.filter((x) => isRookieCandidate(f, f.players.find((y) => y.id === x)!)).length;
    if (isRookieCandidate(f, p) && rookies >= ROOKIE_MAX) return `新人は${ROOKIE_MAX}人までです`;
    if (f.picks.length >= INITIAL_MEMBERS) return `獲得は${INITIAL_MEMBERS}人までです`;
  }
  return null;
}

export function expansionMaxPerTeam(f: Founding): number {
  const ai = f.teams.filter((t) => !t.isUser).length;
  return Math.max(EXPANSION_MAX_PER_TEAM, Math.ceil(INITIAL_MEMBERS / ai) + 1);
}

export function pick(f: Founding, id: number): string | null {
  const why = canPick(f, id);
  if (why) return why;
  const p = f.players.find((x) => x.id === id)!;
  if (f.method === 'expansion') p.draftTeamId = p.teamId; // 元の球団を覚えておく
  p.teamId = f.userTeamId;
  f.picks.push(id);
  // 新人は取り合い：自球団が1人獲るたびに、他球団も指名する
  if (isRookieCandidate(f, p)) rivalPicks(f, ROOKIE_RIVALS_PER_PICK);
  return null;
}

/** 取り消せるか（新人は、他球団の指名が進むので取り消せない） */
export const canUnpick = (f: Founding, id: number) => f.picks.includes(id) && !isRookieCandidate(f, f.players.find((x) => x.id === id)!);

export function unpick(f: Founding, id: number): void {
  const i = f.picks.indexOf(id);
  if (i < 0 || !canUnpick(f, id)) return;
  f.picks.splice(i, 1);
  const p = f.players.find((x) => x.id === id)!;
  p.teamId = f.method === 'expansion' ? p.draftTeamId : null;
}

/** 候補を評価の高い順に、上限まで自動で獲得する */
export function autoPick(f: Founding): void {
  const cands = f.pool
    .map((id) => f.players.find((p) => p.id === id)!)
    .filter((p) => !f.picks.includes(p.id))
    .sort((a, b) => Math.max(overall(b), potentialOverall(b) - 8) - Math.max(overall(a), potentialOverall(a) - 8));
  // まずは基本人数の枠を埋めるように獲り、余った枠で残りを獲る
  const needs = slotNeeds(ROSTER_TEMPLATE);
  const count = (key: string) => f.picks.filter((x) => slotKey(f.players.find((y) => y.id === x)!) === key).length;
  for (const p of cands) if (count(slotKey(p)) < (needs.get(slotKey(p))?.count ?? 0)) pick(f, p.id);
  for (const p of cands) if (!f.picks.includes(p.id)) pick(f, p.id);
}

/** 球団の支配下・育成を基本人数まで埋める（支配下は上限70人を超えない） */
function fillRoster(f: Founding, rng: Rng, names: NameRegistry, teamId: number, capShift: number, withIkusei = true): void {
  for (const [template, contract] of [[ROSTER_TEMPLATE, 'roster'], [IKUSEI_TEMPLATE, 'ikusei']] as const) {
    if (contract === 'ikusei' && !withIkusei) continue;
    const mine = () => f.players.filter((p) => p.teamId === teamId && p.contract === contract && !p.retired);
    for (const [key, t] of slotNeeds(template)) {
      const have = mine().filter((p) => slotKey(p) === key).length;
      for (let i = have; i < t.count; i++) {
        if (contract === 'roster' && mine().length >= ROSTER_LIMIT) break;
        const age = contract === 'ikusei' ? rng.int(18, 23) : rng.int(19, 30);
        f.players.push(generatePlayer(rng, names, f.nextPlayerId++, { pos: t.pos, role: t.role, teamId, contract, age, capShift }));
      }
    }
  }
}

/** ポジションの比率（1球団の基本人数の比率）を保って、評価の高い順に n 人を選ぶ */
function chooseBalanced(players: Player[], n: number): Player[] {
  const needs = [...slotNeeds(ROSTER_TEMPLATE).entries()];
  const total = needs.reduce((s, [, t]) => s + t.count, 0);
  // 比率で割り当て、端数は大きい順に配る
  const quota = new Map(needs.map(([k, t]) => [k, Math.floor((t.count * n) / total)]));
  const rest = n - [...quota.values()].reduce((a, b) => a + b, 0);
  needs
    .map(([k, t]) => [k, (t.count * n) / total - Math.floor((t.count * n) / total)] as const)
    .sort((a, b) => b[1] - a[1])
    .slice(0, rest)
    .forEach(([k]) => quota.set(k, quota.get(k)! + 1));
  const value = (p: Player) => Math.max(overall(p), potentialOverall(p) - 8);
  const out: Player[] = [];
  for (const [k, q] of quota) out.push(...players.filter((p) => slotKey(p) === k).sort((a, b) => value(b) - value(a)).slice(0, q));
  return out;
}

/** 設立を終えて、最初のシーズンを始める */
export function finishFounding(f: Founding): World {
  if (!f.method) throw new Error('初期メンバーの集め方を選んでください');
  if (f.method !== 'omakase' && f.picks.length !== INITIAL_MEMBERS) throw new Error(`初期メンバーはちょうど${INITIAL_MEMBERS}人選んでください（今${f.picks.length}人）`);
  const user = f.teams.find((t) => t.isUser)!;
  if (f.method === 'tryout') {
    // 自球団が新人をあまり獲らなくても、他球団は上限まで指名する
    while (rivalPicks(f, 1).length) { /* 指名が終わるまで */ }
    // 支配下の上限を超えた球団は、評価の低い選手を外す
    const rookies = new Set(f.rivals.map((x) => x.playerId));
    for (const t of f.teams.filter((x) => !x.isUser)) {
      const roster = f.players.filter((p) => p.teamId === t.id && p.contract === 'roster').sort((a, b) => overall(a) - overall(b));
      const need = slotNeeds(ROSTER_TEMPLATE);
      let over = roster.length - ROSTER_LIMIT;
      for (const p of roster) {
        if (over <= 0) break;
        const same = roster.filter((x) => x.teamId === t.id && slotKey(x) === slotKey(p)).length;
        if (rookies.has(p.id) || same <= (need.get(slotKey(p))?.count ?? 0) - 1) continue;
        p.teamId = null;
        over--;
      }
    }
  }
  let jointPool: number[] = [];
  withRng(f, (rng, names) => {
    if (f.method === 'omakase') {
      // 基本人数を作って戦力をリーグ平均より少し下にそろえ、ポジションの比率を保って評価の高い30人だけを残す
      fillRoster(f, rng, names, user.id, 0, false);
      equalizeTeams(f.teams, f.players, 1, user.id, OMAKASE_GAP);
      const keep = new Set(chooseBalanced(f.players.filter((p) => p.teamId === user.id), INITIAL_MEMBERS).map((p) => p.id));
      f.players = f.players.filter((p) => p.teamId !== user.id || keep.has(p.id));
    } else if (f.method === 'expansion') {
      // 指名された球団は、若手で人数を補う（新球団は30人のまま）
      for (const t of f.teams.filter((x) => !x.isUser)) fillRoster(f, rng, names, t.id, FILLER_CAP_SHIFT);
    }
    // 合同トライアウトの候補：トライアウトで獲らなかった自由契約の選手を残し、足りない分を作る
    jointPool = f.method === 'tryout'
      ? f.pool.filter((id) => !f.picks.includes(id) && f.players.find((p) => p.id === id)!.proYears > 0)
      : [];
    if (jointPool.length < JOINT_TRYOUT_POOL) jointPool.push(...makeFreeAgents(f, rng, names, JOINT_TRYOUT_POOL - jointPool.length, TRYOUT_AGE, TRYOUT_CAP_SHIFT, false));
    for (const id of jointPool) blurSalary(rng, f.players.find((p) => p.id === id)!);
    // 獲れなかった候補は、どこにも所属しない（引退扱い）。合同トライアウトの候補は残す
    const joint = new Set(jointPool);
    for (const p of f.players) if (p.teamId == null && !joint.has(p.id)) p.retired = true;
    for (const p of f.players) if (p.teamId === user.id) p.draftTeamId = null; // 生え抜きではない
  });
  const rng = new Rng(0);
  rng.state = f.rngState;
  const season = newSeason(rng, f.teams, f.players, f.config, f.year);
  const w: World = {
    seed: f.seed,
    rngState: rng.state,
    config: f.config,
    teams: f.teams,
    players: f.players,
    usedNames: f.usedNames,
    nextPlayerId: f.nextPlayerId,
    userTeamId: user.id,
    faFrom: f.year + 1,
    season,
    tryout: { pool: jointPool, signed: [] },
  };
  // その年のドラフト候補（シーズン中に視察できる）
  ensureDraftCandidates(w);
  initFans(w, new Rng(f.seed ^ 0x5eed), true);
  w.revenue = { seat: 'mid', club: 'mid', founded: f.year };
  initFinance(w, NEW_CLUB_FUNDS);
  initClub(w);
  initCoaches(w);
  initScouts(w);
  initAiClubs(w);
  initCareer(w);
  initWear(w);
  refreshFame(w);
  // 開幕前に、ドラフト → 戦力の整理 → キャンプを行う
  startFirstYear(w);
  return w;
}
