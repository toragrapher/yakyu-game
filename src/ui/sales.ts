// 球団の「営業」のタブ：収入の内訳、契約、年間シートとファンクラブ、イベント・広告・地域活動、人気選手
import { ask, tell } from './ask';
import { fold } from './fold';
import { ACADEMY, AD, EVENT_MONTHS, EVENTS, LOCAL, NAMING, PRICE_NAME, TV, type EventKey, type PriceKey, type TvKind } from '../config/revenue';
import { fameGoods, fameOf, fameStars } from '../core/fame';
import { fanRows } from '../core/fanLog';
import { fansOf, moveForecast } from '../core/gate';
import { fanTable } from './fanCard';
import { academyFrom, autoPromo, canPlanMonth, canSetLevel, eventCost, eventPower, promoOf, setEvent, setLevel } from '../core/promo';
import {
  chooseSponsor, chooseTv, currentNaming, currentSponsor, currentTv, namingOffers, pendingContracts, priceIncome, revenueItems, sellNaming, setPrice, sponsorOffers, tvIncome,
} from '../core/revenue';
import { nextYear } from '../core/deal';
import type { Promo, World } from '../core/season/types';
import type { Player } from '../core/types';
import { app } from './app';
import { esc, posShort } from './common';
import { faceOf } from './face';
import { moneyLabel } from './money';
import { offTodoBar } from './offTodo';
import { playerLink } from './playerPage';

/** 人気の★（1〜5） */
export const starsOf = (p: Player): string => { const n = fameStars(p); return `<span class="sl-star" aria-label="人気 5段階の${n}">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></span>`; };

const none: Promo = { events: {}, ad: 0, local: 0 };

function contracts(w: World): string {
  const open = !!w.offseason;
  const year = nextYear(w);
  const left = (until: number) => (until > year ? `${until}年まで（あと${until - year + 1}年）` : `${until}年まで`);
  const tv = currentTv(w);
  const sp = currentSponsor(w);
  const nm = currentNaming(w);
  const later = '<p class="muted small">次の契約は、シーズンが終わってから開幕までの間に選べます。</p>';
  const row = (title: string, sub: string, btn: string) => `<div class="pk-work"><b>${title}</b><div class="small">${sub}</div>${btn}</div>`;
  const tvCard = `<div class="card"><b>放映権</b>${tv ? `<p class="small">${TV[tv.kind].name}　年${moneyLabel(tvIncome(w, tv.kind))}・${left(tv.until)}</p>` : open
    ? (['national', 'local', 'net'] as const).map((k) => row(TV[k].name, `年${moneyLabel(tvIncome(w, k))}・${TV[k].years}年契約`, `<button class="sub" data-sl-tv="${k}">この契約にする</button>`)).join('') : later}</div>`;
  const spCard = `<div class="card"><b>スポンサー</b>${sp ? `<p class="small">${esc(sp.name)}　年${moneyLabel(sp.base)}${sp.bonus ? `・リーグ3位以内なら＋${moneyLabel(sp.bonus)}` : ''}・${left(sp.until)}</p>` : open
    ? sponsorOffers(w).map((o, i) => row(esc(o.name), `年${moneyLabel(o.base)}${o.bonus ? `・3位以内なら＋${moneyLabel(o.bonus)}` : ''}・${o.years}年契約`, `<button class="sub" data-sl-sp="${i}">この会社と契約する</button>`)).join('') : later}</div>`;
  const t = w.teams.find((x) => x.id === w.userTeamId)!;
  const nmCard = `<div class="card"><b>球場の命名権</b>${nm ? `<p class="small">${esc(nm.name)}　年${moneyLabel(nm.yearly)}・${left(nm.until)}</p><p class="muted small">元の球場名：${esc(t.stadium.base ?? '')}（契約が終わると戻ります）</p>`
    : `<p class="small">売ると、コア層が約${(NAMING.lose.core * 100).toFixed(1)}%、ライト層が約${Math.round(NAMING.lose.light * 100)}%離れます</p>${open
      ? namingOffers(w).map((o, i) => row(esc(o.name), `年${moneyLabel(o.yearly)}・${o.years}年契約<br><span class="muted">球場名は「${esc(o.short)}${t.stadium.dome ? 'ドーム' : 'スタジアム'}」になります</span>`, `<button class="sub" data-sl-nm="${i}">命名権を売る</button>`)).join('') : later}`}</div>`;
  return tvCard + spCard + nmCard;
}

function prices(w: World): string {
  const can = !!w.offseason || w.season.dayIndex === 0;
  const one = (key: 'seat' | 'club', title: string) => {
    const cur = w.revenue?.[key] ?? 'mid';
    return `<div style="margin-bottom:10px"><b>${title}</b><div class="seg" style="margin:6px 0">${(['low', 'mid', 'high'] as PriceKey[]).map((v) => `<button class="${v === cur ? 'on' : ''}" data-sl-price="${key}:${v}" ${can ? '' : 'disabled'}>${PRICE_NAME[v]}</button>`).join('')}</div>
      <p class="small">年${moneyLabel(priceIncome(w, key, cur))}の見込み</p></div>`;
  };
  return `<div class="card">${one('seat', '年間シート')}${one('club', 'ファンクラブの会費')}
    </div>`;
}

const effectText = (key: EventKey, k: number) => {
  const e = EVENTS[key];
  return [`来場 +${Math.round(e.crowd * k * 100)}%`, e.goods ? `グッズ +${Math.round(e.goods * k * 100)}%` : '', e.light ? `ライト層 +${Math.round(e.light * k * 3).toLocaleString()}人` : '', e.core ? `コア層 +${Math.round(e.core * k * 3).toLocaleString()}人` : ''].filter(Boolean).join('・');
};

/** 少年野球アカデミーの欄 */
function academy(w: World): string {
  const lv = promoOf(w)?.academy ?? 0;
  const from = academyFrom(w);
  const year = nextYear(w);
  const when = lv && !from ? `今の段階で始めると、最初の卒業生は${year + ACADEMY.delay}年のドラフトから出ます。` : from ? (from > year ? `最初の卒業生は${from}年のドラフトから出ます。` : '卒業生が、毎年のドラフト候補に出ています。') : `始めてから${ACADEMY.delay}年後のドラフトから、卒業生が出ます。`;
  return `<div style="margin-bottom:10px"><b>少年野球アカデミー</b>
      <div class="seg" style="margin:6px 0">${ACADEMY.cost.map((_, i) => `<button class="${i === lv ? 'on' : ''}" data-sl-level="academy:${i}" ${canSetLevel(w) ? '' : 'disabled'}>${i ? `${i}段` : 'なし'}</button>`).join('')}</div>
      <p class="small">${lv ? `年${moneyLabel(ACADEMY.cost[lv])}・毎月 コア層が${ACADEMY.core[lv]}人増える・有望な卒業生が年に平均${ACADEMY.prospects[lv]}人` : '費用なし'}</p>
      <p class="small">${when}</p>
      </div>`;
}

function promo(w: World): string {
  const p = promoOf(w) ?? none;
  const can = EVENT_MONTHS.some((m) => canPlanMonth(w, m));
  const level = (kind: 'ad' | 'local', title: string, per: readonly number[], unit: string, cost: readonly number[]) => `<div style="margin-bottom:10px"><b>${title}</b>
      <div class="seg" style="margin:6px 0">${cost.map((_, i) => `<button class="${i === p[kind] ? 'on' : ''}" data-sl-level="${kind}:${i}" ${canSetLevel(w) ? '' : 'disabled'}>${i ? `${i}段` : 'なし'}</button>`).join('')}</div>
      <p class="small">${p[kind] ? `年${moneyLabel(cost[p[kind]])}・毎月 ${unit}が${per[p[kind]].toLocaleString()}人増える` : '費用なし'}</p></div>`;
  return `<div class="card">
      ${EVENT_MONTHS.map((m) => {
        const key = p.events[m];
        const k = eventPower(p, m);
        return `<div class="sl-month"><b>${m}月</b><div class="grow"><select data-sl-ev="${m}" ${canPlanMonth(w, m) ? '' : 'disabled'} aria-label="${m}月のイベント"><option value="">なし</option>${(Object.keys(EVENTS) as EventKey[]).map((x) => `<option value="${x}" ${x === key ? 'selected' : ''}>${EVENTS[x].name}${EVENTS[x].best.includes(m) ? '（合う月）' : ''}　${moneyLabel(EVENTS[x].cost)}</option>`).join('')}</select>
          ${key ? `<div class="small ${k < 0.75 ? 'lose' : 'muted'}">${effectText(key, k)}${k < 0.75 ? '（効果が薄れています）' : ''}</div>` : ''}</div></div>`;
      }).join('')}
      <div class="row small" style="justify-content:space-between;margin-top:8px"><span>イベントの費用（年）</span><b>${moneyLabel(eventCost(p))}</b></div>
      ${can ? '<button class="sub" id="sl-auto" style="width:100%;margin-top:6px">おまかせで組む</button>' : ''}</div>
    <h2>広告と地域とのつながり</h2><div class="card">
      ${level('ad', '広告', AD.light, 'ライト層', AD.cost)}${level('local', '地域とのつながり', LOCAL.core, 'コア層', LOCAL.cost)}${academy(w)}
      ${canSetLevel(w) ? '' : '<p class="muted small">段階を変えられるのは、シーズンが始まる前だけです。</p>'}</div>${offTodoBar(w, 'fans')}`;
}

export function renderSalesTab(w: World): string {
  if (!w.finance) return '<div class="card"><p class="muted">お金の記録がありません。</p></div>';
  const items = revenueItems(w);
  const wait = pendingContracts(w);
  const f = fansOf(w, w.userTeamId);
  const top = w.players.filter((p) => p.teamId === w.userTeamId && !p.retired).sort((a, b) => fameOf(b) - fameOf(a)).slice(0, 10);
  const g = Math.round((fameGoods(w, w.userTeamId) - 1) * 100);
  return `<div class="card"><b>${nextYear(w)}年の契約とファンからの収入</b><table class="box" style="margin-top:6px">
      ${items.map((x) => `<tr><td class="tl">${esc(x.label)}</td><td class="${x.amount < 0 ? 'lose' : 'win'}" style="text-align:right">${x.amount < 0 ? '' : '+'}${moneyLabel(x.amount)}</td></tr>`).join('')}
      <tr><td class="tl"><b>合計</b></td><td style="text-align:right"><b>${moneyLabel(items.reduce((a, x) => a + x.amount, 0))}</b></td></tr></table>
      <p class="small">ファン：コア層 <b>${f.core.toLocaleString()}人</b>・ライト層 <b>${f.light.toLocaleString()}人</b></p>
      </div>
    ${w.season.fanLog && !w.offseason?.firstYear ? fold('fanLog', `ファンの動き（${w.season.year}年）`, `${fanTable(w.season.fanLog.from, [f.core, f.light], fanRows(w.season.fanLog))}${w.season.fanLog.partial ? '<p class="muted small">この年は、途中から記録しています。</p>' : ''}${w.offseason ? '' : `<p class="muted small">年度を締めるとき、ライト層からコア層へ約${moveForecast(w).toLocaleString()}人が移る見込みです。</p>`}`) : ''}
    ${wait.length ? `<div class="card rq-card"><b>${wait.join('と')}の契約を選べます</b><p class="small">選ばないまま開幕すると、1年だけの「おまかせ」の契約になります（額は少し下がります）。</p></div>` : ''}
    <h2 id="ot-contract">契約</h2>${contracts(w)}
    <h2 id="ot-fans">年間シートとファンクラブ</h2>${prices(w)}
    <h2>イベント試合の予定</h2>${promo(w)}
    ${fold('fame', `人気選手とグッズ`, `
      ${top.map((p, i) => `<div class="prow"><b class="sl-no">${i + 1}</b>${faceOf(p)}<div class="grow"><b>${playerLink(p)}</b> <span class="muted small">${posShort(p)} ${p.age}歳</span><div>${starsOf(p)}</div></div></div>`).join('')}`, { note: `売上 ${g >= 0 ? '+' : '−'}${Math.abs(g)}%` })}`;
}

export function bindSalesTab(el: HTMLElement, w: World): void {
  const on = (sel: string, fn: (b: HTMLElement) => void) => el.querySelectorAll<HTMLElement>(sel).forEach((b) => b.addEventListener('click', () => fn(b)));
  const done = (why: string | null) => { if (why) tell(why); app.refresh(); };
  on('[data-sl-tv]', async (b) => { const k = b.dataset.slTv as Exclude<TvKind, 'auto'>; if (await ask(`放映権を「${TV[k].name}」と${TV[k].years}年契約しますか？\n途中で変えることはできません。`)) done(chooseTv(w, k)); });
  on('[data-sl-sp]', async (b) => { const i = Number(b.dataset.slSp); const o = sponsorOffers(w)[i]; if (await ask(`${o.name}と${o.years}年契約しますか？\n年${moneyLabel(o.base)}${o.bonus ? `・3位以内なら＋${moneyLabel(o.bonus)}` : ''}\n途中で変えることはできません。`)) done(chooseSponsor(w, i)); });
  on('[data-sl-nm]', async (b) => { const i = Number(b.dataset.slNm); const o = namingOffers(w)[i]; if (await ask(`${o.name}に命名権を売りますか？（年${moneyLabel(o.yearly)}・${o.years}年契約）\n球場名がすぐに変わり、ファンが少し離れます。途中でやめることはできません。`)) done(sellNaming(w, i)); });
  on('[data-sl-price]', (b) => { const [k, v] = b.dataset.slPrice!.split(':'); done(setPrice(w, k as 'seat' | 'club', v as PriceKey)); });
  on('[data-sl-level]', (b) => { const [k, v] = b.dataset.slLevel!.split(':'); done(setLevel(w, k as 'ad' | 'local' | 'academy', Number(v))); });
  on('#sl-auto', () => { autoPromo(w); app.refresh(); });
  el.querySelectorAll<HTMLSelectElement>('[data-sl-ev]').forEach((s) => s.addEventListener('change', () => done(setEvent(w, Number(s.dataset.slEv), (s.value || null) as EventKey | null))));
}

/** メインの案内：イベントの年間の予定がまだのとき（開幕前後） */
export function salesNotice(w: World): string {
  if (!w.finance) return '';
  // オフの間は「オフの準備」の一覧で知らせる
  if (w.offseason) return '';
  const p = promoOf(w);
  if (w.season.finished || w.promoSeen === w.season.year || (p && (eventCost(p) || p.ad || p.local)) || !EVENT_MONTHS.some((m) => canPlanMonth(w, m))) return '';
  return `<div class="card rq-card"><b>イベント試合の予定がありません</b>
    <button data-promo="auto" style="width:100%">おまかせで組む</button><button class="sub" data-promo="self" style="width:100%;margin-top:6px">自分で組む</button><button class="sub" data-promo="no" style="width:100%;margin-top:6px">今年はやらない</button></div>`;
}
export function bindSalesNotice(el: HTMLElement, w: World, open: () => void): void {
  el.querySelectorAll<HTMLElement>('[data-promo]').forEach((b) => b.addEventListener('click', () => {
    if (app.busy) return;
    w.promoSeen = w.season.year;
    if (b.dataset.promo === 'auto') autoPromo(w);
    if (b.dataset.promo === 'self') open(); else app.refresh();
  }));
}
