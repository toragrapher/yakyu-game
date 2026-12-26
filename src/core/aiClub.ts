// 他球団の経営：資金・施設・コーチ・年俸のやりくり。自球団と同じ収入と費用で、裏で動く（画面にもお知らせにも出さない）
import {
  AI_BUILD_UNTIL, AI_BUILD_YEARLY, AI_COACH_EXTRA, AI_COACH_GAIN, AI_COACH_SHARE, AI_CUT_FLOOR, AI_CUT_MAX, AI_CUT_STEPS, AI_KEEP_AGE, AI_KEEP_ALWAYS, AI_KEEP_OVERALL, AI_DOWNGRADE_AT, AI_FOCUS_AGE, AI_PICKUP_GAIN, AI_PICKUP_MAX, AI_SPEND_DOWN, POLICIES, type PolicyKey,
} from '../config/aiClub';
import { INITIAL_FUNDS } from '../config/budget';
import { COACH_DEFS, COACH_FIRST_SKILL, COACH_SKILL_MEAN, COACH_SKILL_SD, FOCUS_PLAYERS } from '../config/coach';
import { FACILITIES, FACILITY_MAX, RUNNING_COST, UPGRADE_COST } from '../config/facilities';
import { ROSTER_LIMIT } from '../config/league';
import { clubPay } from './clubs';
import { filled } from './facilities';
import { availableFunds, expectedIncome, pendingCosts } from './finance';
import { fullName } from './labels';
import { minOffer } from './offseason/contract';
import { overall, potentialOverall } from './ratings';
import { Rng } from './rng';
import { salaryFor } from './salary';
import { startPlan } from './scouts';
import type { AiClub, World } from './season/types';
import { TOP, tradeGroup } from './trade';
import { makeCoach } from './training';
import { rosterOf, transferPlayers } from './transfer';
import type { Player } from './types';

const emptyFlow = (): AiClub['flow'] => ({ game: 0, sponsor: 0, salary: 0, costs: 0, draft: 0, market: 0, facility: 0, camp: 0 });

/** 他球団の経営を始める（古いセーブにも足す。試合の乱数には影響しない）。資金も施設もコーチも、自球団の始まりと同じ */
export function initAiClubs(w: World): void {
  if (w.clubs) return;
  w.clubs = {};
  const rng = new Rng((w.seed ^ 0xa1c1b) >>> 0);
  const keys = Object.keys(POLICIES) as PolicyKey[];
  const order = rng.shuffle(w.teams.filter((t) => t.id !== w.userTeamId).map((t) => t.id));
  order.forEach((id, i) => {
    w.clubs![id] = {
      policy: keys[i % keys.length], balance: INITIAL_FUNDS, flow: emptyFlow(),
      facilities: filled(1), facilityAcc: { days: 0, sum: filled(0) }, scouts: startPlan(),
      coaches: Object.fromEntries(COACH_DEFS.map((d) => [d.kind, makeCoach(rng, null, 0, d.kind, rng.int(COACH_FIRST_SKILL[0], COACH_FIRST_SKILL[1]))])),
    };
  });
  setFocus(w);
}

const entries = (w: World) => Object.entries(w.clubs ?? {}).map(([id, c]) => [Number(id), c] as const);

/** 強化指定：若くて、伸びしろの大きい選手から3人 */
function setFocus(w: World): void {
  for (const [id, c] of entries(w)) {
    c.focusMonths = {};
    c.focus = rosterOf(w, id).filter((p) => !p.foreign && p.age <= AI_FOCUS_AGE)
      .sort((a, b) => potentialOverall(b) * 2 - overall(b) - (potentialOverall(a) * 2 - overall(a))).slice(0, FOCUS_PLAYERS).map((p) => p.id);
  }
}

/** 新しい年の始まり：お金の出入りの記録を空にし、強化指定を選び直す */
export function startAiYear(w: World): void {
  for (const [, c] of entries(w)) c.flow = emptyFlow();
  setFocus(w);
}

/** 来年の年俸をあといくら増やせるか（マイナスなら減らす必要がある）。手元の余分は、何年かに分けて使う */
function payrollRoom(w: World, id: number, c: AiClub): number {
  const spare = c.balance - POLICIES[c.policy].reserve;
  const level = Object.values(c.facilities).reduce((a, b) => a + b, 0) / FACILITIES.length;
  const build = level < AI_BUILD_UNTIL ? AI_BUILD_YEARLY : 0;
  return expectedIncome(w, id) - pendingCosts(w, id) - build + (spare > 0 ? spare * AI_SPEND_DOWN : spare / 2);
}

/** 年俸が重くても自由契約にしない、まだ力のある選手か */
export const worthKeeping = (p: Player): boolean => overall(p) >= AI_KEEP_ALWAYS || (overall(p) >= AI_KEEP_OVERALL && p.age < AI_KEEP_AGE);

/** 年俸を引き受けられて、その選手が主力になれる球団（いちばん助かる球団。自球団は含めない） */
function buyerFor(w: World, p: Player): number | null {
  const g = tradeGroup(p);
  return entries(w).filter(([id, c]) => id !== p.teamId && rosterOf(w, id).length < ROSTER_LIMIT && p.salary <= Math.min(availableFunds(w, id), payrollRoom(w, id, c)))
    .map(([id]) => ({ id, gain: overall(p) - (rosterOf(w, id).filter((x) => tradeGroup(x) === g).map(overall).sort((a, b) => b - a)[TOP[g] - 1] ?? 0) }))
    .filter((x) => x.gain >= AI_PICKUP_GAIN).sort((a, b) => b.gain - a.gain)[0]?.id ?? null;
}

/**
 * 年俸のやりくり：来年の収入に合わなければ、力や出番に対して年俸の高い選手から見直す。
 * まだ力のある選手は、ほかの球団に譲るか、減俸で残す。力の落ちた選手だけを自由契約にする
 */
export function aiCutPayroll(w: World, teamId: number): void {
  const c = w.clubs?.[teamId];
  if (!c) return;
  const rookies = new Set((w.draft?.picks ?? []).map((x) => x.playerId));
  const settled = new Set<number>();
  let released = 0;
  for (let i = 0; i < AI_CUT_STEPS; i++) {
    const need = -payrollRoom(w, teamId, c);
    const roster = rosterOf(w, teamId);
    if (need <= 0) return;
    const rank = new Map<number, number>();
    for (const g of ['SP', 'RP', 'C', 'IF', 'OF'] as const) roster.filter((p) => tradeGroup(p) === g).sort((a, b) => overall(b) - overall(a)).forEach((p, k) => rank.set(p.id, k));
    const canRelease = released < AI_CUT_MAX && roster.length > AI_CUT_FLOOR;
    const worst = roster.filter((p) => !settled.has(p.id) && !rookies.has(p.id) && !p.deal && !(p.mainPos === 'C' && rank.get(p.id)! < 3) && (canRelease || worthKeeping(p))).map((p) => {
      const main = rank.get(p.id)! < TOP[tradeGroup(p)];
      // 主力は相場より高い分だけ、控えは年俸の全部を無駄と見る
      return { p, waste: main ? p.salary - salaryFor(p) : p.salary - 1500 };
    }).filter((x) => x.waste > 1000).sort((a, b) => b.waste - a.waste)[0];
    if (!worst) return;
    const p = worst.p;
    settled.add(p.id);
    if (worthKeeping(p)) {
      const to = p.foreign || roster.length <= AI_CUT_FLOOR ? null : buyerFor(w, p);
      if (to != null) {
        const short = (id: number) => w.teams.find((t) => t.id === id)!.shortName;
        const date = w.offseason?.date ?? `${w.season.year}-12-01`;
        transferPlayers(w, [{ player: p, to }], date, '金銭トレード');
        w.season.news.unshift({ date, text: `【トレード】${short(teamId)}の${fullName(p)}が、金銭トレードで${short(to)}へ移りました` });
      } else {
        p.salary = Math.min(p.salary, Math.max(salaryFor(p), minOffer(p.salary)));
        if (w.offseason && !p.foreign) (w.offseason.forSale ??= []).push(p.id);
      }
      continue;
    }
    released++;
    p.teamId = null;
    p.retired = true;
    const off = w.offseason;
    if (off && !p.foreign) (off.cutIds ??= []).push(p.id);
  }
}

/** 合同トライアウトの候補を、必要な球団が獲る（残った選手から、自球団が選ぶ） */
export function aiPickup(w: World, rng: Rng): void {
  const t = w.tryout;
  if (!w.clubs || !t) return;
  const signed: Record<number, number> = {};
  const pool = t.pool.map((id) => w.players.find((p) => p.id === id)).filter((p): p is Player => !!p && p.teamId == null && !p.injury).sort((a, b) => overall(b) - overall(a));
  for (const p of pool) {
    const g = tradeGroup(p);
    const price = salaryFor(p);
    const wants = entries(w).filter(([id, c]) => (signed[id] ?? 0) < AI_PICKUP_MAX && price <= Math.min(availableFunds(w, id), payrollRoom(w, id, c)) && rosterOf(w, id).length < ROSTER_LIMIT)
      .map(([id]) => {
        const last = rosterOf(w, id).filter((x) => tradeGroup(x) === g).map(overall).sort((a, b) => b - a)[TOP[g] - 1] ?? 0;
        return { id, gain: overall(p) - last + rng.normal(0, 1) };
      }).filter((x) => x.gain >= AI_PICKUP_GAIN).sort((a, b) => b.gain - a.gain)[0];
    if (!wants) continue;
    p.teamId = wants.id;
    p.retired = false;
    p.contract = 'roster';
    p.level = 'farm';
    p.salary = price;
    signed[wants.id] = (signed[wants.id] ?? 0) + 1;
    t.pool = t.pool.filter((x) => x !== p.id);
  }
}

/** キャンプの前：コーチを替え、施設を上げる（苦しければ下げる） */
export function aiInvest(w: World, rng: Rng): void {
  if (!w.clubs) return;
  // コーチ：自球団が選ばなかった候補と、追加の候補から、力のある順に選ぶ
  const pool = [...(w.club?.coachPool ?? []), ...COACH_DEFS.flatMap((d) => Array.from({ length: AI_COACH_EXTRA }, () => makeCoach(rng, null, -1, d.kind, rng.normal(COACH_SKILL_MEAN, COACH_SKILL_SD))))];
  for (const [id, c] of rng.shuffle(entries(w))) {
    for (const { kind } of rng.shuffle([...COACH_DEFS])) {
      const now = c.coaches?.[kind];
      const limit = Math.max(0, availableFunds(w, id)) * AI_COACH_SHARE;
      const next = pool.filter((x) => x.kind === kind && x.skill >= (now?.skill ?? 0) + AI_COACH_GAIN && x.salary - (now?.salary ?? 0) <= limit).sort((a, b) => b.skill - a.skill)[0];
      if (!next) continue;
      (c.coaches ??= {})[kind] = next;
      pool.splice(pool.indexOf(next), 1);
    }
    const like = POLICIES[c.policy];
    for (let i = 0; i < 40; i++) {
      const key = FACILITIES.map((f) => f.key).filter((k) => c.facilities[k] < FACILITY_MAX).sort((a, b) => c.facilities[a] - (like.facility[a] ?? 0) - (c.facilities[b] - (like.facility[b] ?? 0)))[0];
      if (!key) break;
      const lv = c.facilities[key];
      if (availableFunds(w, id) - like.reserve < UPGRADE_COST[lv - 1] + RUNNING_COST[lv] - RUNNING_COST[lv - 1]) break;
      clubPay(w, id, 'facility', -UPGRADE_COST[lv - 1]);
      c.facilities[key] = lv + 1;
    }
    for (let i = 0; i < 4 && availableFunds(w, id) < AI_DOWNGRADE_AT; i++) {
      const key = FACILITIES.map((f) => f.key).filter((k) => c.facilities[k] > 1).sort((a, b) => c.facilities[b] - (like.facility[b] ?? 0) - (c.facilities[a] - (like.facility[a] ?? 0)))[0];
      if (!key) break;
      c.facilities[key]--;
    }
  }
}
