// 球場：座席の数、改修の工事、新球場の建設、球場ごとの特色と本塁打の出やすさ
import {
  AI_PARK_PAYBACK, DISTANCE, FENCE_HEIGHT, FRESH_WORK, GOURMET, NEW_PARK, ROOF, SCALES, SEAT_WORK, SHAPE_COST, SITES, TERRACE_NEAR, VISION, WIND_WORDS,
  type ScaleKey, type SiteKey,
} from '../config/ballpark';
import { WEATHER } from '../config/balance';
import { STADIUM_COST } from '../config/budget';
import { SEATS, type SeatDef, type SeatKey } from '../config/gate';
import { PREFECTURES } from '../config/prefectures';
import { clubPay } from './clubs';
import { nextYear } from './deal';
import { fanScale } from './revenue';
import { availableFunds, pay } from './finance';
import type { ParkState, ParkWork, World } from './season/types';
import { parkEffect } from './sim/game';
import type { Stadium, Team } from './types';

export const parkOf = (w: World, teamId = w.userTeamId): ParkState | undefined => w.parks?.[teamId];
const ensure = (w: World, teamId: number): ParkState => ((w.parks ??= {})[teamId] ??= { seats: {}, vision: 0, works: [] });

/** その球団の球場の席（増設と、新球場の規模を入れた数） */
export function seatsOf(w: World, teamId: number): SeatDef[] {
  const p = parkOf(w, teamId);
  return SEATS.map((s) => ({ ...s, capacity: Math.round((s.capacity * (p?.scale ?? 1)) / 100) * 100 + (p?.seats[s.key] ?? 0) * SEAT_WORK[s.key].add }));
}
export const totalSeats = (w: World, teamId = w.userTeamId) => seatsOf(w, teamId).reduce((a, s) => a + s.capacity, 0);

/** ライト層の来場の倍率（ビジョン・場所・新しさ） */
export function parkLight(w: World, teamId: number): number {
  const p = parkOf(w, teamId);
  if (!p) return 1;
  const age = p.opened == null ? 99 : nextYear(w) - p.opened;
  return 1 + p.vision * VISION.light + (p.light ?? 0) + (NEW_PARK.fresh[age] ?? 0) + (p.freshYear === nextYear(w) ? FRESH_WORK : 0);
}
export const parkGoods = (w: World, teamId: number) => (parkOf(w, teamId)?.opened != null ? NEW_PARK.goods : 1);

/** 球場にかかる1年の費用の、増える分・減る分 */
export function parkUpkeep(w: World, teamId: number): number {
  const p = parkOf(w, teamId);
  if (!p) return 0;
  return (Object.keys(p.seats) as SeatKey[]).reduce((a, k) => a + (p.seats[k] ?? 0) * SEAT_WORK[k].upkeep, 0) + p.vision * VISION.upkeep + (p.roofUpkeep ?? 0);
}
export const ownRent = (scale: number) => Math.round((STADIUM_COST - NEW_PARK.rent) * scale);
/** 球場運営費（借りている球場は、ファンが平均的な球団より少ない分だけ安い。自前の新球場なら、使用料の分だけ安く、席の数に比例して高い） */
export function stadiumRent(w: World, teamId: number): number {
  const p = parkOf(w, teamId);
  return p?.opened == null ? Math.round((STADIUM_COST * Math.min(1, fanScale(w, teamId))) / 100) * 100 : ownRent(p.scale ?? 1);
}

// ---------- 改修 ----------

export type WorkKey = ParkWork['key'];
export interface WorkOption {
  key: WorkKey;
  /** 座席なら席種、フェンスなら高さ */
  to?: string;
  name: string;
  note: string;
  cost: number;
  upkeep: number;
  /** 使えるようになる年 */
  done: number;
  /** 頼めない理由 */
  why?: string;
}
const FENCE_NAME = { low: '低く', normal: '標準の高さに', high: '高く' } as const;
export const canBuild = (w: World) => !!w.offseason;

/** 頼める工事の一覧 */
export function workOptions(w: World): WorkOption[] {
  const t = w.teams.find((x) => x.id === w.userTeamId);
  if (!t) return [];
  const p = parkOf(w);
  const st = t.stadium;
  // シーズン中に見たときは、次のオフに頼むものとして年を出す
  const soon = w.offseason ? nextYear(w) : w.season.year + 1;
  const works = p?.works ?? [];
  const busy = (key: WorkKey, to?: string) => (works.some((x) => x.key === key && (key !== 'seat' || x.to === to)) ? '工事中です' : undefined);
  const out: WorkOption[] = SEATS.map((s) => {
    const d = SEAT_WORK[s.key];
    return { key: 'seat', to: s.key, name: `${s.name}を${d.add.toLocaleString()}席増やす`, note: '売り切れる試合が多いほど、収入が増える', cost: d.cost, upkeep: d.upkeep, done: soon + 1, why: busy('seat', s.key) ?? ((p?.seats[s.key] ?? 0) >= d.max ? 'これ以上は増やせません' : undefined) };
  });
  out.push({ key: 'vision', name: p?.vision ? '大型ビジョンをさらに大きくする' : '大型ビジョンを付ける', note: `ライト層の来場 +${Math.round(VISION.light * 100)}%`, cost: VISION.cost, upkeep: VISION.upkeep, done: soon, why: busy('vision') ?? ((p?.vision ?? 0) >= VISION.max ? 'もう最大です' : undefined) });
  out.push(st.terrace
    ? { key: 'terrace', name: 'ホームランテラスを外す', note: '本塁打が減る', cost: SHAPE_COST.terraceOff, upkeep: 0, done: soon, why: busy('terrace') }
    : { key: 'terrace', name: 'ホームランテラスを付ける', note: '本塁打が増える（相手も同じ）', cost: SHAPE_COST.terrace, upkeep: 0, done: soon, why: busy('terrace') });
  for (const f of ['low', 'normal', 'high'] as const) if (f !== st.fence) out.push({ key: 'fence', to: f, name: `フェンスを${FENCE_NAME[f]}する`, note: f === 'low' ? '本塁打が出やすい' : f === 'high' ? '本塁打が減り、二塁打が増える' : '打者と投手に公平', cost: SHAPE_COST.fence, upkeep: 0, done: soon, why: busy('fence') });
  out.push(st.turf === 'natural'
    ? { key: 'turf', name: '人工芝にする', note: '安打が少し増え、故障も少し増える', cost: SHAPE_COST.artificial, upkeep: 0, done: soon, why: busy('turf') }
    : { key: 'turf', name: '天然芝にする', note: '安打が少し減り、故障も少し減る', cost: SHAPE_COST.natural, upkeep: 0, done: soon, why: busy('turf') });
  if (!st.dome) out.push({ key: 'roof', name: '屋根を付ける（ドームにする）', note: '風と気温の影響がなくなる。収入は、できた年の話題の分だけ増える', cost: ROOF.cost, upkeep: ROOF.upkeep, done: soon + 1, why: busy('roof') });
  // 新球場ができる年より後に使う大きな工事は、無駄になるので頼めない
  if (p?.build) for (const x of out) if (!x.why && x.done + 1 >= p.build.open) x.why = 'まもなく新球場に移ります';
  return out;
}

/** 工事を頼む。できないときは理由 */
export function orderWork(w: World, key: WorkKey, to?: string): string | null {
  if (!canBuild(w)) return '工事を頼めるのは、シーズンが終わってから開幕までの間だけです';
  const o = workOptions(w).find((x) => x.key === key && x.to === to);
  if (!o) return 'その工事はできません';
  if (o.why) return o.why;
  if (availableFunds(w) < o.cost + o.upkeep) return '使える資金が足りません（工事費と、1年分の維持費が必要です）';
  ensure(w, w.userTeamId).works.push({ key, ...(to ? { to } : {}), name: o.name, done: o.done });
  pay(w, `球場の工事（${o.name}）`, -o.cost);
  return null;
}

function finish(t: Team, p: ParkState, x: ParkWork, year: number): void {
  const st = t.stadium;
  if (x.key === 'seat') p.seats[x.to as SeatKey] = (p.seats[x.to as SeatKey] ?? 0) + 1;
  else if (x.key === 'vision') p.vision++;
  else if (x.key === 'terrace') st.terrace = !st.terrace;
  else if (x.key === 'fence') st.fence = x.to as Stadium['fence'];
  else if (x.key === 'turf') st.turf = st.turf === 'natural' ? 'artificial' : 'natural';
  else { st.dome = true; st.seaside = false; p.roofUpkeep = (p.roofUpkeep ?? 0) + ROOF.upkeep; }
  if (x.key === 'seat' || x.key === 'roof') p.freshYear = year;
}

// ---------- 新球場 ----------

export interface ParkPlan {
  name: string;
  site: SiteKey;
  scale: ScaleKey;
  size: Stadium['size'];
  fence: Stadium['fence'];
  turf: Stadium['turf'];
  terrace: boolean;
  dome: boolean;
}
/** 費用の内訳：総額・頭金・分割の1年分 */
export function planCost(x: Pick<ParkPlan, 'site' | 'scale' | 'dome' | 'terrace'>): { total: number; down: number; yearly: number } {
  const total = SITES.find((s) => s.key === x.site)!.cost + SCALES.find((s) => s.key === x.scale)!.cost + (x.dome ? NEW_PARK.roof : 0) + (x.terrace ? SHAPE_COST.terrace : 0);
  const down = Math.round((total * NEW_PARK.down) / 100) * 100;
  return { total, down, yearly: Math.round(((total - down) * (1 + NEW_PARK.fee)) / NEW_PARK.years / 100) * 100 };
}
export const NAME_MAX = 14;

/** 新球場を頼めない理由 */
export function planProblem(w: World, x: ParkPlan): string | null {
  if (!canBuild(w)) return '新球場を頼めるのは、シーズンが終わってから開幕までの間だけです';
  const p = parkOf(w);
  if (p?.build) return 'もう新球場を建てています';
  if (p?.loan) return '前の新球場の支払いが終わるまで、次は建てられません';
  if (!x.name.trim()) return '球場名を入れてください';
  if (x.name.trim().length > NAME_MAX) return `球場名は${NAME_MAX}文字までです`;
  const c = planCost(x);
  if (availableFunds(w) < c.down + c.yearly) return '使える資金が足りません（頭金と、最初の1年分の支払いが必要です）';
  return null;
}
export function orderPark(w: World, x: ParkPlan): string | null {
  const why = planProblem(w, x);
  if (why) return why;
  const c = planCost(x);
  const site = SITES.find((s) => s.key === x.site)!;
  const p = ensure(w, w.userTeamId);
  p.build = {
    open: nextYear(w) + NEW_PARK.build, scale: SCALES.find((s) => s.key === x.scale)!.seats, light: site.light, site: x.site,
    stadium: { name: x.name.trim(), size: x.size, fence: x.fence, terrace: x.terrace, dome: x.dome, turf: x.turf, seaside: site.seaside && !x.dome },
  };
  p.loan = { yearly: c.yearly, left: NEW_PARK.years };
  pay(w, `新球場の頭金（${x.name.trim()}）`, -c.down);
  w.season.news.unshift({ date: w.offseason?.date ?? `${w.season.year}-12-01`, text: `【球場】新球場「${x.name.trim()}」の建設を始めました。${p.build.open}年の開幕から使います` });
  return null;
}
export const loanYearly = (w: World, teamId: number) => parkOf(w, teamId)?.loan?.yearly ?? 0;
/** 年度を締めて、分割の1年分を払った後に呼ぶ */
export function loanPaid(w: World, teamId: number): void {
  const p = parkOf(w, teamId);
  if (p?.loan && --p.loan.left <= 0) delete p.loan;
}

/** 開幕のとき：終わった工事を反映し、新球場に移る（全球団） */
export function openParks(w: World): void {
  const year = w.season.year;
  const date = w.season.schedule.days[0].date;
  for (const t of w.teams) {
    const p = parkOf(w, t.id);
    if (!p) continue;
    const mine = t.id === w.userTeamId;
    for (const x of p.works.filter((y) => y.done <= year)) {
      finish(t, p, x, year);
      if (mine) w.season.news.unshift({ date, text: `【球場】工事が終わりました：${x.name}` });
    }
    p.works = p.works.filter((y) => y.done > year);
    const b = p.build;
    if (!b || b.open > year) continue;
    const old = t.stadium.base ?? t.stadium.name;
    t.stadium = { ...b.stadium };
    (w.parks ??= {})[t.id] = { seats: {}, vision: 0, works: [], scale: b.scale, light: b.light, opened: year, ...(b.stadium.dome ? { roofUpkeep: NEW_PARK.roofUpkeep } : {}), ...(p.loan ? { loan: p.loan } : {}) };
    if (mine) {
      w.season.news.unshift({ date, text: `【球場】新球場「${t.stadium.name}」が開場しました（${totalSeats(w).toLocaleString()}席）` });
      const f = parkProfile(w, t);
      (w.moments ??= []).push({ kind: 'park', playerId: 0, date, title: '新球場 開場', lines: [t.stadium.name, `両翼${f.wing}m・中堅${f.center}m　${totalSeats(w).toLocaleString()}席`, `${old}での思い出とともに、新しい時代が始まります`] });
    }
  }
}

/** 他球団：売り切れの多い席を増やし、ビジョンを付ける（お金に余裕があるときだけ。画面には出さない） */
export function aiPark(w: World, teamId: number, reserve: number, gain: (add: Partial<Record<SeatKey, number>>, light: number) => number): void {
  const p = parkOf(w, teamId);
  const works = p?.works ?? [];
  const list = [
    ...SEATS.filter((s) => (p?.seats[s.key] ?? 0) < SEAT_WORK[s.key].max && !works.some((x) => x.key === 'seat' && x.to === s.key))
      .map((s) => ({ key: 'seat' as const, to: s.key as string | undefined, cost: SEAT_WORK[s.key].cost, net: gain({ [s.key]: SEAT_WORK[s.key].add }, 0) - SEAT_WORK[s.key].upkeep, done: nextYear(w) + 1 })),
    ...((p?.vision ?? 0) < VISION.max ? [{ key: 'vision' as const, to: undefined, cost: VISION.cost, net: gain({}, VISION.light) - VISION.upkeep, done: nextYear(w) }] : []),
  ].filter((x) => x.net * AI_PARK_PAYBACK >= x.cost).sort((a, b) => b.net / b.cost - a.net / a.cost);
  for (const x of list) {
    if (availableFunds(w, teamId) - reserve < x.cost) continue;
    ensure(w, teamId).works.push({ key: x.key, ...(x.to ? { to: x.to } : {}), name: '', done: x.done });
    clubPay(w, teamId, 'facility', -x.cost);
  }
}

// ---------- 特色 ----------

/** 名前から決まる数（同じ球場なら、いつも同じ特色になる） */
function hash(s: string): number {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.codePointAt(0)!, 16777619);
  return (h ^ (h >>> 13)) >>> 0;
}
const between = ([a, b]: readonly [number, number], h: number, step = 1) => a + (h % (Math.round((b - a) / step) + 1)) * step;

export interface ParkProfile { wing: number; center: number; alley: number; fence: number; wind: string; food: string; hr: number; }
/** 球場の特色（広さ・フェンス・風・名物・本塁打の出やすさ） */
export function parkProfile(w: World, t: Team): ParkProfile {
  const s = t.stadium;
  const h = hash(`${s.base ?? s.name}${t.homePref}`);
  const d = DISTANCE[s.size];
  const wing = between(d.wing, h);
  const center = between(d.center, h >>> 3);
  const cold = PREFECTURES.find((p) => p.name === t.homePref)?.climate === 'cold';
  const words = s.dome ? ['屋根があり、風の影響を受けない'] : WIND_WORDS[s.seaside ? 'bay' : cold ? 'cold' : 'land'];
  return {
    wing, center, alley: Math.round((wing + center) / 2 + 5) - (s.terrace ? TERRACE_NEAR : 0), fence: Math.round(between(FENCE_HEIGHT[s.fence], h >>> 6, 0.1) * 10) / 10,
    wind: words[(h >>> 9) % words.length], food: GOURMET[t.homePref] ?? 'ホットドッグ', hr: hrFactor(w, t),
  };
}

/** 本塁打の出やすさ：球場の作りと、4〜9月の平均の気温から出した倍率（全球場の平均を1とする） */
export function hrFactor(w: World, t: Team): number {
  const raw = (x: Team) => {
    if (x.stadium.dome) return parkEffect(x, { dome: true, temp: WEATHER.domeTemp, windDir: 'none', wind: 0 }).hr;
    const c = PREFECTURES.find((p) => p.name === x.homePref)?.climate ?? 'normal';
    const months = [4, 5, 6, 7, 8, 9];
    const temp = months.reduce((a, m) => a + WEATHER.monthTemp[m], 0) / months.length + (c === 'cold' ? WEATHER.coldShift : c === 'warm' ? WEATHER.warmShift : 0) + WEATHER.nightShift / 2;
    return parkEffect(x, { dome: false, temp, windDir: 'none', wind: 0 }).hr;
  };
  return raw(t) / (w.teams.reduce((a, x) => a + raw(x), 0) / w.teams.length);
}
/** その球場の今年の実績に足す */
export function notePark(w: World, homeId: number, hr: number, runs: number): void {
  const x = ((w.season.parkStats ??= {})[homeId] ??= { g: 0, hr: 0, r: 0 });
  x.g++; x.hr += hr; x.r += runs;
}
