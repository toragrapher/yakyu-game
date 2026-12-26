// 現役ドラフト：各球団が2人以上を出し、必ず1人を獲って、1人は出る
import { ACTIVE_AUTO_AGE, ACTIVE_LIST_MAX, ACTIVE_LIST_MIN, ACTIVE_MAX_SALARY, ACTIVE_MIN_YEARS } from '../config/activeDraft';
import { todayOf } from './draft';
import { hasFaRight } from './fa';
import { fullName } from './labels';
import type { Rng } from './rng';
import { overall } from './ratings';
import { standingsTable, winPct } from './season/standings';
import type { ActiveDraftState, World } from './season/types';
import { teamNeed, tradeGroup, tradeState, tradeValue } from './trade';
import { rosterOf, transferPlayers } from './transfer';
import type { Player } from './types';

/** 対象にできる選手（助っ人・高年俸・新人・FA権を持つ選手・この冬に移籍した選手は対象外） */
export function activeCandidates(w: World, teamId: number): Player[] {
  const rookies = new Set((w.draft?.picks ?? []).map((x) => x.playerId));
  const moved = new Set(w.trade?.moved ?? []);
  const base = rosterOf(w, teamId).filter((p) => !p.foreign && !p.deal && !rookies.has(p.id) && !moved.has(p.id));
  const ok = base.filter((p) => p.salary < ACTIVE_MAX_SALARY && p.proYears >= ACTIVE_MIN_YEARS && !hasFaRight(p));
  // 対象が足りない球団は、年俸の安い順に条件をゆるめる
  if (ok.length >= ACTIVE_LIST_MIN) return ok;
  return [...ok, ...base.filter((p) => !ok.includes(p)).sort((a, b) => a.salary - b.salary)].slice(0, ACTIVE_LIST_MIN);
}

/** 自動で出す選手：二軍にいる若手・中堅のうち、真ん中くらいの評価の選手（力はあるが出番が少ない） */
export function autoList(w: World, teamId: number): number[] {
  const all = activeCandidates(w, teamId);
  const mid = all.filter((p) => p.level !== 'first' && p.age >= ACTIVE_AUTO_AGE[0] && p.age <= ACTIVE_AUTO_AGE[1]);
  const pool = (mid.length >= ACTIVE_LIST_MIN ? mid : all).sort((a, b) => tradeValue(a) - tradeValue(b));
  const from = Math.max(0, Math.floor((pool.length - ACTIVE_LIST_MIN) / 2));
  return pool.slice(from, from + ACTIVE_LIST_MIN).map((p) => p.id);
}

export function openActiveDraft(w: World): void {
  const lists: Record<number, number[]> = {};
  for (const t of w.teams) {
    const ids = autoList(w, t.id);
    lists[t.id] = ids.length >= ACTIVE_LIST_MIN ? ids : activeCandidates(w, t.id).slice(0, ACTIVE_LIST_MIN).map((p) => p.id);
  }
  w.offseason!.active = { phase: 'list', lists, votes: {}, picks: [], turn: null };
}

const pById = (w: World, id: number) => w.players.find((p) => p.id === id)!;

/** 自球団が出す選手を切り替える */
export function toggleActiveList(w: World, id: number): string | null {
  const a = w.offseason!.active!;
  const mine = a.lists[w.userTeamId];
  if (a.phase !== 'list') return 'もう変えられません';
  if (mine.includes(id)) mine.splice(mine.indexOf(id), 1);
  else if (mine.length >= ACTIVE_LIST_MAX) return `出せるのは${ACTIVE_LIST_MAX}人までです`;
  else if (!activeCandidates(w, w.userTeamId).some((p) => p.id === id)) return '対象にできない選手です';
  else mine.push(id);
  return null;
}

export function submitActiveList(w: World): string | null {
  const a = w.offseason!.active!;
  if (a.lists[w.userTeamId].length < ACTIVE_LIST_MIN) return `${ACTIVE_LIST_MIN}人以上を選んでください`;
  a.phase = 'vote';
  return null;
}

const wantValue = (w: World, teamId: number, p: Player) => (tradeValue(p) + overall(p) * 0.3) * teamNeed(w, teamId, tradeGroup(p));
const others = (a: ActiveDraftState, teamId: number) => Object.entries(a.lists).filter(([t]) => Number(t) !== teamId).flatMap(([, ids]) => ids);

/** 欲しい選手に投票する（自球団は userVote）。票を多く集めた球団から指名する */
export function voteActive(w: World, rng: Rng, userVote: number | null): string | null {
  const a = w.offseason!.active!;
  for (const t of w.teams) {
    if (t.id === w.userTeamId) {
      if (userVote == null || !others(a, t.id).includes(userVote)) return '欲しい選手を1人選んでください';
      a.votes[t.id] = userVote;
    } else a.votes[t.id] = others(a, t.id).map((id) => ({ id, v: wantValue(w, t.id, pById(w, id)) * (0.85 + rng.next() * 0.3) })).sort((x, y) => y.v - x.v)[0].id;
  }
  a.phase = 'pick';
  a.turn = nextByVotes(w, a);
  return null;
}

/** その球団が集めた票の数 */
export const votesFor = (a: ActiveDraftState, teamId: number) => Object.values(a.votes).filter((id) => a.lists[teamId].includes(id)).length;

/** まだ指名していない球団のうち、票の多い球団（同じなら勝率の低い球団） */
function nextByVotes(w: World, a: ActiveDraftState): number | null {
  const picked = new Set(a.picks.map((x) => x.teamId));
  const pct = new Map([0, 1].flatMap((lg) => standingsTable(w, 'first', lg as 0 | 1)).map((r) => [r.teamId, winPct(r)]));
  const rest = w.teams.map((t) => t.id).filter((id) => !picked.has(id));
  return rest.sort((x, y) => votesFor(a, y) - votesFor(a, x) || (pct.get(x) ?? 0) - (pct.get(y) ?? 0))[0] ?? null;
}

/** 今の番の球団が指名できる選手（1球団から出るのは1人。最後の球団が自分の選手しか残らない形は避ける） */
export function activeChoices(w: World): Player[] {
  const a = w.offseason!.active!;
  if (a.turn == null) return [];
  const taken = new Set(a.picks.map((x) => x.from));
  const pickers = w.teams.map((t) => t.id).filter((id) => id !== a.turn && !a.picks.some((x) => x.teamId === id));
  const open = w.teams.map((t) => t.id).filter((id) => !taken.has(id));
  return open
    .filter((from) => from !== a.turn && !(pickers.length === 1 && open.filter((x) => x !== from)[0] === pickers[0]))
    .flatMap((from) => a.lists[from].map((id) => pById(w, id)));
}

function doPick(w: World, playerId: number): void {
  const a = w.offseason!.active!;
  const from = Number(Object.entries(a.lists).find(([, ids]) => ids.includes(playerId))![0]);
  a.picks.push({ teamId: a.turn!, playerId, from });
  // 次は選手を取られた球団。もう指名していれば、残りで票の多い球団
  a.turn = a.picks.some((x) => x.teamId === from) ? nextByVotes(w, a) : from;
  if (a.turn != null) return;
  a.phase = 'done';
  const date = todayOf(w);
  transferPlayers(w, a.picks.map((x) => ({ player: pById(w, x.playerId), to: x.teamId })), date, '現役ドラフト');
  tradeState(w).moved.push(...a.picks.map((x) => x.playerId));
  const got = a.picks.find((x) => x.teamId === w.userTeamId);
  const lost = a.picks.find((x) => x.from === w.userTeamId);
  if (got && lost) w.season.news.unshift({ date, text: `【現役ドラフト】${fullName(pById(w, got.playerId))}を獲得し、${fullName(pById(w, lost.playerId))}が移籍しました` });
}

/** 自球団の番まで（または最後まで）AI球団の指名を進める */
export function advanceActive(w: World): void {
  const a = w.offseason!.active!;
  while (a.phase === 'pick' && a.turn !== w.userTeamId) {
    const turn = a.turn!;
    doPick(w, activeChoices(w).sort((x, y) => wantValue(w, turn, y) - wantValue(w, turn, x))[0].id);
  }
}

export function pickActive(w: World, playerId: number): string | null {
  const a = w.offseason!.active!;
  if (a.phase !== 'pick' || a.turn !== w.userTeamId) return '自球団の番ではありません';
  if (!activeChoices(w).some((p) => p.id === playerId)) return 'この選手は指名できません（1球団から出るのは1人です）';
  doPick(w, playerId);
  advanceActive(w);
  return null;
}
