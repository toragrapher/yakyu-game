// オーナーの目標：開幕のときに決め、年度を締めるときに判定する。他球団にも同じ決め方で目標がある（画面には出さない）
import {
  FAN_GROWTH, GOAL_BONUS, PROFIT_EXTRA, TRUST_CHANGE, TRUST_FACTOR, TRUST_HIGH, TRUST_LOW, TRUST_START, YOUTH_AGE, YOUTH_PLAY, YOUTH_PLUS, YOUTH_RANGE, YOUTH_SHARE,
} from '../config/owner';
import { clubPay } from './clubs';
import { expectedIncome, pay, pendingCosts } from './finance';
import { fansOf } from './gate';
import { predictedRank } from './predict';
import { Rng } from './rng';
import { rankOfTeam } from './season/standings';
import type { OwnerGoal, OwnerState, World } from './season/types';
import { rosterOf } from './transfer';
import type { Player } from './types';
import { moneyLabel } from './money';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const balanceOf = (w: World, id: number) => (id === w.userTeamId ? w.finance?.balance : w.clubs?.[id]?.balance) ?? 0;
const fans = (w: World, id: number) => { const f = fansOf(w, id); return f.core + f.light; };
const ownerOf = (w: World, id: number): OwnerState | undefined => (id === w.userTeamId ? w.owner : w.clubs?.[id]?.owner);

/** 一軍で経験を積んだ若手か */
function grown(w: World, p: Player): boolean {
  const s = w.season.stats.first[p.id];
  if (!s || p.age > YOUTH_AGE || p.foreign) return false;
  return p.pitch ? s.pitch.outs / 3 >= YOUTH_PLAY.ipStarter || s.pitch.g >= YOUTH_PLAY.gamesReliever : s.bat.pa >= YOUTH_PLAY.pa;
}
const youthCount = (w: World, id: number) => rosterOf(w, id).filter((p) => grown(w, p)).length;

/** その球団の、今年の目標を決める */
function makeGoals(w: World, id: number): OwnerGoal[] {
  const rng = new Rng((w.seed ^ Math.imul(id, 7919) ^ Math.imul(w.season.year, 104729) ^ 0x0e4e) >>> 0);
  const league = w.teams.find((t) => t.id === id)!.league;
  const n = w.teams.filter((t) => t.league === league).length;
  const pred = predictedRank(w, id);
  const last = (w.history ?? []).at(-1);
  const lastRank = last && last.year === w.season.year - 1 ? last.standings[league].indexOf(id) + 1 : 0;
  // 予想と前の年の順位の間を目標にする。最下位は目標にしない
  const target = clamp(Math.round(lastRank ? pred * 0.6 + lastRank * 0.4 : pred), 1, Math.max(1, n - 1));
  const goals: OwnerGoal[] = [{ kind: 'rank', target }];
  // 前の年のない最初の年は、2つだけ
  const money: OwnerGoal[] = [];
  const bal = balanceOf(w, id);
  money.push({ kind: 'profit', target: Math.round((bal + expectedIncome(w, id) - pendingCosts(w, id) + PROFIT_EXTRA) / 1000) * 1000, from: bal });
  const now = fans(w, id);
  const g = target <= Math.ceil(n / 3) ? FAN_GROWTH.top : target <= Math.ceil((n * 2) / 3) ? FAN_GROWTH.middle : FAN_GROWTH.bottom;
  money.push({ kind: 'fans', target: Math.round((now * g) / 1000) * 1000, from: now });
  goals.push(money[bal < 0 || rng.chance(0.5) ? 0 : 1]);
  if (lastRank) {
    // 一軍に入れそうな若手の数に合わせる
    const young = rosterOf(w, id).filter((p) => p.age <= YOUTH_AGE && !p.foreign && p.level === 'first').length;
    goals.push({ kind: 'youth', target: clamp(Math.round(young * YOUTH_SHARE) + YOUTH_PLUS, ...YOUTH_RANGE) });
  }
  return goals;
}

/** 開幕のとき：全球団の目標を決める */
export function setOwnerGoals(w: World): void {
  for (const t of w.teams) {
    const st: OwnerState = { year: w.season.year, trust: ownerOf(w, t.id)?.trust ?? TRUST_START, goals: makeGoals(w, t.id), ...(ownerOf(w, t.id)?.last ? { last: ownerOf(w, t.id)!.last } : {}) };
    if (t.id === w.userTeamId) { if (w.finance) w.owner = st; } else if (w.clubs?.[t.id]) w.clubs[t.id].owner = st;
  }
}

/** 目標の、今の値と、達成しているか */
export function goalProgress(w: World, id: number, g: OwnerGoal): { now: number; ok: boolean } {
  if (g.kind === 'rank') {
    const s = w.season.standings.first[id];
    const now = s.w + s.l + s.t ? rankOfTeam(w, 'first', id) : 0;
    return { now, ok: now > 0 && now <= g.target };
  }
  const now = g.kind === 'profit' ? balanceOf(w, id) : g.kind === 'fans' ? fans(w, id) : youthCount(w, id);
  return { now, ok: now >= g.target };
}

export const trustFactor = (trust: number): number => (trust >= TRUST_HIGH ? TRUST_FACTOR.high : trust <= TRUST_LOW ? TRUST_FACTOR.low : TRUST_FACTOR.normal);
/** 目標を1つ達成したときに、予算に足される額（今の信頼で） */
export const goalBonus = (g: OwnerGoal, trust: number): number => Math.round(((g.kind === 'rank' ? GOAL_BONUS.rank : GOAL_BONUS.other) * trustFactor(trust)) / 100) * 100;
export const allBonus = (trust: number): number => Math.round((GOAL_BONUS.all * trustFactor(trust)) / 100) * 100;

/** 年度を締めるとき（決算の後、ファンが入れ替わる前）：目標を判定し、翌年の予算に足す */
export function judgeOwner(w: World): void {
  const date = w.season.postseason?.date ?? '';
  for (const t of w.teams) {
    const st = ownerOf(w, t.id);
    if (!st || st.year !== w.season.year || !st.goals.length) continue;
    const results = st.goals.map((g) => ({ ...g, ...goalProgress(w, t.id, g) }));
    const all = results.every((r) => r.ok);
    const bonus = results.reduce((a, r) => a + (r.ok ? goalBonus(r, st.trust) : 0), 0) + (all ? allBonus(st.trust) : 0);
    const change = results.reduce((a, r) => a + TRUST_CHANGE[r.kind === 'rank' ? 'rank' : 'other'][r.ok ? 0 : 1], 0);
    const from = st.trust;
    st.trust = clamp(st.trust + change, 0, 100);
    st.last = { year: st.year, results, bonus, trust: [from, st.trust] };
    st.goals = [];
    if (t.id !== w.userTeamId) { clubPay(w, t.id, 'sponsor', bonus); continue; }
    if (bonus) pay(w, `オーナーの追加予算（目標 ${results.filter((r) => r.ok).length}/${results.length} 達成）`, bonus);
    w.season.news.unshift({ date, text: `【オーナー】今年の目標は${results.length}つのうち${results.filter((r) => r.ok).length}つ達成${bonus ? `。追加予算 ${moneyLabel(bonus)}を受け取りました` : 'でした'}` });
  }
}

/** 信頼を言葉にする */
export const trustWord = (t: number): string => (t >= 85 ? '絶大' : t >= TRUST_HIGH ? '厚い' : t > TRUST_LOW ? 'ふつう' : t > 15 ? '薄い' : 'ほとんどない');
