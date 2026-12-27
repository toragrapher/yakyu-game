// 補強の画面の「トレード」のタブ
import { faceOf } from './face';
import { BALANCE_RANGE, TRADE_CASH_STEP, TRADE_MAX_CASH, TRADE_MAX_PLAYERS } from '../config/trade';
import { availableFunds } from '../core/finance';
import { marketClosed } from '../core/foreign';
import { fullName, POS_LABEL, ROLE_LABEL } from '../core/labels';
import { overall, potentialOverall } from '../core/ratings';
import type { World } from '../core/season/types';
import { answerOffer, proposeTrade, rivalReport, tradeBlocked, tradeClosedWith, TRADE_GROUP_LABEL, tradeProblem, type TradePlan } from '../core/trade';
import { balanceWord, chanceText, emptySearch, Forecaster, searchTrade, type TradeForecast, type TradeSearch, type TradeSort } from '../core/tradeForecast';
import type { Player, Rank } from '../core/types';
import { app } from './app';
import { fitHtml } from './playerPage';
import { abilityLine, esc, rankBadge, teamChip } from './common';
import { dealLabel } from '../core/deal';
import { moneyLabel } from './money';
import { bindOffBar, deadlineNotice, offBar } from './negotiation';
import { reportAbilities } from './report';

let give: number[] = [];
let get: number[] = [];
let cash = 0;
let side: 'get' | 'give' = 'get';
/** 探す条件（もらう選手と出す選手で別々に覚える） */
const search: Record<'get' | 'give', TradeSearch> = { get: emptySearch(), give: emptySearch() };
let shown = 30;
let moreOpen = false;
let planFor: World | null = null;

const posOf = (p: Player) => (p.mainPos === 'P' ? ROLE_LABEL[p.role!] : POS_LABEL[p.mainPos]);
const nameOf = (w: World, ids: number[]) => ids.map((id) => w.players.find((p) => p.id === id)).filter((p): p is Player => !!p).map((p) => `${esc(fullName(p))}（${posOf(p)}・${p.age}歳${dealLabel(w, p) ? `・${dealLabel(w, p)}` : ''}）`).join('、') || 'まだ選んでいません';
/** 相手の球団：もらう選手の球団。まだなら、絞り込みで選んでいる球団 */
const partner = (w: World): number | null => w.players.find((p) => p.id === get[0])?.teamId ?? search.get.team;
const cashText = (c: number) => (c > 0 ? `こちらが ${moneyLabel(c)} 払う` : c < 0 ? `相手が ${moneyLabel(-c)} 払う` : '金銭なし');

function reset(): void {
  give = [];
  get = [];
  cash = 0;
}

/** 見込みの札 */
const chanceTag = (c: number) => `<span class="tr-ch ${c >= 0.7 ? 'hi' : c >= 0.3 ? 'mid' : 'lo'}">${chanceText(c)}</span>`;

/** この選手を加えた（もう選んでいれば今のままの）ときの条件。まだ片方がそろわなければ null */
function planWith(w: World, p: Player, mine: boolean): TradePlan | null {
  const add = (ids: number[]) => (ids.includes(p.id) ? ids : ids.length >= TRADE_MAX_PLAYERS ? null : [...ids, p.id]);
  if (mine) {
    const g = add(give);
    return g && get.length ? { teamId: partner(w)!, give: g, get, cash } : null;
  }
  // ほかの球団の選手なら、その選手だけをもらう条件で見積もる
  const g = partner(w) === p.teamId ? add(get) : [p.id];
  return g && give.length ? { teamId: p.teamId!, give, get: g, cash } : null;
}

/** 損得の目盛り。帯は、見えている幅から見積もった範囲 */
function balanceBar(look: TradeForecast): string {
  const [lo, hi] = BALANCE_RANGE;
  const x = (v: number) => Math.max(0, Math.min(100, ((v - lo) / (hi - lo)) * 100));
  const [a, m, b] = look.share.map(x);
  return `<div class="tr-bal"><div class="tr-bal-h"><span>相手に有利</span><b>${balanceWord(look.share[1])}</b><span>自球団に有利</span></div>
    <div class="tr-track" role="img" aria-label="損得の目安：${balanceWord(look.share[1])}"><i class="tr-mid"></i><i class="tr-band" style="left:${a}%;width:${Math.max(2, b - a)}%"></i><i class="tr-pin" style="left:${m}%"></i></div></div>`;
}

/** 今の条件の見込みと損得 */
function forecastCard(w: World, fc: Forecaster): string {
  const team = partner(w);
  const plan: TradePlan | null = team == null ? null : { teamId: team, give, get, cash };
  const look = plan ? fc.look(plan) : null;
  if (!plan || !look) return '<p class="muted small tr-fc">「もらう選手」と「出す選手」を1人ずつ選ぶと、成立の見込みと、どちらに有利かが出ます。</p>';
  const own = look.block ? null : tradeProblem(w, plan);
  return `<div class="tr-fc"><div class="row" style="justify-content:space-between"><b>成立の見込み</b>${look.block ? '<span class="tr-ch lo">成立しない</span>' : chanceTag(look.chance)}</div>
    ${look.block ? `<p class="small lose">${esc(look.block)}</p>` : ''}${own ? `<p class="small lose">自球団の都合で、今は打診できません：${esc(own)}</p>` : ''}
    ${balanceBar(look)}
    ${look.notes.map((n) => `<div class="small">・${esc(n)}</div>`).join('')}
    <p class="muted small">見えている能力の幅からの見積もりです。データ分析室のレベルを上げると、幅が狭まって正確になります。損得は、力・年齢・将来性・年俸と金銭で比べています。相手は、自分が少し得をしないと応じません。金銭は、もらう選手の価値の4分の1ほどまでしか見てもらえません。</p></div>`;
}

function row(w: World, p: Player, mine: boolean, fc: Forecaster, hit?: TradeForecast | null): string {
  const blocked = tradeBlocked(w, p);
  const on = (mine ? give : get).includes(p.id);
  const plan = blocked || hit !== undefined ? null : planWith(w, p, mine);
  const look = hit !== undefined ? hit : plan ? fc.look(plan) : null;
  return `<label class="prow"><input type="checkbox" class="tr-pick" data-tr-pick="${p.id}" ${on ? 'checked' : ''} ${blocked ? 'disabled' : ''}>
    ${faceOf(p)}<div class="grow"><div>${mine ? '' : `${teamChip(w.teams.find((t) => t.id === p.teamId))} `}<b>${esc(fullName(p))}</b>${p.foreign ? ' <span class="fgn">助</span>' : ''}${p.injury ? ` <span class="inj">故障 ${p.injury.days}日</span>` : ''} <span class="muted small">${posOf(p)}｜${p.age}歳｜年俸${moneyLabel(p.salary)}${dealLabel(w, p) ? `｜${dealLabel(w, p)}` : ''}</span></div>
    ${mine ? `<div class="small">総合 <b>${Math.round(overall(p))}</b>　将来性 ${rankBadge(potentialOverall(p))}</div>` : `<div class="abil">${reportAbilities(fc.report(p))}</div>${fitHtml(w, p)}`}
    ${look ? `<div class="small">${on ? '今の条件の見込み' : mine ? 'この選手も出すと' : partner(w) === p.teamId && get.length ? 'この選手ももらうと' : 'この選手だけなら'} ${look.block ? '<span class="tr-ch lo">成立しない</span>' : `${chanceTag(look.chance)} <span class="muted">${balanceWord(look.share[1])}</span>`}</div>` : ''}${blocked ? `<div class="muted small">${blocked}</div>` : ''}</div></label>`;
}

const salaryDiff = (d: number) => `${d >= 0 ? '+' : '−'}${moneyLabel(Math.abs(d))}`;

/** 打診に出てくる選手。自球団の選手は本当の能力、相手の選手は報告の幅を出す */
function offerPlayer(w: World, id: number, mine: boolean): string {
  const p = w.players.find((x) => x.id === id);
  if (!p) return '';
  return `<div class="prow">${faceOf(p)}<div class="grow"><div><b>${esc(fullName(p))}</b>${p.foreign ? ' <span class="fgn">助</span>' : ''} <span class="muted small">${posOf(p)}｜${p.age}歳｜年俸${moneyLabel(p.salary)}${dealLabel(w, p) ? `｜${dealLabel(w, p)}` : ''}${mine ? `｜${p.level === 'first' ? '一軍' : '二軍'}` : ''}</span></div>
    <div class="abil">${mine ? `${abilityLine(p)} <span class="ab1">将来性${rankBadge(potentialOverall(p))}</span>` : `${reportAbilities(rivalReport(w, p))}${fitHtml(w, p)}`}</div></div></div>`;
}

const RANK_LIST: Rank[] = ['S', 'A', 'B', 'C', 'D', 'E'];
const AGES = [22, 25, 28, 30, 33];
const SALARIES = [1000, 3000, 5000, 10000, 20000];
const SORTS: [TradeSort, string][] = [['now', '能力の高い順'], ['pot', '将来性の高い順'], ['chance', '見込みの高い順'], ['gain', '自球団に有利な順'], ['young', '若い順'], ['cheap', '年俸の安い順']];

/** 探す条件の欄 */
function searchCard(w: World, hits: number): string {
  const f = search[side];
  const opt = (v: string | number, l: string, cur: string | number | null) => `<option value="${v}" ${String(v) === String(cur ?? '') ? 'selected' : ''}>${l}</option>`;
  const sel = (key: string, label: string, html: string) => `<label class="small">${label}<select data-tr-f="${key}">${html}</select></label>`;
  const used = [f.maxAge, f.maxSalary, f.minNow, f.minPot].filter((x) => x != null).length + Number(f.kind !== 'all') + Number(f.first);
  const ready = side === 'get' ? give.length : get.length;
  const any = used || f.name || f.group !== 'all' || f.hope || (side === 'get' && f.team != null);
  return `<div class="card tr-search">
    <div class="tr-grid">${side === 'get' ? `<label class="small tr-full">球団<select data-tr-f="team">${opt('', '全球団から探す', f.team)}${w.teams.filter((t) => t.id !== w.userTeamId).map((t) => opt(t.id, esc(t.name), f.team)).join('')}</select></label>` : ''}
      <label class="small tr-full">選手の名前<input type="search" id="tr-name" value="${esc(f.name)}" placeholder="名前の一部でも探せます" enterkeyhint="search" autocomplete="off"></label></div>
    <div class="seg" style="margin:8px 0">${(['all', 'SP', 'RP', 'C', 'IF', 'OF'] as const).map((g) => `<button class="${f.group === g ? 'on' : ''}" data-tr-group="${g}">${g === 'all' ? '全員' : TRADE_GROUP_LABEL[g].slice(0, 2)}</button>`).join('')}</div>
    <details id="tr-more" ${moreOpen ? 'open' : ''}><summary class="small"><b>くわしい条件</b>${used ? `（${used}つ）` : ''}</summary><div class="tr-grid" style="margin-top:6px">
      ${sel('minNow', '今の力', opt('', '問わない', f.minNow) + RANK_LIST.map((r) => opt(r, r === 'S' ? 'S' : `${r}以上`, f.minNow)).join(''))}
      ${sel('minPot', '将来性', opt('', '問わない', f.minPot) + RANK_LIST.map((r) => opt(r, r === 'S' ? 'S' : `${r}以上`, f.minPot)).join(''))}
      ${sel('maxAge', '年齢', opt('', '問わない', f.maxAge) + AGES.map((n) => opt(n, `${n}歳以下`, f.maxAge)).join(''))}
      ${sel('maxSalary', '年俸', opt('', '問わない', f.maxSalary) + SALARIES.map((n) => opt(n, `${moneyLabel(n)}以下`, f.maxSalary)).join(''))}
      ${sel('kind', '日本人・助っ人', opt('all', '問わない', f.kind) + opt('japan', '日本人だけ', f.kind) + opt('foreign', '助っ人だけ', f.kind))}
      ${sel('first', '一軍・二軍', opt('', '問わない', '') + opt('1', '一軍だけ', f.first ? '1' : ''))}</div>
      ${side === 'get' ? '<p class="muted small">他球団の選手の力は、見えている幅の真ん中で判定します。</p>' : ''}</details>
    <label class="small tr-hope"><input type="checkbox" id="tr-hope" ${f.hope ? 'checked' : ''} ${ready || f.hope ? '' : 'disabled'}> 成立の見込みがある選手だけ（30%以上）</label>
    ${ready ? '' : `<p class="muted small">先に「${side === 'get' ? '出す選手' : 'もらう選手'}」を選ぶと使えます。</p>`}
    <div class="row" style="justify-content:space-between;margin-top:6px"><label class="small">並び順 <select data-tr-f="sort">${SORTS.filter(([k]) => (k !== 'chance' && k !== 'gain') || ready || f.sort === k).map(([k, l]) => opt(k, l, f.sort)).join('')}</select></label><b class="small">${hits}人</b></div>
    ${any ? '<button class="sub" id="tr-clear" style="width:100%;margin-top:6px">条件を消す</button>' : ''}</div>`;
}

export function renderTradeTab(w: World): string {
  if (planFor !== w) { reset(); search.get = emptySearch(); search.give = emptySearch(); planFor = w; }
  // 所属が変わった選手は、選択から外す
  give = give.filter((id) => w.players.some((p) => p.id === id && p.teamId === w.userTeamId && !p.retired));
  get = get.filter((id) => w.players.some((p) => p.id === id && p.teamId != null && p.teamId !== w.userTeamId && !p.retired));
  const fc = new Forecaster(w);
  const team = partner(w);
  const shut = team != null && tradeClosedWith(w, team);
  const closed = marketClosed(w);
  const offers = w.trade?.offers ?? [];
  const mine = side === 'give';
  const hits = closed ? [] : searchTrade(w, search[side], mine, fc, (p) => planWith(w, p, mine));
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
      ${(() => { const k = fc.look(o); return k ? balanceBar(k) : ''; })()}<div class="small">${cashText(o.cash)}　年俸の増減：${salaryDiff(pay(o.get) - pay(o.give))}</div>
      <div class="row" style="margin-top:6px"><button data-tr-yes="${i}">受ける</button><button class="sub" data-tr-no="${i}">断る</button></div></div>`).join('')}` : ''}
    ${closed ? '' : `
    <h2>こちらから打診する</h2>
    <div class="card">
      <div class="small">相手：${team == null ? '<b>まだ決まっていません</b>' : teamChip(w.teams.find((t) => t.id === team))}</div>
      <div class="small" style="margin-top:6px">もらう：<b>${nameOf(w, get)}</b></div>
      <div class="small">出す：<b>${nameOf(w, give)}</b></div>
      <div class="row tr-cash"><button class="sub" data-tr-cash="-1" ${cash <= -TRADE_MAX_CASH ? 'disabled' : ''}>もらう ＋</button><b class="small">${cashText(cash)}</b><button class="sub" data-tr-cash="1" ${cash >= TRADE_MAX_CASH ? 'disabled' : ''}>払う ＋</button></div>
      <p class="small">年俸の増減：${salaryDiff(diff)}　使える資金：${moneyLabel(availableFunds(w))}</p>
      ${forecastCard(w, fc)}
      <button id="tr-go" style="width:100%" ${give.length && get.length && !shut ? '' : 'disabled'}>${shut ? 'この球団とは今は話ができません' : '打診する'}</button>
      ${give.length || get.length || cash ? '<button class="sub" id="tr-reset" style="width:100%;margin-top:6px">選び直す</button>' : ''}
    </div>
    <div class="seg"><button class="${mine ? '' : 'on'}" data-tr-side="get">もらう選手（${get.length}）</button><button class="${mine ? 'on' : ''}" data-tr-side="give">出す選手（${give.length}）</button></div>
    ${searchCard(w, hits.length)}
    <div class="card">${hits.slice(0, shown).map((x) => row(w, x.p, mine, fc, x.look)).join('') || '<p class="muted">条件に合う選手はいません</p>'}
      ${hits.length > shown ? `<button class="sub" id="tr-page" style="width:100%;margin-top:8px">もっと見る（残り${hits.length - shown}人）</button>` : ''}</div>`}`;
}

export function bindTradeTab(el: HTMLElement, w: World): void {
  bindOffBar(el, w);
  const on = (sel: string, ev: string, fn: (b: HTMLElement) => void) => el.querySelectorAll<HTMLElement>(sel).forEach((b) => b.addEventListener(ev, () => fn(b)));
  const f = search[side];
  const again = () => { shown = 30; app.refresh(); };
  on('[data-tr-side]', 'click', (b) => { side = b.dataset.trSide as typeof side; again(); });
  on('[data-tr-group]', 'click', (b) => { f.group = b.dataset.trGroup as TradeSearch['group']; again(); });
  on('[data-tr-f]', 'change', (b) => {
    const v = (b as HTMLSelectElement).value;
    const k = b.dataset.trF!;
    if (k === 'team') {
      f.team = v ? Number(v) : null;
      // 別の球団に絞ったら、前の球団のもらう選手は外す
      if (f.team != null && get.length && partner(w) !== f.team) get = [];
    } else if (k === 'maxAge' || k === 'maxSalary') f[k] = v ? Number(v) : null;
    else if (k === 'minNow' || k === 'minPot') f[k] = (v || null) as Rank | null;
    else if (k === 'kind') f.kind = v as TradeSearch['kind'];
    else if (k === 'first') f.first = !!v;
    else f.sort = v as TradeSort;
    again();
  });
  on('#tr-name', 'change', (b) => { f.name = (b as HTMLInputElement).value.trim(); again(); });
  on('#tr-hope', 'change', (b) => { f.hope = (b as HTMLInputElement).checked; again(); });
  on('#tr-clear', 'click', () => { search[side] = { ...emptySearch(), sort: f.sort }; again(); });
  on('#tr-page', 'click', () => { shown += 30; app.refresh(); });
  on('#tr-reset', 'click', () => { reset(); app.refresh(); });
  on('#tr-more', 'toggle', (b) => { moreOpen = (b as HTMLDetailsElement).open; });
  on('[data-tr-cash]', 'click', (b) => { cash = Math.max(-TRADE_MAX_CASH, Math.min(TRADE_MAX_CASH, cash + Number(b.dataset.trCash) * TRADE_CASH_STEP)); app.refresh(); });
  on('[data-tr-pick]', 'change', (b) => {
    const id = Number(b.dataset.trPick);
    const cur = side === 'give' ? give : get;
    if (cur.includes(id)) cur.splice(cur.indexOf(id), 1);
    else if (cur.length >= TRADE_MAX_PLAYERS) alert(`1回に選べるのは${TRADE_MAX_PLAYERS}人までです`);
    else {
      // 1回のトレードの相手は1球団だけ
      const from = w.players.find((p) => p.id === id)!.teamId;
      if (side === 'get' && get.length && partner(w) !== from) {
        if (confirm(`トレードの相手は1球団だけです。\n相手を${w.teams.find((t) => t.id === from)!.name}に変えて、選び直しますか？`)) get = [id];
      } else cur.push(id);
    }
    app.refresh();
  });
  on('#tr-go', 'click', () => {
    const plan: TradePlan = { teamId: partner(w)!, give: [...give], get: [...get], cash };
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
