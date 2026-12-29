// 補強画面の「契約更改」と「お金」のタブ
import { faceOf } from './face';
import { CONTRACT } from '../config/contract';
import { ROSTER_LIMIT } from '../config/league';
import { annualCosts, availableFunds, expectedIncome, OFF_SEASON, BEFORE_OPENING, payroll, remainingPayroll } from '../core/finance';
import { dealLabel, dealLeft } from '../core/deal';
import { fold } from './fold';
import { fullName, POS_LABEL, ROLE_LABEL } from '../core/labels';
import { minOffer, usage } from '../core/offseason/contract';
import { bindMarketPhase, renderMarketPhase } from './fa';
import { faNext } from '../core/multiYear';
import { bindYears, extraTerms, faRuleNote, faSoonMark, talkTraits, yearsBox } from './multiYear';
import { adviseChance, adviseRetire, bulkAmount, bulkOffer, bulkTargets, canAdvise, letDeclareFa, finishContracts, finishRoster, ikuseiChance, makeOffer, offerIkusei, releaseCost, releasePlayer, userRosterCount } from '../core/offseason/offseason';
import { FAN_PENALTY, SEATS, type SeatKey } from '../config/gate';
import { canChangePrices, defaultPrices, fansOf } from '../core/gate';
import { ownSort, then, type Cmp } from '../core/playerSort';
import { potentialOverall } from '../core/ratings';
import { sorter } from './sortBar';
import { avg, era, holdPoints, ops, rate3 } from '../core/season/stats';
import type { ContractTalk, PlayerSeason, World } from '../core/season/types';
import type { Player } from '../core/types';
import { openAsks } from '../core/overseas';
import { app } from './app';
import { abroadCards, bindAbroad } from './overseas';
import { autumnCard, autumnSkipOk, bindAutumn, showAutumn } from './autumn';
import { abilityLine, esc, rankBadge } from './common';
import { openingShortfall } from '../core/tryout';
import { BULK_CUTS } from '../config/freeAgents';
import { openReinforceTab } from './reinforce';
import { seatsOf } from '../core/ballpark';
import { bindSupport, supportCard } from './support';
import { dueIkusei, ikuseiDue, ikuseiYears, promoteIkusei } from '../core/ikusei';
import { lockedReason } from '../core/keep';
import { IKUSEI_YEARS } from '../config/growth';
import { reputationNote } from './reputation';
import { pendingIncentives } from '../core/incentive';
import { bindMoneyInputs, moneyInput, moneyStepper, readMoney } from './moneyInput';
import { waitingTalks } from '../core/negotiation';
import { bindOffBar, bindTerms, deadlineNotice, draftOf, offBar, outlookHtml, termsInputs, updateOutlook, wishHtml } from './negotiation';
import { moneyLabel, moneyShort } from './money';
import { offTodoBar } from './offTodo';

/** 提示額の入力（選手ごと。画面を描き直しても残す） */
const offers = new Map<number, number>();
/** 一括提示：希望額から下げる割合と、FA権を持つ選手も含めるか */
let bulkCut = 0;
let bulkFa = false;

/** 提示できる上限（万円）と、提示額が希望・今の年俸に対してどのくらいか */
const MAX_OFFER = 200000;
function offerNote(c: ContractTalk, v: number): string {
  const up = Math.round((v / c.current - 1) * 100);
  const low = v < minOffer(c.current) ? `　<span class="lose">限度は${moneyLabel(minOffer(c.current))}まで</span>` : '';
  return `希望の<b>${Math.round((v / c.wish) * 100)}%</b>・今より<b>${up > 0 ? '+' : up < 0 ? '−' : '±'}${Math.abs(up)}%</b>${low}`;
}

/** FA権を持ち、このあとFA交渉へ進む選手 */
function goersCard(w: World, list: { c: ContractTalk; p: Player }[]): string {
  if (!list.length) return '';
  return fold('goers', 'FA交渉へ進む選手', `<p class="small">FA権を持つ選手は、11月15日からのFA交渉で、ほかの球団とも交渉します。残ってほしい選手には、そこで条件を出してください。条件を出さず、どの球団も手を挙げなければ、自由契約になります。</p>
    ${list.map(({ c, p }) => `<div class="prow" style="flex-wrap:wrap">${faceOf(p)}<div class="grow"><b>${esc(fullName(p))}</b> <span class="muted small">${posOf(p)} ${p.age}歳</span>${c.status === 'left' ? ` <span class="fa-mark">FA権・${w.offseason!.faInfo?.[p.id]?.rank ?? ''}</span>` : c.status === 'retired' ? ' <span class="muted">引退（コーチの候補に入りました）</span>' : ' <span class="lose">自由契約</span>'}
      <div class="abil">${abilityLine(p)}</div><div class="small muted">${seasonLine(w, p)}</div><div class="small">今 ${moneyLabel(c.current)}　希望 <b>${moneyLabel(c.wish)}</b></div></div>
      ${c.status === 'left' ? `<div class="ct-acts">${canAdvise(w, p) ? `<button class="sub" data-advise="${p.id}">引退を勧める（${chanceWord(adviseChance(w, p))}）</button>` : ''}<button class="sub" data-release="${p.id}">自由契約</button></div>` : ''}</div>`).join('')}`, { open: true, note: `${list.filter((x) => x.c.status === 'left').length}人` });
}

/** 一括提示の欄 */
function bulkCard(w: World): string {
  const list = bulkTargets(w, bulkFa);
  const now = list.reduce((s, c) => s + c.current, 0);
  const next = list.reduce((s, c) => s + bulkAmount(c, bulkCut), 0);
  const out = Object.values(w.offseason!.contracts).filter((c) => c.status === 'pending').length - list.length;
  return `<div class="card mk-bulk"><b>まとめて提示</b>
    <div class="row" style="margin-top:6px"><label class="small">年俸 <select id="ct-cut">${BULK_CUTS.map((c) => `<option value="${c}" ${c === bulkCut ? 'selected' : ''}>${c ? `希望額から−${Math.round(c * 100)}%` : '希望額どおり'}</option>`).join('')}</select></label>
      <label class="small"><input type="checkbox" id="ct-fa" ${bulkFa ? 'checked' : ''}> FA権を持つ選手も含める</label></div>
    <p class="small">対象 <b>${list.length}人</b>　年俸の合計 ${moneyLabel(now)} → <b>${moneyLabel(next)}</b></p>
    <p class="muted small">減額の限度より下には下げません。${out ? `FA権を持つ選手や、あと1回断られると退団する選手（${out}人）は外しています。` : ''}</p>
    <button id="ct-all" style="width:100%" ${list.length ? '' : 'disabled'}>${list.length}人にまとめて提示する</button></div>`;
}

function seasonLine(w: World, p: Player): string {
  const s = w.season.stats.first[p.id];
  if (!s) return '一軍出場なし';
  return lineOf(p, s) || (p.mainPos === 'P' ? '一軍登板なし' : '一軍出場なし');
}

/** 二軍の成績（一軍の出番が少ない選手だけ） */
function farmLine(w: World, p: Player): string {
  const s = w.season.stats.farm[p.id];
  const t = s && usage(w, p) < 0.5 ? lineOf(p, s) : '';
  return t ? `<br>二軍 ${t}` : '';
}

function lineOf(p: Player, s: PlayerSeason): string {
  if (p.mainPos === 'P') {
    const t = s.pitch;
    if (!t.g) return '';
    return `${t.g}登板 ${t.w}勝${t.l}敗 ${t.sv}S ${holdPoints(t)}HP 防${era(t).toFixed(2)}`;
  }
  const b = s.bat;
  return b.pa ? `${b.g}試合 ${rate3(avg(b))} ${b.hr}本 ${b.rbi}点 OPS${rate3(ops(b))}` : '';
}

/** 育成契約の何年目を終えたか（期限を終えた選手は目立たせる） */
function ikuseiNote(w: World, p: Player): string {
  if (p.contract !== 'ikusei') return '';
  if (ikuseiDue(w, p)) return ` <span class="lose small"><b>育成の${IKUSEI_YEARS}年が終了</b></span>`;
  const n = ikuseiYears(w, p);
  return ` <span class="muted small">育成${n + 1}年目へ（最長${IKUSEI_YEARS}年）</span>`;
}

const chanceWord = (c: number) => (c >= 0.7 ? '高い' : c >= 0.4 ? '五分' : c > 0 ? '低い' : 'ない');

const posOf = (p: Player) => (p.mainPos === 'P' ? ROLE_LABEL[p.role!] : POS_LABEL[p.mainPos]);

/** 今年のホームゲームの合計と、チケットの値段の設定 */
function gateSection(w: World): string {
  const g = w.season.gate?.[w.userTeamId];
  const prices = w.ticketPrices ?? defaultPrices();
  const editable = canChangePrices(w);
  const fans = fansOf(w, w.userTeamId);
  return `
    ${fold('gate', `ファンと観客（${w.season.year}年）`, `
      <div>ファン：コア層 <b>${fans.core.toLocaleString()}人</b>・ライト層 <b>${fans.light.toLocaleString()}人</b></div>
      ${g ? `<div>ホームゲーム ${g.games}試合・平均観客 <b>${Math.round(g.attendance / g.games).toLocaleString()}人</b></div>
      <div>入場料 ${moneyLabel(g.ticket)}・グッズ飲食 ${moneyLabel(g.goods)}・試合運営 −${moneyLabel(g.cost)}（純損益 ${moneyLabel(g.ticket + g.goods - g.cost)}）</div>
      <table class="box" style="margin-top:6px"><tr><th class="tl">席種</th><th>座席数</th><th>平均の入り</th></tr>
      ${seatsOf(w, w.userTeamId).map((x) => `<tr><td class="tl">${x.name}</td><td>${x.capacity.toLocaleString()}</td><td>${Math.round(g.seats[x.key] / g.games).toLocaleString()}（${Math.round((g.seats[x.key] / g.games / x.capacity) * 100)}%）</td></tr>`).join('')}</table>` : '<div class="muted">まだホームゲームがありません。</div>'}
    `, { cls: 'small' })}
    <h2 id="ot-ticket">チケットの値段</h2>
    <div class="card small">
      <p class="muted">値段を変えられるのは<b>年に1回、シーズンが始まる前だけ</b>です。値上げすると売上は増えますが、ライト層が来なくなり、数年後のコア層とグッズ収入が減ることがあります。</p>
      <table class="box"><tr><th class="tl">席種</th><th>値段（円）</th></tr>
      ${SEATS.map((x) => `<tr><td class="tl">${x.name}</td><td>${editable ? `${moneyInput(`data-price="${x.key}"`, prices[x.key], '6.5em')}` : `${prices[x.key].toLocaleString()}`}</td></tr>`).join('')}</table>
      ${editable ? '<button id="price-save" style="margin-top:6px">この値段に決める</button>' : '<p class="muted">シーズン中なので変えられません。</p>'}
    </div>${offTodoBar(w, 'ticket')}`;
}

const signed = (v: number) => (v === 0 ? '<span class="muted">-</span>' : `<span class="${v < 0 ? 'lose' : v > 0 ? 'win' : 'muted'}">${v > 0 ? '+' : ''}${moneyShort(v)}</span>`);

/** 月ごとの収支（今年） */
function monthSection(w: World): string {
  const ms = Object.entries(w.season.months ?? {}).map(([m, x]) => ({ m: Number(m), ...x })).sort((a, b) => a.m - b.m);
  if (!ms.length) return '';
  const name = (m: number) => (m === BEFORE_OPENING ? '開幕前' : m === OFF_SEASON ? '年度末' : `${m}月`);
  const row = (label: string, x: { game: number; salary: number; other: number }) => `<tr><td class="tl">${label}</td><td>${signed(x.game)}</td><td>${signed(x.salary)}</td><td>${signed(x.other)}</td><td><b>${signed(x.game + x.salary + x.other)}</b></td></tr>`;
  const total = ms.reduce((a, x) => ({ game: a.game + x.game, salary: a.salary + x.salary, other: a.other + x.other }), { game: 0, salary: 0, other: 0 });
  return fold('months', `${w.season.year}年 月ごとの収支`, `<table class="box">
    <tr><th class="tl">月</th><th>試合</th><th>年俸</th><th>そのほか</th><th>合計</th></tr>
    ${ms.map((x) => row(name(x.m), x)).join('')}${row('計', total)}</table>
    <p class="muted small">年俸は「何月分」の月に入れています。</p>`, { note: `計 ${signed(total.game + total.salary + total.other)}` });
}

let allGames = false;
/** 試合ごとの精算（今年。新しい順） */
function gameMoneySection(w: World): string {
  const list = (w.season.gameMoney ?? []).slice().reverse();
  if (!list.length) return '';
  const shown = allGames ? list : list.slice(0, 10);
  const last = list[0];
  return fold('games', `試合ごとの精算`, `<table class="box gm-table">
    <tr><th class="tl">試合</th><th>入場料</th><th>グッズ</th><th>運営</th><th>損益</th></tr>
    ${shown.map((g) => `<tr><td class="tl">${Number(g.date.slice(5, 7))}/${Number(g.date.slice(8))} <span class="muted small">${g.home ? '本' : 'ビ'}${g.post ? '・PS' : ''}</span> ${esc(w.teams.find((t) => t.id === g.opponentId)?.shortName ?? '')}</td>
      <td>${g.home ? moneyShort(g.ticket) : '-'}</td><td>${moneyShort(g.goods)}</td><td>${g.home ? `−${moneyShort(g.cost)}` : '-'}</td><td><b>${signed(g.ticket + g.goods - g.cost)}</b></td></tr>`).join('')}</table>
    <p class="muted small">本＝ホーム、ビ＝ビジター（応援に来たファンのグッズ収入だけ）、PS＝ポストシーズン。グッズはホームでは飲食を含みます。イベント試合の費用は、運営に入れています。</p>
    ${list.length > 10 ? `<button class="sub" id="gm-all" style="width:100%">${allGames ? '最近の10試合だけ見る' : `すべて見る（${list.length}試合）`}</button>` : ''}`, { note: `直近 ${signed(last.ticket + last.goods - last.cost)}` });
}

export function renderMoneyTab(w: World): string {
  const f = w.finance;
  if (!f) return '<div class="card"><p class="muted">お金の記録がありません。</p></div>';
  const years = [...new Set(f.ledger.map((x) => x.year))].sort((a, b) => b - a);
  return `${supportCard(w, true)}
    <div class="card">
      <div class="row" style="justify-content:space-between"><span>残高</span><b class="big">${moneyLabel(f.balance)}</b></div>
      <table class="box" style="margin-top:6px">
        <tr><td class="tl">これから入る見込みの収入</td><td class="win">+${moneyLabel(expectedIncome(w))}</td></tr>
        <tr><td class="tl">選手の年俸${w.offseason ? '' : '（まだ払っていない月の分）'}</td><td class="lose">−${moneyLabel(w.offseason ? payroll(w) : remainingPayroll(w))}</td></tr>
        ${pendingIncentives(w, w.userTeamId) ? `<tr><td class="tl">出来高払い（達成した場合）</td><td class="lose">−${moneyLabel(pendingIncentives(w, w.userTeamId))}</td></tr>` : ''}
        ${annualCosts(w).map((x) => `<tr><td class="tl">${x.label}</td><td class="lose">−${moneyLabel(x.amount)}</td></tr>`).join('')}
      </table>
      <div class="row" style="justify-content:space-between;margin-top:6px"><span>使える資金</span><b class="${availableFunds(w) < 0 ? 'lose' : ''}">${moneyLabel(availableFunds(w))}</b></div>
      <p class="muted small">使える資金は、残高に見込みの収入を足し、これから払う年俸と費用を引いた額です（残高は超えません）。見込みの収入は、残りの試合の収支を控えめに見た額と、放映権・スポンサーなどの収入です（内訳は「営業」）。<b>選手の年俸は4〜10月分の7回に分けて</b>、その月の末日に払います（4月分は4月30日）。コーチ・スカウトの年俸と、球場・施設の費用は年度を締めるときに、契約金・工事費・キャンプの費用はそのときに払います。</p>
    </div>
    ${monthSection(w)}
    ${gameMoneySection(w)}
    ${gateSection(w)}
    ${years.map((y) => {
      const items = f.ledger.filter((x) => x.year === y);
      const sum = items.reduce((s, x) => s + x.amount, 0);
      return fold(`ledger${y}`, `${y}年の収支（${moneyLabel(sum)}）`, `<table class="box">
        ${items.map((x) => `<tr><td class="tl small">${esc(x.label)}</td><td class="${x.amount < 0 ? 'lose' : 'win'}" style="text-align:right;white-space:nowrap">${x.amount >= 0 ? '+' : ''}${moneyLabel(x.amount)}</td></tr>`).join('')}
      </table>`);
    }).join('')}`;
}

export function renderContractTab(w: World): string {
  const off = w.offseason;
  if (!off) {
    return `<div class="card"><p>契約更改は、ドラフト会議の後に「メイン」で年度を締めてから行います。</p>
      <p class="muted small">今の年俸総額：${moneyLabel(payroll(w))}</p></div>`;
  }
  const funds = availableFunds(w);
  if (off.phase === 'draft') return '<div class="card"><p>球団設立の年は、まずドラフト会議を行います。そのあと、ここで戦力の整理をします（設立したばかりなので契約更改はありません）。</p></div>';
  if (off.phase === 'contracts') {
    const talks = Object.values(off.contracts);
    const pending = talks.filter((c) => c.status === 'pending');
    const rows = talks
      .filter((c) => !c.auto)
      .map((c) => ({ c, p: w.players.find((x) => x.id === c.playerId)! }));
    const goers = talks.filter((c) => c.auto).map((c) => ({ c, p: w.players.find((x) => x.id === c.playerId)! }));
    const O = ownSort(w);
    type Row = (typeof rows)[number];
    // どの順番でも、まだ決まっていない選手を上に出す
    const by = (f: Cmp<Row>): Cmp<Row> => then<Row>((a, b) => Number(a.c.status !== 'pending' && a.c.status !== 'option') - Number(b.c.status !== 'pending' && b.c.status !== 'option'), f);
    const own = (f: Cmp<Player>) => by((a, b) => f(a.p, b.p));
    const order = sorter<Row>('contracts', [
      ['wish', '希望額の高い順', by((a, b) => b.c.wish - a.c.wish)], ['raise', '昇給の大きい順', by((a, b) => b.c.wish - b.c.current - (a.c.wish - a.c.current))], ['cut', '減額の大きい順', by((a, b) => a.c.wish - a.c.current - (b.c.wish - b.c.current))],
      ['pay', '今の年俸の高い順', by((a, b) => b.c.current - a.c.current)], ['form', '今年の活躍順', own(O.form)], ['idle', '出番の少ない順', own(O.idle)],
      ['strong', '総合の高い順', own(O.strong)], ['weak', '総合の低い順', own(O.weak)], ['pot', '将来性の高い順', own(O.pot)], ['old', '年齢の高い順', own(O.old)], ['young', '若い順', own(O.young)], ['pos', 'ポジション順', own(O.pos)],
      ['soon', 'FA権が近い選手から', by((a, b) => Number(b.c.status === 'option' || faNext(b.p)) - Number(a.c.status === 'option' || faNext(a.p)) || b.c.wish - a.c.wish)],
      ['fa', 'FA権のある選手から', by((a, b) => Number(!!off.faInfo?.[b.p.id]) - Number(!!off.faInfo?.[a.p.id]) || b.c.wish - a.c.wish)],
    ]);    return `${offBar(w)}
      <div class="card">
        <p><b>契約更改</b>　残り${pending.length}人 / ${rows.filter((x) => x.c.status !== 'option').length}人</p>
        <p class="small">使える資金：<b>${moneyLabel(funds)}</b></p>
        <p class="muted small">一軍の出番が少ない選手は、大きな昇給を求めず、提示も受けやすくなります。希望額より低い提示は断られることがあります。<b>交渉力</b>は、プロの年数と主力だった年の数で決まり、強い選手ほど高く求め、安い提示を受けません。断られるたびに愛着が下がり、<b>${CONTRACT.maxRefusals}回断られると退団</b>（自由契約）します。減額は1億円以下で25%、1億円超で40%までです。</p>
        <p class="muted small">${faRuleNote(w)}</p>
        <p class="muted small">どの並べ方でも、まだ決まっていない選手が上に出ます。</p>
        <button id="ct-done" style="width:100%" ${pending.length || openAsks(w).length ? 'disabled' : ''}>契約更改を終える</button>
      </div>
      ${abroadCards(w)}${supportCard(w)}${autumnCard(w)}${pending.length ? bulkCard(w) : ''}
      ${goersCard(w, goers)}
      ${order.html}<div class="card">${order.sort(rows).map(({ c, p }) => {
        const live = c.status === 'pending' || c.status === 'option';
        const val = offers.get(p.id) ?? c.wish;
        const status = c.kept ? '<span class="muted">延長は断られました（今の契約のまま）</span>' : c.status === 'agreed' ? `<span class="win">合意 ${moneyLabel(c.salary!)}${dealLeft(w, p) > 1 ? `・${p.deal!.until}年まで` : ''}</span>` : c.status === 'released' ? '<span class="lose">自由契約</span>' : c.status === 'retired' ? '<span class="muted">引退（コーチの候補に入りました）</span>' : c.status === 'left' ? `<span class="lose">${off.faInfo?.[p.id] ? 'FA宣言' : '決裂・退団'}</span>` : c.refused ? `<span class="lose">保留（${c.refused}回）</span>` : '';
        return `<div class="prow" style="flex-wrap:wrap">
          ${faceOf(p)}<div class="grow"><b>${esc(fullName(p))}</b>${p.foreign ? ' <span class="fgn">助</span>' : ''} <span class="muted small">${posOf(p)} ${p.age}歳</span>${off.faInfo?.[p.id] ? ` <span class="fa-mark">FA権・${off.faInfo[p.id].rank}</span>` : faSoonMark(p)}${c.status === 'option' ? ' <span class="muted small">来年まで契約中</span>' : ''} ${status}
            <div class="abil">${abilityLine(p)} <span class="ab1">将来性${rankBadge(potentialOverall(p))}</span></div>
            <div class="small muted">${w.season.year}年 ${seasonLine(w, p)}${farmLine(w, p)}</div>
            <div class="small">今 ${moneyLabel(c.current)} → 希望 <b>${moneyLabel(c.wish)}</b>${usage(w, p) < 0.1 ? ' <span class="muted">一軍の出番が少ない</span>' : ''}</div>${live ? talkTraits(w, p) : ''}</div>
          ${live ? `<div class="row" style="width:100%;gap:4px;margin-top:4px">
            ${moneyStepper(`data-offer="${p.id}"`, val, minOffer(c.current), MAX_OFFER)}
            <div class="small ct-note" data-offer-note="${p.id}">${offerNote(c, val)}</div>
            <button class="sub" data-adj="${p.id}" data-rate="-0.1">-10%</button>
            <button class="sub" data-adj="${p.id}" data-rate="0">希望額</button>
            <button data-send="${p.id}">${c.status === 'option' ? '延長を提案' : '提示'}</button>${off.faInfo?.[p.id] ? `<button class="sub" data-fa-let="${p.id}">宣言を認める</button>` : ''}
          </div>${p.deal || c.status === 'option' ? '' : `<div class="row ct-sub">${p.contract === 'roster' && !p.foreign && !off.faInfo?.[p.id] ? `<button class="sub" data-ikusei="${p.id}">育成契約を提示（受ける見込み：${chanceWord(ikuseiChance(w, p))}）</button>` : ''}<button class="sub" data-release="${p.id}">自由契約</button></div>`}${canAdvise(w, p) ? `<div class="row ct-sub"><button class="sub" data-advise="${p.id}">引退を勧める（受ける見込み：${chanceWord(adviseChance(w, p))}）</button></div>` : ''}${off.faInfo?.[p.id] ? `<div style="width:100%">${wishHtml(w, p.id)}<div class="ng-box">${termsInputs(w, p.id, false)}${outlookHtml(w, p.id, val)}<div class="muted small">FA権を持つ選手は、複数年や一軍確約を付けると残りやすくなります。</div></div></div>` : p.foreign ? '' : yearsBox(w, p, c)}` : ''}
        </div>`;
      }).join('')}</div>`;
  }
  if (off.phase === 'fa') return '<div class="card"><p>契約更改は終わりました。今は<b>FA交渉</b>の期間です。</p><button id="rs-market" style="width:100%">FA交渉へ</button></div>';
  if (off.phase === 'active') return renderMarketPhase(w);
  if (off.phase === 'roster') {
    const mine = w.players.filter((p) => p.teamId === w.userTeamId && !p.retired);
    const cnt = userRosterCount(w);
    const short = openingShortfall(w);
    const draftees = new Set((w.draft?.picks ?? []).filter((x) => x.teamId === w.userTeamId).map((x) => x.playerId));
    const signed = new Set(w.tryout?.signed ?? []);
    const due = dueIkusei(w, w.userTeamId);
    const row = (p: Player) => `<div class="prow" style="flex-wrap:wrap">${faceOf(p)}<div class="grow"><b>${esc(fullName(p))}</b>${p.foreign ? ' <span class="fgn">助</span>' : ''}${draftees.has(p.id) ? ' <span class="chip" style="background:var(--line)">新人</span>' : ''}${signed.has(p.id) ? ' <span class="chip" style="background:var(--line)">今オフ獲得</span>' : ''} <span class="muted small">${posOf(p)} ${p.age}歳 年俸${moneyLabel(p.salary)}${dealLabel(w, p) ? `・${dealLabel(w, p)}` : ''}</span>${ikuseiNote(w, p)}<div class="abil">${abilityLine(p)} <span class="ab1">将来性${rankBadge(potentialOverall(p))}</span></div><div class="small muted">${seasonLine(w, p)}${farmLine(w, p)}</div></div>
      <div class="ct-acts">${lockedReason(w, p) ? `${p.contract === 'ikusei' ? `<button class="sub" data-promote="${p.id}">支配下へ</button>` : ''}<span class="muted small keep-note">来年の契約更改まで手放せません</span>` : signed.has(p.id) ? `<button class="sub" data-release="${p.id}">自由契約</button>` : `${p.contract === 'ikusei' ? `<button class="sub" data-promote="${p.id}">支配下へ</button>` : `<button class="sub" data-ikusei="${p.id}">育成へ</button>`}
      <button class="sub" data-release="${p.id}">自由契約</button>`}</div></div>`;
    const O = ownSort(w);
    const order = sorter<Player>('roster', [
      ['weak', '総合の低い順', O.weak], ['strong', '総合の高い順', O.strong], ['lowPot', '将来性の低い順', O.lowPot], ['pot', '将来性の高い順', O.pot], ['idle', '出番の少ない順', O.idle], ['form', '今年の活躍順', O.form],
      ['heavy', '力のわりに年俸が高い順', O.heavy], ['pay', '年俸の高い順', O.pay], ['old', '年齢の高い順', O.old], ['young', '若い順', O.young], ['pos', 'ポジション順', O.pos],
    ]);
    const sorted = order.sort;
    return `${offBar(w)}${deadlineNotice(w)}
      <div class="card">
        <p><b>戦力の整理</b>　支配下 <b class="${cnt.roster > ROSTER_LIMIT ? 'lose' : ''}">${cnt.roster}</b>/${ROSTER_LIMIT}人・育成 ${cnt.ikusei}人</p>
        <p class="muted small">支配下を${ROSTER_LIMIT}人以内にし、開幕に必要な人数がそろうと、次（キャンプ）へ進めます。自由契約にした選手は退団します。</p>
        <p class="muted small">選手の扱いにファンは敏感です。1年に${FAN_PENALTY.freeReleases}人を超える自由契約、在籍の長い選手や愛着の強い選手の自由契約、若手の育成落ちは、コア層のファンが離れる原因になります。</p>
        ${reputationNote(w)}
        ${w.offseason?.fanLoss?.length ? `<p class="small lose">離れたコア層：${w.offseason.fanLoss.reduce((s2, x) => s2 + x.lost, 0).toLocaleString()}人</p>` : ''}
        <button id="rs-done" ${cnt.roster > ROSTER_LIMIT ? 'disabled' : ''}>戦力の整理を終える</button>
      </div>
      ${short.length ? `<div class="card"><p class="small lose">開幕に必要な人数が足りません：${short.map((x) => `${x.label} ${x.have}/${x.need}人`).join('、')}</p><button class="sub" id="rs-market" style="width:100%">自由契約交渉へ</button></div>` : ''}
      ${due.length ? `<div class="card"><p class="small lose"><b>育成契約の${IKUSEI_YEARS}年を終えた選手が${due.length}人います</b></p><p class="small">${due.map((p) => esc(fullName(p))).join('、')}を、支配下にするか自由契約にするまで、次へ進めません。支配下に空きがなければ、先に枠を空けてください。</p></div>` : ''}
      ${order.html}<h2>支配下</h2><div class="card">${sorted(mine.filter((p) => p.contract === 'roster')).map(row).join('')}</div>
      <h2>育成</h2><div class="card">${sorted(mine.filter((p) => p.contract === 'ikusei')).map(row).join('') || '<p class="muted small">いません</p>'}</div>`;
  }
  return '<div class="card"><p>契約更改と戦力の整理は終わりました。「メイン」でキャンプ地を選んで、翌年の開幕へ進みます。</p></div>';
}

export function bindContractTab(el: HTMLElement, w: World): void {
  if (w.offseason?.phase === 'active') return bindMarketPhase(el, w);
  bindSupport(el, w);
  bindAutumn(el, w);
  bindAbroad(el, w);
  const on = (sel: string, ev: string, fn: (x: HTMLElement) => void) => el.querySelectorAll<HTMLElement>(sel).forEach((x) => x.addEventListener(ev, () => fn(x)));
  bindMoneyInputs(el);
  bindTerms(el, w);
  bindOffBar(el, w);
  on('[data-offer]', 'input', (x) => { const id = Number(x.dataset.offer); const v = readMoney((x as HTMLInputElement).value); offers.set(id, v); updateOutlook(el, w, id); const note = el.querySelector(`[data-offer-note="${id}"]`); if (note) note.innerHTML = offerNote(w.offseason!.contracts[id], v); });
  on('[data-adj]', 'click', (b) => {
    const id = Number(b.dataset.adj);
    const c = w.offseason!.contracts[id];
    const rate = Number(b.dataset.rate);
    const cur = offers.get(id) ?? c.wish;
    const v = rate === 0 ? c.wish : Math.max(minOffer(c.current), Math.round((cur * (1 + rate)) / 10) * 10);
    // 画面全体は描き直さず、欄の数字だけを変える
    const input = el.querySelector<HTMLInputElement>(`[data-offer="${id}"]`)!;
    input.value = v.toLocaleString('ja-JP');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  on('[data-send]', 'click', (b) => {
    const id = Number(b.dataset.send);
    const input = el.querySelector<HTMLInputElement>(`[data-offer="${id}"]`);
    const amount = readMoney(input?.value);
    const p = w.players.find((x) => x.id === id)!;
    const right = !!w.offseason!.faInfo?.[id];
    const talk = w.offseason!.contracts[id];
    const { years, firstTeam, incentive } = draftOf(w, id);
    const extra = right ? { years, bonus: 0, firstTeam, ...(incentive ? { incentive: { ...incentive } } : {}) } : extraTerms(w, p, talk);
    if (extra && extra.years > 1 && !confirm(`${fullName(p)}に、年俸${moneyLabel(amount)}・${extra.years}年契約${extra.firstTeam ? '・一軍確約' : ''}を提示しますか？\n期間中は年俸が変わりません。途中で自由契約にすると、残りの年俸を払います。`)) return;
    const r = makeOffer(w, id, amount, extra);
    if ('error' in r) alert(r.error);
    else if (r.result === 'agreed') alert(`${fullName(p)}と${moneyLabel(w.offseason!.contracts[id].salary!)}${extra && extra.years > 1 ? `・${extra.years}年契約` : ''}で合意しました`);
    else if (talk.kept) alert(`${fullName(p)}は、今は延長を望んでいません（今の契約はそのまま続きます）`);
    else if (r.result === 'refused') alert(`${fullName(p)}は納得しませんでした（保留）`);
    else alert(w.offseason!.faInfo?.[id] ? `${fullName(p)}はFAを宣言しました` : `${fullName(p)}との交渉は決裂し、退団しました`);
    app.refresh();
  });
  bindYears(el, w, (id, v) => offers.set(id, v), () => app.refresh());
  on('#ct-cut', 'change', (x) => { bulkCut = Number((x as HTMLSelectElement).value); app.refresh(); });
  on('#ct-fa', 'change', (x) => { bulkFa = (x as HTMLInputElement).checked; app.refresh(); });
  on('#ct-all', 'click', () => {
    const list = bulkTargets(w, bulkFa);
    if (!confirm(`${list.length}人に、${bulkCut ? `希望額から−${Math.round(bulkCut * 100)}%` : '希望額どおり'}でまとめて提示しますか？${bulkCut ? '\n断られると愛着が下がります。' : ''}`)) return;
    const res = bulkOffer(w, bulkCut, bulkFa);
    const nm = (ids: number[]) => ids.slice(0, 10).map((id) => fullName(w.players.find((p) => p.id === id)!)).join('、') + (ids.length > 10 ? ' ほか' : '');
    app.refresh();
    alert(`合意 ${res.agreed.length}人・保留 ${res.refused.length}人${res.refused.length ? `\n保留：${nm(res.refused)}` : ''}${res.error ? `\n\n提示できなかった選手がいます：${res.error}` : ''}`);
  });
  on('[data-fa-let]', 'click', (b) => {
    const id = Number(b.dataset.faLet);
    if (!confirm(`${fullName(w.players.find((x) => x.id === id)!)}のFA宣言を認めますか？（このあとのFAで、残留の条件は出せます）`)) return;
    const why = letDeclareFa(w, id);
    if (why) alert(why);
    app.refresh();
  });
  on('#ct-done', 'click', () => {
    if (!autumnSkipOk(w)) return;
    const why = finishContracts(w);
    if (why) alert(why);
    app.refresh();
    showAutumn(w);
  });
  on('[data-release]', 'click', (b) => {
    const p = w.players.find((x) => x.id === Number(b.dataset.release))!;
    const cost = releaseCost(w, p);
    if (!confirm(`${fullName(p)}を自由契約にしますか？（退団します）${cost ? `\n${p.deal ? '契約が残っているので、残りの年俸' : '獲ったばかりなので、1年分の年俸'} ${moneyLabel(cost)}を今払います。` : ''}`)) return;
    const why = releasePlayer(w, p.id);
    if (why) alert(why);
    app.refresh();
  });
  on('[data-advise]', 'click', (b) => {
    const p = w.players.find((x) => x.id === Number(b.dataset.advise))!;
    if (!confirm(`${fullName(p)}（${p.age}歳）に引退を勧めますか？（受ける見込み：${chanceWord(adviseChance(w, p))}）\n受ければこの冬に引退し、すぐにコーチの候補に入ります。断られると愛着が下がり、この冬はもう勧められません。`)) return;
    const done = w.offseason?.done?.includes('coach');
    const r = adviseRetire(w, p.id);
    alert('error' in r ? r.error : r.result === 'retired' ? `${fullName(p)}は勧めを受けて、引退を決めました。「球団」のコーチの候補に入っています${done ? '。コーチの準備の「完了」を外したので、もう一度確かめてください' : ''}` : `${fullName(p)}は「まだやれます」と、現役を続ける考えです（愛着が下がりました）`);
    app.refresh();
  });
  on('[data-promote]', 'click', (b) => {
    const why = promoteIkusei(w, Number(b.dataset.promote));
    if (why) alert(why);
    app.refresh();
  });
  on('[data-ikusei]', 'click', (b) => {
    const p = w.players.find((x) => x.id === Number(b.dataset.ikusei))!;
    if (!confirm(`${fullName(p)}に育成契約を提示しますか？（受ける見込み：${chanceWord(ikuseiChance(w, p))}）\n断られると、退団（自由契約）します。プロ年数の浅い選手ほど、育成落ちでファンが離れます。育成契約は最長${IKUSEI_YEARS}年です。`)) return;
    const r = offerIkusei(w, p.id);
    alert('error' in r ? r.error : r.result === 'agreed' ? `${fullName(p)}は育成契約を受けました` : `${fullName(p)}は育成契約を断り、退団しました`);
    app.refresh();
  });
  on('#rs-market', 'click', () => { openReinforceTab('market'); app.refresh(); });
  on('#rs-done', 'click', () => {
    const n = waitingTalks(w).length;
    if (n && !confirm(`回答待ちの交渉が${n}件あります。ここで終えると、すべて打ち切りになります。終えますか？`)) return;
    const why = finishRoster(w);
    if (why) alert(why);
    else {
      app.screen = 'home';
    }
    app.refresh();
  });
}

export function bindMoneyTab(el: HTMLElement, w: World): void {
  bindSupport(el, w);
  bindMoneyInputs(el);
  el.querySelector('#gm-all')?.addEventListener('click', () => { allGames = !allGames; app.refresh(); });
  el.querySelector('#price-save')?.addEventListener('click', () => {
    if (!canChangePrices(w)) return alert('シーズン中は値段を変えられません');
    const next = { ...(w.ticketPrices ?? defaultPrices()) };
    for (const x of el.querySelectorAll<HTMLInputElement>('[data-price]')) {
      const v = Math.round(readMoney(x.value) / 100) * 100;
      if (!Number.isFinite(v) || v < 500) return alert('値段は500円以上にしてください');
      next[x.dataset.price as SeatKey] = v;
    }
    if (!confirm('この値段に決めますか？（シーズンが始まると、その年は変えられません）')) return;
    w.ticketPrices = next;
    alert('チケットの値段を決めました');
    app.refresh();
  });
}
