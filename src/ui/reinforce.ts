// 補強の画面：ドラフト候補（シーズン中の視察とドラフト会議）、助っ人外国人、スカウト配置
import { reputationNote } from './reputation';
import { faceOf } from './face';
import { MAX_IKUSEI_PICKS, MAX_REGULAR_PICKS, SCOUT_VISITS_PER_MONTH } from '../config/draft';
import { regionOf } from '../core/scouts';
import { extraVisits } from '../core/facilities';
import {
  available, isAcademy, beginRound1, currentTeam, drawLottery, ensureDraftCandidates, passRound1, scoutReport, submitRound1, widthFactor, takeDraftEvents, userPass, userPick,
  visitedThisMonth, visitsLeftThisMonth, visitsOpen,
} from '../core/draft';
import type { World } from '../core/season/types';
import { fullName, POS_LABEL, ROLE_LABEL } from '../core/labels';
import type { DraftState } from '../core/season/types';
import type { Player } from '../core/types';
import { app } from './app';
import { bindScoutTab, renderScoutTab } from './scouting';
import { bindMarketPhase, renderMarketPhase } from './fa';
import { bindFreeTab, renderFreeTab } from './freeAgents';
import { bindForeignTab, renderForeignTab } from './foreign';
import { candidateAbilities, SEEN_NOTE, visitNote } from './report';
import { visitAndShow } from './visitResult';
import { bindTradeTab, renderTradeTab } from './trade';
import { briefingHtml, showBriefing } from './briefing';
import { rosterSummary } from './rosterSummary';
import { draftShowing, runDraftShow } from './draftShow';
import { boardHtml, boardRounds, resultCells, roundName } from './draftBoard';
import { fold } from './fold';
import { LEAGUE_NAMES } from '../config/league';
import { priorityLeague } from '../core/draft';
import { syncFirstYear } from '../core/offseason/offseason';
import { bindContractTab, renderContractTab } from './contracts';
import { seenSort, then, type Cmp, type SeenRow } from '../core/playerSort';
import { abilityItems, sorter } from './sortBar';
import { availableFunds } from '../core/finance';
import { moneyLabel } from './money';
import { esc } from './common';

const CAREER_LABEL = { highSchool: '高校', college: '大学', industrial: '社会人' } as const;

let career: 'all' | 'highSchool' | 'college' | 'industrial' = 'all';
let pos: 'all' | 'P' | 'C' | 'IF' | 'OF' = 'all';
let shown = 40;
/** 指名ボードで見ている巡（なければ、いちばん新しい巡） */
let boardAt: string | null = null;
/** 補強ポイントを開いているか */
let briefOpen = true;
let tab: 'draft' | 'market' | 'contract' | 'trade' | 'foreign' | 'scout' = 'draft';

/** ほかの画面から、開くタブを指定する */
export function openReinforceTab(t: typeof tab): void {
  tab = t;
}

function candidateRow(w: World, d: DraftState, p: Player, canPick: boolean): string {
  const posL = p.mainPos === 'P' ? ROLE_LABEL[p.role!] : POS_LABEL[p.mainPos];
  return `<div class="prow">
    ${faceOf(p)}<div class="grow">
      <div><b>${esc(fullName(p))}</b> <span class="muted small">${posL}｜${CAREER_LABEL[p.career]} ${p.age}歳｜${esc(p.birthPref)}${w.club?.scouts?.[regionOf(p.birthPref)] ? '（担当あり）' : ''}</span>${isAcademy(w, d, p.id) ? ' <span class="ac-mark">アカデミー出身</span>' : ''}</div>
      <div class="abil">${candidateAbilities(w, d, p)}</div>
      <div class="muted small">${visitNote(w, d, p.id)}</div>
    </div>
    <div style="display:flex;flex-direction:column;gap:4px">
      ${d.phase === 'scouting' ? `<button class="sub" data-visit="${p.id}" ${visitsLeftThisMonth(w) <= 0 || visitedThisMonth(w, p.id) ? 'disabled' : ''}>${visitedThisMonth(w, p.id) ? '視察済' : '視察'}</button>` : ''}
      ${canPick ? `<button data-pick="${p.id}">指名</button>` : ''}
    </div>
  </div>`;
}

export function renderReinforce(el: HTMLElement): void {
  const w = app.world!;
  // FAと自由契約は、その時期だけ独立したイベントとして出す
  const phase = w.offseason?.phase;
  const market = phase === 'fa' ? 'FA交渉' : phase === 'roster' ? '自由契約交渉' : null;
  if (tab === 'market' && !market) tab = 'contract';
  const items: [typeof tab, string][] = [['draft', 'ドラフト'], ...(market ? [['market', market] as [typeof tab, string]] : []), ['contract', w.offseason?.phase === 'active' ? '現役ドラフト' : w.offseason?.phase === 'roster' ? '戦力の整理' : '契約更改'], ['trade', 'トレード'], ['foreign', '助っ人外国人'], ['scout', 'スカウト配置']];
  const tabs = `<h1>補強</h1>
    <div class="teamtabs tabs-wrap" style="margin-bottom:10px">${items.map(([k, l]) => `<button class="${tab === k ? '' : 'sub'}" data-tab="${k}">${l}${(k === 'market' || (k === 'contract' && phase !== 'fa')) && w.offseason && w.offseason.phase !== 'camp' ? '<span class="nav-dot" style="top:2px;right:2px"></span>' : ''}${k === 'draft' && visitsOpen(w) ? `<span class="nav-count tab-count" aria-label="視察 残り${visitsOpen(w)}回">${visitsOpen(w)}</span>` : ''}${k === 'trade' && w.trade?.offers.length ? '<span class="nav-dot" style="top:2px;right:2px"></span>' : ''}</button>`).join('')}</div>
    ${rosterSummary(w)}`;
  const bindTabs = () => el.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab as typeof tab; app.refresh(); }));
  if (tab === 'market') {
    el.innerHTML = tabs + (phase === 'fa' ? renderMarketPhase(w) : renderFreeTab(w));
    bindTabs();
    if (phase === 'fa') bindMarketPhase(el, w);
    else bindFreeTab(el, w);
    return;
  }
  if (tab === 'contract') {
    el.innerHTML = tabs + renderContractTab(w);
    bindTabs();
    bindContractTab(el, w);
    return;
  }
  if (tab === 'scout') {
    el.innerHTML = tabs + renderScoutTab(w);
    bindTabs();
    bindScoutTab(el, w);
    return;
  }
  if (tab === 'trade') {
    el.innerHTML = tabs + renderTradeTab(w);
    bindTabs();
    bindTradeTab(el, w);
    return;
  }
  if (tab === 'foreign') {
    el.innerHTML = tabs + renderForeignTab(w);
    bindTabs();
    bindForeignTab(el, w);
    return;
  }
  renderDraft(el, w, tabs);
}

function renderDraft(el: HTMLElement, w: World, tabs: string): void {
  syncFirstYear(w);
  const d = ensureDraftCandidates(w);
  const me = w.userTeamId;
  const myTurn = (d.phase === 'round1' && d.round1Pending.includes(me) && !d.lottery) || ((d.phase === 'regular' || d.phase === 'ikusei') && currentTeam(d) === me);
  const mine = d.picks.filter((x) => x.teamId === me);

  // ---- 状況の説明 ----
  let status = '';
  if (d.phase === 'scouting') {
    const ready = !!w.season.postseason?.finished || !!d.firstYear;
    status = `<p>候補を見比べ、気になる選手を<b>視察</b>すると、4つの能力のうち1〜3個の幅が少し狭まります（どれが見えるかは、行ってみるまでわかりません）。視察は<b>1か月に${SCOUT_VISITS_PER_MONTH + extraVisits(w)}回まで</b>、同じ選手は同じ月に1回までです（今月の残り${visitsLeftThisMonth(w)}回）。</p>
      ${ready ? '<button id="dr-begin" style="width:100%">ドラフト会議を始める（1位指名へ）</button>' : '<p class="muted small">ドラフト会議はポストシーズンの後に行います。</p>'}`;
  } else if (d.phase === 'round1') {
    const lost = mine.length === 0 && d.log.length > 0;
    status = d.lottery
      ? '<p><b>1位指名</b>：競合しました。くじを引いてください。</p><button id="dr-lottery" style="width:100%">くじを引く</button>'
      : mine.some((x) => x.round === 1)
        ? '<p><b>1位指名</b>：交渉権を獲得しました。ほかの球団の外れ1位を待っています。</p>'
        : `<p><b>1位指名</b>：${lost ? '<span class="lose">抽選に外れました。</span>もう一度、' : ''}入札する選手の「指名」を押してください。全球団が同時に入札し、重なればくじ引きです。</p><button class="sub" id="dr-pass1" style="width:100%">1位指名を見送る</button>`;
  } else if (d.phase === 'regular' || d.phase === 'ikusei') {
    const ik = d.phase === 'ikusei';
    const count = mine.filter((x) => x.ikusei === ik).length;
    status = `<p><b>${ik ? `育成ドラフト ${d.round}巡目` : `${d.round}位指名`}</b>　自球団の番です（${ik ? '育成' : '支配下'} ${count}/${ik ? MAX_IKUSEI_PICKS : MAX_REGULAR_PICKS}人）。</p>
      <button class="sub" id="dr-pass" style="width:100%">${ik ? '育成の指名を終える' : '支配下の指名を終える（育成ドラフトへ）'}</button>`;
  } else {
    status = `<p><b>ドラフト会議が終わりました。</b>${mine.some((x) => x.refused) ? '入団を拒否された選手がいます（契約金は戻りました）。ほかの' : ''}指名した選手は入団しました。${d.firstYear ? '次は「メイン」から戦力の整理とキャンプへ進みます。' : '次は「メイン」で年度を締めます。'}</p>
      <button id="dr-home" style="width:100%">メインへ</button>`;
  }

  if (w.finance && d.phase !== 'done') status += `<p class="muted small">使える資金：${moneyLabel(availableFunds(w))}（契約金は指名のときに払います）</p>`;
  if (!d.firstYear) status += reputationNote(w);

  // ---- 自球団の指名 ----
  const pickedList = mine.length
    ? `<h2>自球団の指名</h2><div class="card"><table class="box"><tr><th class="tl">順位</th><th class="tl">選手</th><th>契約金</th><th>年俸</th></tr>
      ${mine.map((x) => {
        const p = d.candidates.find((c) => c.id === x.playerId) ?? w.players.find((c) => c.id === x.playerId)!;
        const posL = p.mainPos === 'P' ? ROLE_LABEL[p.role!] : POS_LABEL[p.mainPos];
        return `<tr><td class="tl">${x.ikusei ? '育成' : ''}${x.round}位</td><td class="tl">${esc(fullName(p))} <span class="muted small">${posL}・${CAREER_LABEL[p.career]}</span>${x.refused ? ' <b class="lose small">入団拒否</b>' : ''}</td><td>${x.bonus.toLocaleString()}万</td><td>${x.salary.toLocaleString()}万</td></tr>`;
      }).join('')}</table>
      <p class="muted small">契約金の合計 ${mine.filter((x) => !x.refused).reduce((s, x) => s + x.bonus, 0).toLocaleString()}万円（指名のときに残高から払いました）</p></div>`
    : '';

  // ---- 候補一覧 ----
  let list = d.phase === 'done' ? [] : available(d);
  list = list.filter((p) => {
    if (career !== 'all' && p.career !== career) return false;
    if (pos === 'all') return true;
    const g = p.mainPos === 'P' ? 'P' : p.mainPos === 'C' ? 'C' : p.mainPos === 'OF' ? 'OF' : 'IF';
    return g === pos;
  });
  // 画面のランクの幅で並べる。同じなら、もう一方（将来性か即戦力）の高い順、最後は若い順
  const by = (...f: Cmp<SeenRow>[]) => then<SeenRow>(...f, seenSort.pot, seenSort.young);
  const visits = (r: SeenRow) => d.scout[r.p.id]?.visits ?? 0;
  const order = sorter<SeenRow>('draft', [
    ['pot', '将来性の高い順', by(seenSort.pot)], ['now', '即戦力の高い順', by(seenSort.now)], ['young', '若い順', by(seenSort.young)], ['visit', '視察した選手から', by((a, b) => visits(b) - visits(a))], ['pos', 'ポジション順', by(seenSort.pos)],
    ...abilityItems<SeenRow>((k) => by(seenSort.ability(k)), pos === 'all' ? 'all' : pos === 'P' ? 'P' : 'F'),
  ]);
  list = order.sort(list.map((p) => ({ p, rep: scoutReport(d, p, widthFactor(w, p)) }))).map((r) => r.p);
  const seg = <T extends string>(name: string, cur: T, items: [T, string][]) =>
    `<div class="seg">${items.map(([k, l]) => `<button class="${cur === k ? 'on' : ''}" data-${name}="${k}">${l}</button>`).join('')}</div>`;

  // ---- 指名ボード（巡ごとに、全球団の指名） ----
  const rounds = boardRounds(d);
  const at = rounds.find((x) => roundName(x) === boardAt) ?? rounds.at(-1)!;
  const board = d.phase === 'scouting' ? '' : fold(d.phase === 'done' ? 'boardDone' : 'boardNow', '指名ボード', `<label class="sort-bar small"><span>見る巡</span><select id="dr-round">${rounds.map((x) => `<option ${x === at ? 'selected' : ''}>${roundName(x)}</option>`).join('')}</select></label>
    ${boardHtml(w, at, resultCells(w, at))}
    ${d.phase === 'round1' ? '' : `<p class="muted small">左上から右へ、指名する順に並んでいます（数字が順番。1位は全球団が同時に入札するので、2位の順で並べています）。${d.firstYear ? '最初の年は新球団が最初で、ほかはくじで決めました。' : `2位は下位の球団から、両リーグ交互に指名します（今年は${LEAGUE_NAMES[priorityLeague(d)]}が先）。`}巡ごとに、順番が逆になります。</p>`}`, { open: d.phase === 'done', note: `${roundName(at)}・全球団の指名` })
    + `${d.log.length ? fold('draftLog', '指名の経過', `<div class="small">${d.log.map((l) => `<div>${esc(l)}</div>`).join('')}</div>`, { note: `${d.log.length}件` }) : ''}`;
  el.innerHTML = `
    ${tabs}
    <h2>${d.year}年 ドラフト会議${d.firstYear ? '（球団設立の年）' : ''}</h2>
    <div class="card">${status}</div>
    ${d.phase !== 'done' ? `<details class="card" id="bf" ${briefOpen ? 'open' : ''}><summary><b>補強ポイント（スカウト部長の報告）</b></summary>${briefingHtml(w, d, { visit: d.phase === 'scouting', pick: myTurn })}</details>` : ''}
    ${pickedList}
    ${board}
    ${d.phase !== 'done' ? `
    <h2>候補（${list.length}人）</h2>
    <p class="muted small">能力はスカウト報告の幅です（本当の値はこの幅の中）。${d.phase === 'scouting' ? `今月の視察 残り${visitsLeftThisMonth(w)}回。` : ''}${SEEN_NOTE}</p>
    ${seg('career', career, [['all', '全員'], ['highSchool', '高校'], ['college', '大学'], ['industrial', '社会人']])}
    ${seg('pos', pos, [['all', '全員'], ['P', '投手'], ['C', '捕手'], ['IF', '内野'], ['OF', '外野']])}
    ${order.html}
    <div class="card">${list.slice(0, shown).map((p) => candidateRow(w, d, p, myTurn)).join('') || '<p class="muted">該当する候補はいません</p>'}
      ${list.length > shown ? `<button class="sub" id="dr-more" style="width:100%;margin-top:8px">もっと見る（残り${list.length - shown}人）</button>` : ''}</div>` : ''}
  `;

  const on = (sel: string, fn: (b: HTMLElement) => void) => el.querySelectorAll<HTMLElement>(sel).forEach((b) => b.addEventListener('click', () => fn(b)));
  on('#dr-begin', () => showBriefing(w, d, () => { beginRound1(w); app.refresh(); }));
  el.querySelector<HTMLDetailsElement>('#bf')?.addEventListener('toggle', (e) => { briefOpen = (e.target as HTMLDetailsElement).open; });
  on('#dr-pass', () => {
    if (!confirm(d.phase === 'ikusei' ? '育成の指名を終えますか？' : '支配下の指名を終えますか？（育成ドラフトに進みます）')) return;
    userPass(w);
    app.refresh();
  });
  on('#dr-pass1', () => {
    if (!confirm('1位指名を見送りますか？（2位以降の指名には参加できます）')) return;
    const why = passRound1(w);
    if (why) alert(why);
    app.refresh();
  });
  on('#dr-home', () => { app.screen = 'home'; app.refresh(); });
  on('[data-tab]', (b) => { tab = b.dataset.tab as typeof tab; app.refresh(); });
  on('#dr-more', () => { shown += 40; app.refresh(); });
  on('[data-visit]', (b) => visitAndShow(w, Number(b.dataset.visit)));
  el.querySelector('#dr-round')?.addEventListener('change', (e) => { const v = (e.target as HTMLSelectElement).value; boardAt = v === roundName(rounds.at(-1)!) ? null : v; app.refresh(); });
  on('[data-pick]', (b) => {
    const id = Number(b.dataset.pick);
    const p = d.candidates.find((c) => c.id === id)!;
    if (!confirm(`${fullName(p)}を指名しますか？`)) return;
    const why = d.phase === 'round1' ? submitRound1(w, id) : userPick(w, id);
    if (why) alert(why);
    app.refresh();
  });
  on('[data-career]', (b) => { career = b.dataset.career as typeof career; shown = 40; app.refresh(); });
  // 入札の発表とくじの演出
  const startShow = () => {
    if (draftShowing()) return;
    const evs = takeDraftEvents(w);
    if (evs.length || d.lottery) {
      void runDraftShow(w, evs, d.lottery, (i) => {
        const why = drawLottery(w, i);
        if (why) alert(why);
        app.refresh();
      }, () => app.refresh());
    }
  };
  on('#dr-lottery', startShow);
  startShow();
  on('[data-pos]', (b) => { pos = b.dataset.pos as typeof pos; shown = 40; app.refresh(); });
}
