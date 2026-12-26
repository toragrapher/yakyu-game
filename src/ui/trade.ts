// 補強の画面の「トレード」のタブ
import { compareSeen } from '../core/candidateSort';
import { faceOf } from './face';
import { TRADE_CASH_STEP, TRADE_MAX_CASH, TRADE_MAX_PLAYERS } from '../config/trade';
import { availableFunds } from '../core/finance';
import { marketClosed } from '../core/foreign';
import { fullName, POS_LABEL, ROLE_LABEL } from '../core/labels';
import { overall, potentialOverall } from '../core/ratings';
import type { World } from '../core/season/types';
import { answerOffer, proposeTrade, rivalReport, tradeBlocked, tradeClosedWith, tradeGroup, TRADE_GROUP_LABEL, type TradeGroup, type TradePlan } from '../core/trade';
import { rosterOf } from '../core/transfer';
import type { Player } from '../core/types';
import { app } from './app';
import { fitHtml } from './playerPage';
import { abilityLine, esc, rankBadge, teamChip } from './common';
import { dealLabel } from '../core/deal';
import { moneyLabel } from './money';
import { bindOffBar, deadlineNotice, offBar } from './negotiation';
import { reportAbilities } from './report';

let teamId: number | null = null;
let give: number[] = [];
let get: number[] = [];
let cash = 0;
let side: 'get' | 'give' = 'get';
let group: TradeGroup | 'all' = 'all';
let planFor: World | null = null;

const posOf = (p: Player) => (p.mainPos === 'P' ? ROLE_LABEL[p.role!] : POS_LABEL[p.mainPos]);
const nameOf = (w: World, ids: number[]) => ids.map((id) => w.players.find((p) => p.id === id)).filter((p): p is Player => !!p).map((p) => `${esc(fullName(p))}（${posOf(p)}・${p.age}歳${dealLabel(w, p) ? `・${dealLabel(w, p)}` : ''}）`).join('、') || 'まだ選んでいません';
const cashText = (c: number) => (c > 0 ? `こちらが ${moneyLabel(c)} 払う` : c < 0 ? `相手が ${moneyLabel(-c)} 払う` : '金銭なし');

function reset(): void {
  give = [];
  get = [];
  cash = 0;
}

function row(w: World, p: Player, mine: boolean): string {
  const blocked = tradeBlocked(w, p);
  const on = (mine ? give : get).includes(p.id);
  return `<label class="prow"><input type="checkbox" class="tr-pick" data-tr-pick="${p.id}" ${on ? 'checked' : ''} ${blocked ? 'disabled' : ''}>
    ${faceOf(p)}<div class="grow"><div><b>${esc(fullName(p))}</b>${p.foreign ? ' <span class="fgn">助</span>' : ''}${p.injury ? ` <span class="inj">故障 ${p.injury.days}日</span>` : ''} <span class="muted small">${posOf(p)}｜${p.age}歳｜年俸${moneyLabel(p.salary)}${dealLabel(w, p) ? `｜${dealLabel(w, p)}` : ''}</span></div>
    ${mine ? `<div class="small">総合 <b>${Math.round(overall(p))}</b>　将来性 ${rankBadge(potentialOverall(p))}</div>` : `<div class="abil">${reportAbilities(rivalReport(w, p))}</div>${fitHtml(w, p)}`}
    ${blocked ? `<div class="muted small">${blocked}</div>` : ''}</div></label>`;
}

const salaryDiff = (d: number) => `${d >= 0 ? '+' : '−'}${moneyLabel(Math.abs(d))}`;

/** 打診に出てくる選手。自球団の選手は本当の能力、相手の選手は報告の幅を出す */
function offerPlayer(w: World, id: number, mine: boolean): string {
  const p = w.players.find((x) => x.id === id);
  if (!p) return '';
  return `<div class="prow">${faceOf(p)}<div class="grow"><div><b>${esc(fullName(p))}</b>${p.foreign ? ' <span class="fgn">助</span>' : ''} <span class="muted small">${posOf(p)}｜${p.age}歳｜年俸${moneyLabel(p.salary)}${dealLabel(w, p) ? `｜${dealLabel(w, p)}` : ''}${mine ? `｜${p.level === 'first' ? '一軍' : '二軍'}` : ''}</span></div>
    <div class="abil">${mine ? `${abilityLine(p)} <span class="ab1">将来性${rankBadge(potentialOverall(p))}</span>` : `${reportAbilities(rivalReport(w, p))}${fitHtml(w, p)}`}</div></div></div>`;
}

export function renderTradeTab(w: World): string {
  if (planFor !== w) { reset(); teamId = null; planFor = w; }
  const others = w.teams.filter((t) => t.id !== w.userTeamId);
  if (teamId == null || !others.some((t) => t.id === teamId)) teamId = others[0].id;
  const closed = marketClosed(w);
  const offers = w.trade?.offers ?? [];
  const list = rosterOf(w, side === 'give' ? w.userTeamId : teamId).filter((p) => group === 'all' || tradeGroup(p) === group);
  // 自球団は総合の高い順。相手の選手は、本当の総合ではなく画面のランクの幅で並べる
  const reps = side === 'give' ? null : new Map(list.map((p) => [p.id, rivalReport(w, p)]));
  list.sort((a, b) => (reps ? compareSeen(reps.get(a.id)!, reps.get(b.id)!) : overall(b) - overall(a)));
  const pay = (ids: number[]) => ids.reduce((s, id) => s + (w.players.find((p) => p.id === id)?.salary ?? 0), 0);
  const diff = pay(get) - pay(give);
  return `${offBar(w)}${deadlineNotice(w)}<div class="card">
      <p class="small">1回に${TRADE_MAX_PLAYERS}人までどうしと、金銭でトレードします。できるのは、年度を締めてから<b>1月31日まで</b>と、開幕から<b>7月31日まで</b>です。返事はその場で来ます。同じ球団に月3回断られると、翌月まで話を聞いてもらえません。</p>
      <p class="muted small">愛着の強い選手や、在籍の長い生え抜きの選手を出すと、コア層のファンが離れます。</p>
      ${closed ? `<p class="lose small">${closed}</p>` : ''}
    </div>
    ${offers.length ? `<h2>相手からの打診</h2>${offers.map((o, i) => `<div class="card">
      <div>${teamChip(w.teams.find((t) => t.id === o.teamId))}</div>
      <div class="tr-label">もらう選手</div>${o.get.map((id) => offerPlayer(w, id, false)).join('')}
      ${o.sale ? '<div class="small">年俸を減らすために、金銭で譲りたいそうです。出す選手はいりません。</div>' : `<div class="tr-label">相手がほしい選手（出す選手）</div>${o.give.map((id) => offerPlayer(w, id, true)).join('')}`}
      <div class="small">${cashText(o.cash)}　年俸の増減：${salaryDiff(pay(o.get) - pay(o.give))}</div>
      <div class="row" style="margin-top:6px"><button data-tr-yes="${i}">受ける</button><button class="sub" data-tr-no="${i}">断る</button></div></div>`).join('')}` : ''}
    ${closed ? '' : `
    <h2>こちらから打診する</h2>
    <div class="card">
      <label class="small">相手の球団<br><select id="tr-team" class="wide">${others.map((t) => `<option value="${t.id}" ${t.id === teamId ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
      <div class="small" style="margin-top:8px">もらう：<b>${nameOf(w, get)}</b></div>
      <div class="small">出す：<b>${nameOf(w, give)}</b></div>
      <div class="row" style="justify-content:space-between;margin-top:6px"><button class="sub" data-tr-cash="-1" ${cash <= -TRADE_MAX_CASH ? 'disabled' : ''}>もらう ＋</button><b class="small">${cashText(cash)}</b><button class="sub" data-tr-cash="1" ${cash >= TRADE_MAX_CASH ? 'disabled' : ''}>払う ＋</button></div>
      <p class="small">年俸の増減：${salaryDiff(diff)}　使える資金：${moneyLabel(availableFunds(w))}</p>
      <button id="tr-go" style="width:100%" ${give.length && get.length && !tradeClosedWith(w, teamId) ? '' : 'disabled'}>${tradeClosedWith(w, teamId) ? 'この球団とは今は話ができません' : '打診する'}</button>
    </div>
    <div class="seg"><button class="${side === 'get' ? 'on' : ''}" data-tr-side="get">もらう選手（${get.length}）</button><button class="${side === 'give' ? 'on' : ''}" data-tr-side="give">出す選手（${give.length}）</button></div>
    <div class="seg">${(['all', 'SP', 'RP', 'C', 'IF', 'OF'] as const).map((g) => `<button class="${group === g ? 'on' : ''}" data-tr-group="${g}">${g === 'all' ? '全員' : TRADE_GROUP_LABEL[g].slice(0, 2)}</button>`).join('')}</div>
    ${side === 'get' ? '<p class="muted small">相手の選手の能力は報告の幅です。データ分析室で狭まります。</p>' : ''}
    <div class="card">${list.map((p) => row(w, p, side === 'give')).join('') || '<p class="muted">該当する選手はいません</p>'}</div>`}`;
}

export function bindTradeTab(el: HTMLElement, w: World): void {
  bindOffBar(el, w);
  const on = (sel: string, ev: string, fn: (b: HTMLElement) => void) => el.querySelectorAll<HTMLElement>(sel).forEach((b) => b.addEventListener(ev, () => fn(b)));
  on('#tr-team', 'change', (b) => { teamId = Number((b as HTMLSelectElement).value); get = []; app.refresh(); });
  on('[data-tr-side]', 'click', (b) => { side = b.dataset.trSide as typeof side; app.refresh(); });
  on('[data-tr-group]', 'click', (b) => { group = b.dataset.trGroup as typeof group; app.refresh(); });
  on('[data-tr-cash]', 'click', (b) => { cash = Math.max(-TRADE_MAX_CASH, Math.min(TRADE_MAX_CASH, cash + Number(b.dataset.trCash) * TRADE_CASH_STEP)); app.refresh(); });
  on('[data-tr-pick]', 'change', (b) => {
    const id = Number(b.dataset.trPick);
    const cur = side === 'give' ? give : get;
    if (cur.includes(id)) cur.splice(cur.indexOf(id), 1);
    else if (cur.length >= TRADE_MAX_PLAYERS) alert(`1回に選べるのは${TRADE_MAX_PLAYERS}人までです`);
    else cur.push(id);
    app.refresh();
  });
  on('#tr-go', 'click', () => {
    const plan: TradePlan = { teamId: teamId!, give: [...give], get: [...get], cash };
    if (!confirm('この条件で打診しますか？（相手が応じると、その場で成立します）')) return;
    const r = proposeTrade(w, plan);
    if (r.ok) {
      alert('トレードが成立しました');
      reset();
    } else alert(r.reason);
    app.refresh();
  });
  on('[data-tr-yes]', 'click', (b) => {
    if (!confirm('この打診を受けますか？（その場で成立します）')) return;
    const why = answerOffer(w, Number(b.dataset.trYes), true);
    alert(why ?? 'トレードが成立しました');
    if (!why) reset();
    app.refresh();
  });
  on('[data-tr-no]', 'click', (b) => { answerOffer(w, Number(b.dataset.trNo), false); app.refresh(); });
}
