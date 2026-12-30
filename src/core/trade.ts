// トレード：選手の価値、相手球団の判断と断る理由、成立、相手からの打診
import { pendingJoins } from './room';
import { OPENING_MIN, ROSTER_LIMIT } from '../config/league';
import {
  RIVAL_WIDTH, SALE_CHANCE, SALE_MY_TOP, SALE_REGULARS, SALE_STAR_CHANCE, STAR_OVERALL, TRADE_ACCEPT, TRADE_AGE, TRADE_CASH_FREE, TRADE_CASH_SHARE, TRADE_CORE_ACCEPT, TRADE_CORE_PLAYERS, TRADE_FOREIGN_FACTOR, TRADE_INJURY_LIMIT, TRADE_MAX_CASH, TRADE_MAX_PLAYERS,
  TRADE_NEED_PER_POINT, TRADE_NEED_RANGE, TRADE_OFFER_MAX_CASH, TRADE_OFFER_MONTHLY, TRADE_OFFER_OFFSEASON, TRADE_PIVOT, TRADE_POINTS_PER_OKU, TRADE_REFUSALS_PER_MONTH,
  TRADE_SCALE, TRADE_SLOT_COST, TRADE_YOUTH,
} from '../config/trade';
import { DEAL_TRADE_WEIGHT } from '../config/deal';
import { nextYear } from './deal';
import { scoutReport, todayOf, type ScoutReport } from './draft';
import { clubPay } from './clubs';
import { dataWidthFactor } from './facilities';
import { availableFunds, pay } from './finance';
import { marketClosed } from './foreign';
import { fanPenalty } from './gate';
import { fullName } from './labels';
import { overall, potentialOverall } from './ratings';
import { Rng } from './rng';
import { salaryFor } from './salary';
import type { TradeState, World } from './season/types';
import { aiTrimRoster, rosterOf, transferPlayers } from './transfer';
import type { Player } from './types';

export type TradeGroup = 'SP' | 'RP' | 'C' | 'IF' | 'OF';
export const TRADE_GROUP_LABEL: Record<TradeGroup, string> = { SP: '先発', RP: '救援', C: '捕手', IF: '内野手', OF: '外野手' };
export const tradeGroup = (p: Player): TradeGroup => (p.mainPos === 'P' ? (p.role === 'SP' ? 'SP' : 'RP') : p.mainPos === 'C' ? 'C' : p.mainPos === 'OF' ? 'OF' : 'IF');
/** ポジションの強さを見るときの人数 */
export const TOP: Record<TradeGroup, number> = { SP: 6, RP: 7, C: 2, IF: 5, OF: 4 };

export const tradeState = (w: World): TradeState => (w.trade ??= { offers: [], refused: {}, moved: [] });

/** 他球団の選手の報告（データ分析室で幅が狭まる）。幅の位置は選手と年で決まり、見るたびには変わらない */
export function rivalReport(w: World, p: Player): ScoutReport {
  const rng = new Rng((w.seed ^ Math.imul(p.id, 2654435761) ^ Math.imul(w.season.year, 40503)) >>> 0);
  const keys = p.pitch ? ['velocity', 'control', 'breaking', 'stamina'] : ['contact', 'power', 'speed', 'defense'];
  const offsets = Object.fromEntries(keys.flatMap((k) => [[k, rng.next()], [`cap:${k}`, rng.next()]]));
  return scoutReport({ scout: { [p.id]: { visits: 0, offsets } } }, p, RIVAL_WIDTH * dataWidthFactor(w));
}

/** 選手の価値（点）：今の力、若ければ将来性、年齢、年俸の割高・割安 */
export const tradeValue = (p: Player, year?: number): number => valueAt(p, overall(p), potentialOverall(p), year);
/** 今の力と将来性が now・pot だった場合の価値（見えている幅から見積もるときにも使う） */
export function valueAt(p: Player, now: number, pot: number, year?: number): number {
  const youth = TRADE_YOUTH.find(([age]) => p.age <= age)?.[1] ?? 0;
  const eff = now * (1 - youth) + pot * youth;
  const base = 100 * Math.exp((eff - TRADE_PIVOT) / TRADE_SCALE) * TRADE_AGE.find(([age]) => p.age <= age)![1] * (p.foreign ? TRADE_FOREIGN_FACTOR : 1);
  // 相場より高い年俸は重荷。安ければ少しだけ得
  const over = ((p.salary - salaryFor(p, now)) / 10000) * TRADE_POINTS_PER_OKU;
  // 割高な複数年契約は、残りが長いほど重い
  const long = p.deal && year ? 1 + DEAL_TRADE_WEIGHT * Math.max(0, p.deal.until - year) : 1;
  return base - (over > 0 ? over * long : Math.max(over * 0.5, -base * 0.3));
}

/** 球団のポジションの強さ（上位の平均） */
export function strength(w: World, teamId: number, g: TradeGroup): number {
  const top = rosterOf(w, teamId).filter((p) => tradeGroup(p) === g).map(overall).sort((a, b) => b - a).slice(0, TOP[g]);
  return top.length ? top.reduce((a, b) => a + b, 0) / TOP[g] : 0;
}

/** そのポジションを補強したい度合い（1が平均。大きいほど欲しい） */
export function teamNeed(w: World, teamId: number, g: TradeGroup): number {
  const all = w.teams.map((t) => strength(w, t.id, g));
  const mean = all.reduce((a, b) => a + b, 0) / all.length;
  return Math.max(TRADE_NEED_RANGE[0], Math.min(TRADE_NEED_RANGE[1], 1 + (mean - strength(w, teamId, g)) * TRADE_NEED_PER_POINT));
}

/** トレードに出せない選手なら、その理由 */
export function tradeBlocked(w: World, p: Player): string | null {
  if (p.contract !== 'roster') return '育成選手は出せません';
  if (p.proYears === 0) return '入団1年目の選手は出せません';
  const off = w.offseason;
  if (off?.phase === 'contracts' && off.contracts[p.id]?.status === 'pending') return '契約更改が終わっていません';
  if (off?.phase === 'contracts' && off.faInfo?.[p.id]) return 'FA権を持ち、この後のFA交渉で行き先が決まります';
  if (off?.phase === 'fa' && off.fa?.list.some((x) => x.playerId === p.id && x.status === 'open')) return 'FA交渉の途中です';
  if (off?.phase === 'active' && off.active && off.active.phase !== 'done' && Object.values(off.active.lists).some((ids) => ids.includes(p.id))) return '現役ドラフトの対象です';
  if (w.trade?.moved.includes(p.id)) return '今年移籍してきた選手は出せません';
  return null;
}

/** 出し入れの後に、試合が組めなくなるほど減るポジションがあれば、その名前（支配下＋育成で数える） */
export function tooThin(w: World, teamId: number, out: Player[], inn: Player[]): string | null {
  const g = (p: Player) => (p.mainPos === 'P' ? 'P' : p.mainPos === 'C' ? 'C' : 'F') as 'P' | 'C' | 'F';
  const all = w.players.filter((p) => p.teamId === teamId && !p.retired);
  for (const [k, label] of [['P', '投手'], ['C', '捕手'], ['F', '野手']] as const) {
    const change = inn.filter((p) => g(p) === k).length - out.filter((p) => g(p) === k).length;
    if (change < 0 && all.filter((p) => g(p) === k).length + change < OPENING_MIN.all[k]) return label;
  }
  return null;
}

export interface TradePlan {
  teamId: number;
  /** 自球団が出す選手・もらう選手 */
  give: number[];
  get: number[];
  /** 自球団が払う金銭（万円。マイナスは受け取る） */
  cash: number;
  /** 相手が年俸を減らすための金銭トレード（出す選手はいない） */
  sale?: boolean;
}

const byIds = (w: World, ids: number[]) => ids.map((id) => w.players.find((p) => p.id === id)).filter((p): p is Player => !!p);

/** 相手が、もらう選手1人をどれだけの価値と見るか（補強したいポジションは高く、枠を使う分は引く） */
export const askValue = (p: Player, need: number, year: number): number => { const v = tradeValue(p, year); return v * (v > 0 ? need : 1) - TRADE_SLOT_COST; };
/** 相手が、出す選手1人をどれだけの価値と見るか */
export const outValue = (v: number) => Math.max(5, v);
/** 球団の中心選手（出してもらうには、高い見返りがいる） */
export const corePlayers = (w: World, teamId: number): Player[] => rosterOf(w, teamId).sort((a, b) => overall(b) - overall(a)).slice(0, TRADE_CORE_PLAYERS);
/** 金銭では、めったに手放さない大型選手か（中心選手か、力の高い選手） */
export const isBigName = (w: World, p: Player): boolean => overall(p) >= STAR_OVERALL || (p.teamId != null && corePlayers(w, p.teamId).includes(p));
/** 金銭だけの話が、めったに来ない主力か（大型選手、その球団の主力、自球団に来れば主力になる選手） */
export function isKeyPlayer(w: World, p: Player): boolean {
  if (isBigName(w, p) || p.teamId == null) return true;
  const better = (teamId: number) => rosterOf(w, teamId).filter((x) => x !== p && overall(x) > overall(p)).length;
  return better(p.teamId) < SALE_REGULARS || better(w.userTeamId) < SALE_MY_TOP;
}
/** 相手が、受け取る金銭をどれだけの価値と見るか（点）。outgo は相手が出す選手の価値の合計、big は大型選手がいるか。大きな選手ほど、金銭だけでは埋まらない */
export const cashValue = (cash: number, outgo: number, big = false): number => { const v = (cash / 10000) * TRADE_POINTS_PER_OKU; return v > 0 ? Math.min(v, Math.max(big ? 0 : TRADE_CASH_FREE, outgo * TRADE_CASH_SHARE)) : v; };
/** 金銭だけで譲るときの額（万円）：選手の価値どおり */
export const salePrice = (p: Player): number => Math.max(1000, Math.round(((tradeValue(p) / TRADE_POINTS_PER_OKU) * 10000) / 1000) * 1000);
/** 離脱が長く、受け取ってもらえない選手か */
export const tooHurt = (p: Player) => (p.injury?.days ?? 0) > TRADE_INJURY_LIMIT;

/** 相手球団の判断：応じるなら null、断るなら理由 */
export function aiJudge(w: World, plan: TradePlan): string | null {
  const give = byIds(w, plan.give);
  const get = byIds(w, plan.get);
  const hurt = give.find(tooHurt);
  if (hurt) return `${fullName(hurt)}は離脱が長く、受け入れられません`;
  const thin = tooThin(w, plan.teamId, get, give);
  if (thin) return `${thin}の人数が足りなくなるので、応じられません`;
  // 年俸の増える分と金銭を払えるか（自球団と同じ条件）
  const cost = give.reduce((s, p) => s + p.salary, 0) - get.reduce((s, p) => s + p.salary, 0) - plan.cash;
  if (cost > 0 && cost > Math.max(0, availableFunds(w, plan.teamId))) return '年俸の負担が増えすぎるので、応じられません';
  const outgo = get.reduce((s, p) => s + outValue(tradeValue(p, nextYear(w))), 0);
  const players = give.reduce((s, p) => s + askValue(p, teamNeed(w, plan.teamId, tradeGroup(p)), nextYear(w)), 0);
  const income = players + cashValue(plan.cash, outgo, get.some((p) => isBigName(w, p)));
  const core = corePlayers(w, plan.teamId);
  const star = get.find((p) => core.includes(p));
  const ratio = income / outgo;
  if (star && ratio < TRADE_CORE_ACCEPT) return `${fullName(star)}は球団の中心選手です。よほどの見返りがなければ出せません`;
  if (ratio >= TRADE_ACCEPT) return null;
  // 金銭の額は足りていても、選手の分が足りない
  if ((players + (plan.cash / 10000) * TRADE_POINTS_PER_OKU) / outgo >= TRADE_ACCEPT) return '金銭だけでは出せません。釣り合う選手を出してもらえれば考えます';
  const heavy = give.find((p) => p.salary > salaryFor(p) + 10000 && p.salary > 1.4 * salaryFor(p));
  if (heavy) return `${fullName(heavy)}の年俸が重く、釣り合いません`;
  const surplus = give.find((p) => teamNeed(w, plan.teamId, tradeGroup(p)) < 0.95);
  if (surplus && ratio > 0.75) return `${TRADE_GROUP_LABEL[tradeGroup(surplus)]}は足りています。ほかのポジションなら考えます`;
  if (ratio > 0.85) return 'あと少し見返りがほしいところです';
  if (ratio > 0.55) return 'こちらの出す選手に対して、見返りが足りません';
  return '条件がかけ離れていて、話になりません';
}

const monthKey = (w: World) => (w.offseason ? 'off' : todayOf(w).slice(0, 7));
/** その球団が、今月はもう話を聞かないか */
export const tradeClosedWith = (w: World, teamId: number) => (w.trade?.refused[`${monthKey(w)}:${teamId}`] ?? 0) >= TRADE_REFUSALS_PER_MONTH;

/** 形として成り立つか（人数・時期・枠・お金） */
export function tradeProblem(w: World, plan: TradePlan): string | null {
  const why = marketClosed(w);
  if (why) return why;
  const give = byIds(w, plan.give);
  const get = byIds(w, plan.get);
  if ((!give.length && !plan.sale) || !get.length) return '出す選手ともらう選手を、1人以上選んでください';
  if (give.length > TRADE_MAX_PLAYERS || get.length > TRADE_MAX_PLAYERS) return `1回のトレードは${TRADE_MAX_PLAYERS}人までです`;
  if (give.some((p) => p.teamId !== w.userTeamId || p.retired) || get.some((p) => p.teamId !== plan.teamId || p.retired)) return '所属が変わった選手がいます。選び直してください';
  for (const p of [...give, ...get]) {
    const b = tradeBlocked(w, p);
    if (b) return `${fullName(p)}：${b}`;
  }
  if (!plan.sale && Math.abs(plan.cash) > TRADE_MAX_CASH) return '金銭が上限を超えています';
  const thin = tooThin(w, w.userTeamId, give, get);
  if (thin) return `${thin}の人数が足りなくなります`;
  const wait = pendingJoins(w);
  if (get.length > give.length && rosterOf(w, w.userTeamId).length - give.length + get.length + wait > ROSTER_LIMIT) return `支配下が${ROSTER_LIMIT}人を超えます${wait ? `（回答待ち${wait}人を含む）` : ''}`;
  const cost = plan.cash + get.reduce((s, p) => s + p.salary, 0) - give.reduce((s, p) => s + p.salary, 0);
  if (cost > 0 && cost > availableFunds(w)) return '使える資金が足りません（金銭と、増える年俸の分が必要です）';
  return null;
}

/** 成立させる */
function execute(w: World, plan: TradePlan): void {
  const give = byIds(w, plan.give);
  const get = byIds(w, plan.get);
  const date = todayOf(w);
  const team = w.teams.find((t) => t.id === plan.teamId)!;
  // 愛着の強い選手・在籍の長い選手を出すと、コア層のファンが離れる
  for (const p of give) {
    const lost = fanPenalty(w, 'trade', { proYears: p.draftTeamId === w.userTeamId ? p.proYears : 0, attachment: p.attachment, releasesThisYear: 0 });
    if (!lost) continue;
    if (w.offseason) (w.offseason.fanLoss ??= []).push({ text: `${fullName(p)}のトレード`, lost });
    else w.season.news.unshift({ date, text: `${fullName(p)}の移籍で、コア層のファン${lost.toLocaleString()}人が離れました` });
  }
  transferPlayers(w, [...give.map((player) => ({ player, to: plan.teamId })), ...get.map((player) => ({ player, to: w.userTeamId }))], date);
  aiTrimRoster(w, plan.teamId, give);
  if (plan.cash) pay(w, `トレードの金銭（${team.shortName}）`, -plan.cash);
  clubPay(w, plan.teamId, 'market', plan.cash);
  const st = tradeState(w);
  st.moved.push(...plan.give, ...plan.get);
  st.offers = st.offers.filter((o) => ![...o.give, ...o.get].some((id) => st.moved.includes(id)));
  w.season.news.unshift({ date, text: `【トレード】${team.name}から${get.map(fullName).join('、')}を獲得し${give.length ? `、${give.map(fullName).join('、')}を放出し` : ''}ました` });
}

/** 自球団から打診する */
export function proposeTrade(w: World, plan: TradePlan): { ok: true } | { ok: false; reason: string } {
  if (tradeClosedWith(w, plan.teamId)) return { ok: false, reason: w.offseason ? 'この球団とは、このオフはもう話ができません' : 'この球団とは、今月はもう話ができません' };
  const why = tradeProblem(w, plan);
  if (why) return { ok: false, reason: why };
  const no = aiJudge(w, plan);
  if (no) {
    const st = tradeState(w);
    const k = `${monthKey(w)}:${plan.teamId}`;
    st.refused[k] = (st.refused[k] ?? 0) + 1;
    return { ok: false, reason: no };
  }
  execute(w, plan);
  return { ok: true };
}

/** 相手からの打診に答える */
export function answerOffer(w: World, index: number, accept: boolean): string | null {
  const st = tradeState(w);
  const o = st.offers[index];
  if (!o) return 'この打診は終わっています';
  if (accept) {
    const why = tradeProblem(w, o);
    if (why) return why;
    execute(w, o);
  } else st.offers.splice(index, 1);
  return null;
}

/** 相手からの打診を1つ作る（1対1。足りない分は金銭で補う） */
function makeOffer(w: World, rng: Rng): TradePlan | null {
  const st = tradeState(w);
  const mine = rosterOf(w, w.userTeamId).filter((p) => !tradeBlocked(w, p) && !p.injury && !p.foreign);
  for (const t of rng.shuffle(w.teams.filter((x) => x.id !== w.userTeamId && !st.offers.some((o) => o.teamId === x.id))).slice(0, 6)) {
    const wants = mine.map((p) => ({ p, v: tradeValue(p) * teamNeed(w, t.id, tradeGroup(p)) })).filter((x) => x.v > 40).sort((a, b) => b.v - a.v).slice(0, 14);
    if (!wants.length) continue;
    const { p, v } = rng.pick(wants);
    const theirs = rosterOf(w, t.id).filter((q) => !tradeBlocked(w, q) && !q.injury && !q.foreign);
    const max = v / TRADE_ACCEPT - TRADE_SLOT_COST;
    // 自球団に足りないポジションを優先して、釣り合う選手を探す
    const fits = theirs
      .map((q) => ({ q, v: Math.max(5, tradeValue(q)), need: teamNeed(w, w.userTeamId, tradeGroup(q)) }))
      .filter((x) => x.v <= max && max - x.v <= (TRADE_OFFER_MAX_CASH / 10000) * TRADE_POINTS_PER_OKU)
      .sort((a, b) => b.need * b.v - a.need * a.v);
    if (!fits.length) continue;
    const f = fits[Math.min(fits.length - 1, rng.int(0, 2))];
    const gap = Math.floor((((max - f.v) / TRADE_POINTS_PER_OKU) * 10000) / 1000) * 1000;
    const plan: TradePlan = { teamId: t.id, give: [p.id], get: [f.q.id], cash: gap >= 1000 ? -Math.min(TRADE_OFFER_MAX_CASH, gap) : 0 };
    if (!aiJudge(w, plan)) return plan;
  }
  return null;
}

function addOffer(w: World, rng: Rng): void {
  const o = makeOffer(w, rng);
  if (!o) return;
  tradeState(w).offers.push(o);
  w.season.news.unshift({ date: todayOf(w), text: `${w.teams.find((t) => t.id === o.teamId)!.name}からトレードの打診が来ています（「補強」の「トレード」）` });
}

const hasUser = (w: World) => w.teams.some((t) => t.id === w.userTeamId);

/** 月が変わったとき：前の月の打診は取り下げられ、新しい打診が来ることがある */
export function monthlyTradeOffers(w: World, rng: Rng): void {
  if (!hasUser(w)) return;
  tradeState(w).offers = [];
  if (!marketClosed(w) && rng.chance(TRADE_OFFER_MONTHLY)) addOffer(w, rng);
}

/** ストーブリーグの戦力の整理に入ったとき */
export function offseasonTradeOffers(w: World, rng: Rng): void {
  if (!hasUser(w)) return;
  tradeState(w).offers = [];
  for (let i = 0; i < TRADE_OFFER_OFFSEASON; i++) addOffer(w, rng);
  // 年俸を減らしたい球団からの、金銭トレードの話（自球団に足りないポジションから）。主力の話は、めったに来ない
  const big = rng.chance(SALE_STAR_CHANCE);
  const any = rng.chance(SALE_CHANCE);
  // 話の来ない年は、選手を調べるまでもない
  const sale = (any || big ? byIds(w, w.offseason?.forSale ?? []) : []).filter((p) => p.teamId != null && p.teamId !== w.userTeamId && !p.retired && !tradeBlocked(w, p) && (isKeyPlayer(w, p) ? big : any) && !tooThin(w, p.teamId, [p], []))
    .map((p) => ({ p, v: tradeValue(p) * teamNeed(w, w.userTeamId, tradeGroup(p)) })).sort((a, b) => b.v - a.v).slice(0, 1);
  for (const { p } of sale) tradeState(w).offers.push({ teamId: p.teamId!, give: [], get: [p.id], cash: salePrice(p), sale: true });
  if (sale.length) w.season.news.unshift({ date: todayOf(w), text: `年俸を減らしたい球団から、金銭トレードの話が${sale.length}件来ています（「補強」の「トレード」）` });
}
