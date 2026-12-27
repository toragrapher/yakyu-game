// 収入の種類：放映権・スポンサー・命名権・年間シート・ファンクラブ・リーグ分配金。年度を締めるときに受け取る
import { CORE_ATTEND_RATE, INITIAL_CORE_FANS, INITIAL_LIGHT_FANS, LIGHT_ATTEND_RATE } from '../config/gate';
import {
  COMPANIES, FAN_CLUB, NAMING, OTHER_CONTRACTS, SEASON_SEAT, SHARE, SPONSOR_AUTO, SPONSOR_PLANS, SPONSOR_STD, TV, type PriceKey, type TvKind,
} from '../config/revenue';
import { FOUNDING_SUPPORT } from '../config/budget';
import { nextYear } from './deal';
import { noteFans } from './fanLog';
import { fansOf } from './gate';
import { Rng } from './rng';
import { rankOfTeam } from './season/standings';
import type { RevenueState, World } from './season/types';

/** 客を呼ぶ力（来場の見込みの人数） */
const pull = (w: World, id: number) => { const f = fansOf(w, id); return f.core * CORE_ATTEND_RATE + f.light * LIGHT_ATTEND_RATE; };
const STD_PULL = INITIAL_CORE_FANS * CORE_ATTEND_RATE + INITIAL_LIGHT_FANS * LIGHT_ATTEND_RATE;
/** ファンの多さ（始まりの平均的な球団が1） */
export const fanScale = (w: World, id = w.userTeamId) => pull(w, id) / STD_PULL;
const round = (v: number) => Math.round(v / 100) * 100;

export const revenueOf = (w: World): RevenueState => (w.revenue ??= { seat: 'mid', club: 'mid' });
const tvAmount = (w: World, kind: TvKind, id: number) => round(TV[kind].base + TV[kind].perFans * fanScale(w, id) ** 1.2);
const seatAmount = (w: World, id: number, k: PriceKey) => round(SEASON_SEAT.std * (fansOf(w, id).core / INITIAL_CORE_FANS) ** 0.7 * SEASON_SEAT.income[k]);
const clubAmount = (w: World, id: number, k: PriceKey) => round(FAN_CLUB.std * fanScale(w, id) ** 0.7 * FAN_CLUB.income[k]);
const sponsorStd = (w: World, id: number) => SPONSOR_STD * fanScale(w, id) ** 0.5;

/** リーグ分配金：ファンの多い球団が上限まで出し、集まった額を、少ない球団が足りない度合いで分ける（全球団同じ計算。合計は0） */
export function leagueShare(w: World, id: number): number {
  const pulls = w.teams.map((t) => pull(w, t.id));
  const mean = pulls.reduce((a, b) => a + b, 0) / Math.max(1, pulls.length);
  if (!(mean > 0)) return 0;
  const gap = (v: number) => SHARE.rate * (1 - v / mean);
  const mine = gap(pull(w, id));
  if (mine <= 0) return round(Math.max(-SHARE.cap, mine));
  const paid = pulls.reduce((a, v) => a + Math.min(SHARE.cap, Math.max(0, -gap(v))), 0);
  const need = pulls.reduce((a, v) => a + Math.max(0, gap(v)), 0);
  return round((mine * paid) / need);
}

/** その年の契約があるか（オフの間は、これから始まる年で見る） */
const live = <T extends { until: number }>(w: World, d: T | undefined) => (d && d.until >= nextYear(w) ? d : undefined);
export const currentTv = (w: World) => live(w, w.revenue?.tv);
export const currentSponsor = (w: World) => live(w, w.revenue?.sponsor);
export const currentNaming = (w: World) => live(w, w.revenue?.naming);

/** その年に受け取る、オーナーの設立支援金（設立から数年だけ） */
export function foundingSupport(w: World): { year: number; amount: number } | null {
  const n = w.revenue?.founded == null ? -1 : nextYear(w) - w.revenue.founded;
  return FOUNDING_SUPPORT[n] ? { year: n + 1, amount: FOUNDING_SUPPORT[n] } : null;
}

/** 年度を締めるときに入る、契約とファンからの収入（成績による上乗せは rank がわかるときだけ入れる） */
export function revenueItems(w: World, id = w.userTeamId, rank: number | null = null): { label: string; amount: number }[] {
  const user = id === w.userTeamId;
  const r = user ? w.revenue : undefined;
  const tv = user ? currentTv(w) : undefined;
  const sp = user ? currentSponsor(w) : undefined;
  const nm = user ? currentNaming(w) : undefined;
  const share = leagueShare(w, id);
  const support = user ? foundingSupport(w) : null;
  return [
    { label: `放映権料${tv ? `（${TV[tv.kind].name}）` : ''}`, amount: tvAmount(w, tv?.kind ?? (user ? 'auto' : 'national'), id) },
    { label: `スポンサー料${sp ? `（${sp.name}）` : ''}`, amount: sp ? sp.base : round(sponsorStd(w, id) * (user ? SPONSOR_AUTO : 1)) },
    ...(sp?.bonus && rank != null && rank <= 3 ? [{ label: 'スポンサーの成績の上乗せ', amount: sp.bonus }] : []),
    ...(nm ? [{ label: `命名権料（${nm.name}）`, amount: nm.yearly }] : []),
    { label: '年間シート', amount: seatAmount(w, id, r?.seat ?? 'mid') },
    { label: 'ファンクラブの会費', amount: clubAmount(w, id, r?.club ?? 'mid') },
    ...(user ? [] : [{ label: 'そのほかの契約', amount: OTHER_CONTRACTS }]),
    ...(support ? [{ label: `オーナーの設立支援金（${support.year}年目）`, amount: support.amount }] : []),
    ...(share ? [{ label: share > 0 ? 'リーグ分配金（受け取り）' : 'リーグ分配金（支払い）', amount: share }] : []),
  ];
}
export const revenueTotal = (w: World, id = w.userTeamId) => revenueItems(w, id).reduce((a, x) => a + x.amount, 0);

// ---------- 契約を選ぶ ----------

export interface SponsorOffer { name: string; note: string; years: number; base: number; bonus: number; }
export interface NamingOffer { name: string; short: string; years: number; yearly: number; }
/** その年に話を持ってきた会社（同じ年なら、何度見ても同じ会社） */
export function sponsorOffers(w: World): SponsorOffer[] {
  const rng = new Rng((w.seed ^ (nextYear(w) * 7919)) >>> 0);
  const firms = rng.shuffle([...COMPANIES]);
  return SPONSOR_PLANS.map((p, i) => { const s = sponsorStd(w, w.userTeamId) * (0.95 + rng.next() * 0.1); return { name: firms[i].name, note: p.note, years: p.years, base: round(s * p.rate), bonus: round(s * p.bonus) }; });
}
export function namingOffers(w: World): NamingOffer[] {
  const rng = new Rng((w.seed ^ (nextYear(w) * 6151)) >>> 0);
  const firms = rng.shuffle([...COMPANIES]);
  return NAMING.years.map((years, i) => ({ ...firms[i], years, yearly: round(NAMING.std * fanScale(w) ** 0.5 * NAMING.rates[i] * (0.92 + rng.next() * 0.16)) }));
}

const SEASON_ONLY = '契約を選べるのは、シーズンが終わってから開幕までの間だけです';
export function chooseTv(w: World, kind: Exclude<TvKind, 'auto'>): string | null {
  if (!w.offseason) return SEASON_ONLY;
  if (currentTv(w)) return '今の契約が残っています';
  revenueOf(w).tv = { kind, until: nextYear(w) + TV[kind].years - 1 };
  return null;
}
export function chooseSponsor(w: World, i: number): string | null {
  if (!w.offseason) return SEASON_ONLY;
  if (currentSponsor(w)) return '今の契約が残っています';
  const o = sponsorOffers(w)[i];
  if (!o) return 'その会社とは契約できません';
  revenueOf(w).sponsor = { name: o.name, base: o.base, bonus: o.bonus, until: nextYear(w) + o.years - 1 };
  return null;
}
const parkName = (short: string, dome: boolean) => `${short}${dome ? 'ドーム' : 'スタジアム'}`;
/** 命名権を売る：球場名が変わり、ファンが少し離れる */
export function sellNaming(w: World, i: number): string | null {
  if (!w.offseason) return SEASON_ONLY;
  if (currentNaming(w)) return '今の契約が残っています';
  const o = namingOffers(w)[i];
  const t = w.teams.find((x) => x.id === w.userTeamId);
  if (!o || !t) return 'その会社とは契約できません';
  const f = w.fans?.[t.id];
  const lost = f ? [Math.round(f.core * NAMING.lose.core), Math.round(f.light * NAMING.lose.light)] : [0, 0];
  if (f) { f.core -= lost[0]; f.light -= lost[1]; }
  noteFans(w, t.id, 'naming', -lost[0], -lost[1]);
  revenueOf(w).naming = { name: o.name, short: o.short, yearly: o.yearly, until: nextYear(w) + o.years - 1 };
  t.stadium.base ??= t.stadium.name;
  t.stadium.name = parkName(o.short, t.stadium.dome);
  w.season.news.unshift({ date: w.offseason.date ?? `${w.season.year}-12-01`, text: `【球場】命名権を${o.name}に売り、球場名が「${t.stadium.name}」に変わりました。なじみの名前が消え、ファンが${(lost[0] + lost[1]).toLocaleString()}人離れました` });
  return null;
}
export function setPrice(w: World, key: 'seat' | 'club', v: PriceKey): string | null {
  if (!w.offseason && w.season.dayIndex > 0) return '変えられるのは、シーズンが始まる前だけです';
  revenueOf(w)[key] = v;
  return null;
}

/** 開幕のとき（新球場に移った後）：切れた契約を片付け、選ばなかったものは1年のおまかせにし、球場名をそろえる */
export function openRevenue(w: World): void {
  const t = w.teams.find((x) => x.id === w.userTeamId);
  if (!t || !w.finance) return;
  const year = w.season.year;
  const r = revenueOf(w);
  if (!r.tv || r.tv.until < year) r.tv = { kind: 'auto', until: year };
  if (!r.sponsor || r.sponsor.until < year) r.sponsor = { name: 'リーグの紹介', base: round(sponsorStd(w, t.id) * SPONSOR_AUTO), bonus: 0, until: year };
  if (r.naming && r.naming.until < year) {
    delete r.naming;
    if (t.stadium.base) {
      t.stadium.name = t.stadium.base;
      delete t.stadium.base;
      w.season.news.unshift({ date: w.season.schedule.days[0].date, text: `【球場】命名権の契約が終わり、球場名が「${t.stadium.name}」に戻りました` });
    }
  }
  // 契約の途中で新球場に移ったり、屋根が付いたりしたとき
  if (r.naming && t.stadium.name !== parkName(r.naming.short, t.stadium.dome)) { t.stadium.base ??= t.stadium.name; t.stadium.name = parkName(r.naming.short, t.stadium.dome); }
}

/** 年度を締めるとき：年間シートとファンクラブの値段で、コア層が増減する */
export function yearEndRevenue(w: World): void {
  const f = w.fans?.[w.userTeamId];
  const r = w.revenue;
  if (!f || !r) return;
  const core = Math.round(f.core * (1 + SEASON_SEAT.core[r.seat] + FAN_CLUB.core[r.club]));
  noteFans(w, w.userTeamId, 'price', core - f.core, 0);
  f.core = core;
}
/** オフに、選んでいない契約があるか */
export const pendingContracts = (w: World): string[] => (w.offseason && w.finance ? [...(currentTv(w) ? [] : ['放映権']), ...(currentSponsor(w) ? [] : ['スポンサー'])] : []);
export const rankNow = (w: World, id: number) => rankOfTeam(w, 'first', id);
/** 値段ごとの見込みの額（画面用） */
export const priceIncome = (w: World, key: 'seat' | 'club', v: PriceKey) => (key === 'seat' ? seatAmount : clubAmount)(w, w.userTeamId, v);
export const tvIncome = (w: World, kind: TvKind) => tvAmount(w, kind, w.userTeamId);
