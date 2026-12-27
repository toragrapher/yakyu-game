// ファンづくり：イベント試合の年間の予定、広告、地域とのつながり（全球団同じ。他球団の分は画面に出さない）
import { ACADEMY, AD, EVENT_BEST, EVENT_GAMES, EVENT_MANY, EVENT_MONTHS, EVENT_REPEAT, EVENTS, LOCAL, PROMO_MAX, TV, type EventKey } from '../config/revenue';
import { POLICIES } from '../config/aiClub';
import { noteFans } from './fanLog';
import { availableFunds } from './finance';
import { monthOf } from './season/dates';
import type { Promo, World } from './season/types';

export const promoOf = (w: World, teamId = w.userTeamId): Promo | undefined => w.promos?.[teamId];
export const ensurePromo = (w: World, teamId: number): Promo => ((w.promos ??= {})[teamId] ??= { events: {}, ad: 0, local: 0 });

const weekend = (date: string) => [0, 5, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay());
/** その月にイベントを行うホームゲームの日（週末から3試合。足りなければ平日も使う） */
export function eventDates(w: World, teamId: number, month: number): string[] {
  const home = w.season.schedule.days.filter((d) => monthOf(d.date) === month && d.games.some((g) => g.homeId === teamId)).map((d) => d.date);
  return [...home.filter(weekend), ...home.filter((d) => !weekend(d))].slice(0, EVENT_GAMES).sort();
}

/** 予定の中での効き目：合う月は強く、同じ催しの繰り返しと、やりすぎは弱い */
export function eventPower(p: Promo, month: number): number {
  const key = p.events[month];
  if (!key) return 0;
  const before = EVENT_MONTHS.filter((m) => m < month && p.events[m]);
  const same = before.filter((m) => p.events[m] === key).length;
  const many = Math.max(0, before.length + 1 - EVENT_MANY.from);
  return (EVENTS[key].best.includes(month) ? EVENT_BEST : 1) * EVENT_REPEAT ** same * EVENT_MANY.rate ** many;
}

export interface EventGame { key: EventKey; crowd: number; goods: number; light: number; core: number; cost: number; }
/** その日のホームゲームがイベント試合なら、その効果 */
export function eventOn(w: World, homeId: number, date: string): EventGame | null {
  const p = promoOf(w, homeId);
  const month = monthOf(date);
  const key = p?.events[month];
  if (!p || !key || w.season.finished || !eventDates(w, homeId, month).includes(date)) return null;
  const e = EVENTS[key];
  const k = eventPower(p, month);
  return { key, crowd: 1 + e.crowd * k, goods: 1 + e.goods * k, light: Math.round(e.light * k), core: Math.round(e.core * k), cost: Math.round(e.cost / EVENT_GAMES) };
}

/** 月が替わったとき：広告・地域活動・地元の局で、ファンが少しずつ増える */
export function monthlyPromo(w: World): void {
  for (const t of w.teams) {
    const f = w.fans?.[t.id];
    if (!f) continue;
    const p = promoOf(w, t.id);
    const ad = AD.light[p?.ad ?? 0];
    const tv = t.id === w.userTeamId && w.revenue?.tv && w.revenue.tv.until >= w.season.year ? TV[w.revenue.tv.kind].light : 0;
    const local = LOCAL.core[p?.local ?? 0];
    const academy = ACADEMY.core[p?.academy ?? 0];
    f.light += ad + tv;
    f.core += local + academy;
    noteFans(w, t.id, 'ad', 0, ad);
    noteFans(w, t.id, 'tv', 0, tv);
    noteFans(w, t.id, 'local', local, 0);
    noteFans(w, t.id, 'academy', academy, 0);
  }
}
export const promoCost = (w: World, teamId: number) => ({ ad: AD.cost[promoOf(w, teamId)?.ad ?? 0], local: LOCAL.cost[promoOf(w, teamId)?.local ?? 0], academy: ACADEMY.cost[promoOf(w, teamId)?.academy ?? 0] });
export const eventCost = (p: Promo | undefined) => EVENT_MONTHS.reduce((a, m) => a + (p?.events[m] ? EVENTS[p.events[m]!].cost : 0), 0);

/** 予定を変えられる月か（まだ始まっていない月だけ） */
export function canPlanMonth(w: World, month: number): boolean {
  if (w.offseason || w.season.dayIndex === 0) return true;
  if (w.season.finished) return false;
  return month > monthOf(w.season.schedule.days[w.season.dayIndex].date);
}
export function setEvent(w: World, month: number, key: EventKey | null): string | null {
  if (!canPlanMonth(w, month)) return 'もう始まっている月の予定は変えられません';
  const p = ensurePromo(w, w.userTeamId);
  if (key) p.events[month] = key; else delete p.events[month];
  return null;
}
/** 広告・地域活動の段階を変えられるのは、シーズンが始まる前だけ */
export const canSetLevel = (w: World) => !!w.offseason || w.season.dayIndex === 0;
export function setLevel(w: World, kind: 'ad' | 'local' | 'academy', level: number): string | null {
  if (!canSetLevel(w)) return '変えられるのは、シーズンが始まる前だけです';
  const p = ensurePromo(w, w.userTeamId);
  const lv = Math.max(0, Math.min(kind === 'academy' ? ACADEMY.max : PROMO_MAX, level));
  const cost: readonly number[] = { ad: AD, local: LOCAL, academy: ACADEMY }[kind].cost;
  if (cost[lv] - cost[p[kind] ?? 0] > Math.max(0, availableFunds(w))) return '使える資金が足りません';
  p[kind] = lv;
  return null;
}

/** 無理のない年間の予定：資金に余裕があれば、合う月に違う催しを4回と、広告・地域活動を1段ずつ */
export function planFor(funds: number): Promo {
  if (funds < 20000) return { events: { 5: 'family', 9: 'local' }, ad: 0, local: 0 };
  return { events: { 5: 'family', 6: 'uniform', 7: 'fireworks', 9: 'local' }, ad: funds >= 60000 ? 1 : 0, local: 1 };
}
/** 「おまかせで組む」：これからの月だけ入れ替える */
export function autoPromo(w: World): void {
  const plan = planFor(availableFunds(w));
  const p = ensurePromo(w, w.userTeamId);
  for (const m of EVENT_MONTHS) if (canPlanMonth(w, m)) { if (plan.events[m]) p.events[m] = plan.events[m]; else delete p.events[m]; }
  if (canSetLevel(w)) { p.ad = plan.ad; p.local = plan.local; }
}
/** 他球団の予定（開幕のとき） */
export function aiPromo(w: World): void {
  for (const t of w.teams) if (t.id !== w.userTeamId && w.clubs?.[t.id]) {
    const old = promoOf(w, t.id);
    const funds = availableFunds(w, t.id);
    (w.promos ??= {})[t.id] = { ...planFor(funds), academy: aiAcademy(w, t.id, old?.academy ?? 0, funds), ...(old?.academyLog ? { academyLog: old.academyLog } : {}) };
  }
}

// ---------- 少年野球アカデミー ----------

/** 他球団の段階：方針ごとの目標へ、余裕があれば1段ずつ上げ、苦しければ1段ずつ下げる */
function aiAcademy(w: World, teamId: number, now: number, funds: number): number {
  const goal = POLICIES[w.clubs![teamId].policy].academy;
  if (funds < 0) return Math.max(0, now - 1);
  return now < goal && funds > POLICIES[w.clubs![teamId].policy].reserve ? now + 1 : now;
}

/** 開幕のとき：その年の段階を記録する（ドラフトに効くのは何年か後） */
export function logAcademy(w: World): void {
  const year = w.season.year;
  for (const t of w.teams) {
    const p = promoOf(w, t.id);
    if (!p || (!p.academy && !p.academyLog)) continue;
    const log = (p.academyLog ??= {});
    log[year] = p.academy ?? 0;
    for (const y of Object.keys(log).map(Number)) if (y < year - ACADEMY.delay - 1) delete log[y];
  }
}
/** その年のドラフトに効く段階（delay 年前の段階） */
export const academyPower = (w: World, teamId: number, year: number): number => promoOf(w, teamId)?.academyLog?.[year - ACADEMY.delay] ?? 0;
/** 最初の卒業生がドラフト候補に出る年（まだ何も続けていなければ null） */
export function academyFrom(w: World): number | null {
  const log = promoOf(w)?.academyLog ?? {};
  const years = Object.keys(log).map(Number).filter((y) => log[y] > 0);
  return years.length ? Math.min(...years) + ACADEMY.delay : null;
}
