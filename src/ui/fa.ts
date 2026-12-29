// 補強の画面の「契約更改」のタブのうち、FAと現役ドラフトの段階
import { ownSort, seenSort, then, type Cmp, type SeenRow } from '../core/playerSort';
import { abilityItems, sorter, type SortItem } from './sortBar';
import { fitHtml } from './playerPage';
import { bindMoneyInputs } from './moneyInput';
import { bindOffBar, bindTalks, offBar, talkHtml, waryNote } from './negotiation';
import { runMarketShow, takeMarketEvents } from './marketShow';
import { showSkipSummary } from './skipSummary';
import { sendBulk, waitingTalks } from '../core/negotiation';
import { BULK_CUTS } from '../config/freeAgents';
import { Rng } from '../core/rng';
import { endSkip, startSkip } from '../core/skipSummary';
import { faceOf } from './face';
import { ACTIVE_LIST_MAX, ACTIVE_LIST_MIN, ACTIVE_MAX_SALARY } from '../config/activeDraft';
import { FA_MAX_SIGN, FA_PROTECT } from '../config/fa';
import { activeCandidates, activeChoices, pickActive, submitActiveList, toggleActiveList, votesFor } from '../core/activeDraft';
import { compensation, protectCandidates, receiveCompensation, submitProtect, toggleProtect, unoffered, unprotected } from '../core/fa';
import { availableFunds } from '../core/finance';
import { fullName, POS_LABEL, ROLE_LABEL } from '../core/labels';
import { answerFa, autoActive, finishActive, finishFa, voteActiveDraft } from '../core/offseason/offseason';
import { overall, potentialOverall } from '../core/ratings';
import type { World } from '../core/season/types';
import { rivalReport } from '../core/trade';
import type { Player } from '../core/types';
import { app } from './app';
import { esc, rankBadge, teamChip } from './common';
import { moneyLabel } from './money';
import { reportAbilities } from './report';

const posOf = (p: Player) => (p.mainPos === 'P' ? ROLE_LABEL[p.role!] : POS_LABEL[p.mainPos]);
const pById = (w: World, id: number) => w.players.find((p) => p.id === id)!;
const teamOf = (w: World, id: number | null) => w.teams.find((t) => t.id === id);
const head = (p: Player) => `<b>${esc(fullName(p))}</b> <span class="muted small">${posOf(p)}｜${p.age}歳｜年俸${moneyLabel(p.salary)}</span>`;
/** 自球団の選手は本当の総合、他球団の選手は報告の幅 */
const ability = (w: World, p: Player) => (p.teamId === w.userTeamId
  ? `<div class="small">総合 <b>${Math.round(overall(p))}</b>　将来性 ${rankBadge(potentialOverall(p))}</div>`
  : `<div class="abil">${reportAbilities(rivalReport(w, p))}</div>`);
/** 他球団の選手は、本当の能力ではなく画面のランクの幅で並べる */
const rowsOf = (w: World, ps: Player[]): SeenRow[] => ps.map((p) => ({ p, rep: rivalReport(w, p) }));
const seenItems = (): SortItem<SeenRow>[] => {
  const by = (f: Cmp<SeenRow>) => then<SeenRow>(f, seenSort.now);
  return [['now', '即戦力の高い順', seenSort.now], ['pot', '将来性の高い順', seenSort.pot], ['young', '若い順', by(seenSort.young)], ['cheap', '年俸の安い順', by(seenSort.cheap)], ['pay', '年俸の高い順', by(seenSort.pay)], ['pos', 'ポジション順', by(seenSort.pos)], ...abilityItems<SeenRow>((k) => by(seenSort.ability(k)))];
};
/** 他球団の選手の一覧（並べ替えの欄つき） */
const seenList = (w: World, screen: string) => { const s = sorter(screen, seenItems()); return { html: s.html, sort: (ps: Player[]) => s.sort(rowsOf(w, ps)).map((r) => r.p) }; };
const logCard = (title: string, log: string[]) => (log.length ? `<h2>${title}</h2><div class="card small">${log.map((l) => `<div>${esc(l)}</div>`).join('')}</div>` : '');

/** 一覧の絞り込み（全員・自球団・他球団）と、まとめて出す残留の条件 */
let faFilter: 'all' | 'mine' | 'other' = 'all';
let stayCut = 0;
let stayYears = true;

/** 自球団の、まだ条件を出していない選手に、残留の条件をまとめて出す */
function stayCard(w: World): string {
  const ids = unoffered(w);
  const own = w.offseason!.fa!.list.filter((x) => w.offseason!.faInfo![x.playerId].from === w.userTeamId);
  if (!own.length) return '';
  return `<div class="card"><p><b>自球団の選手</b>　${own.length}人（条件を出していない選手 <b class="${ids.length ? 'lose' : ''}">${ids.length}人</b>）</p>
    <p class="muted small">条件を出さず、どの球団も手を挙げなければ、自由契約になります。1人ずつ条件を変えるときは、下の一覧から出します。</p>
    ${ids.length ? `<div class="row"><label class="small">年俸 <select id="fa-cut">${BULK_CUTS.map((c) => `<option value="${c}" ${stayCut === c ? 'selected' : ''}>${c ? `希望額から−${Math.round(c * 100)}%` : '希望額どおり'}</option>`).join('')}</select></label>
      <label class="small">年数 <select id="fa-years"><option value="1" ${stayYears ? 'selected' : ''}>選手の希望どおり</option><option value="" ${stayYears ? '' : 'selected'}>1年</option></select></label></div>
    <button class="sub" id="fa-stay" style="width:100%;margin-top:6px">${ids.length}人にまとめて残留の条件を出す</button>` : ''}</div>`;
}

function faView(w: World): string {
  const off = w.offseason!;
  const fa = off.fa!;
  if (fa.phase === 'bid') {
    type Row = SeenRow & { x: (typeof fa.list)[number] };
    // どの順番でも、まだ決まっていない選手を上に出す
    const by = (...f: Cmp<Row>[]) => then<Row>((a, b) => Number(a.x.status !== 'open') - Number(b.x.status !== 'open'), ...f, seenSort.now);
    const order = sorter<Row>('fa', [
      ['rank', 'FAランク順', by((a, b) => off.faInfo![a.p.id].rank.localeCompare(off.faInfo![b.p.id].rank))], ['now', '即戦力の高い順', by(seenSort.now)], ['pot', '将来性の高い順', by(seenSort.pot)], ['young', '若い順', by(seenSort.young)],
      ['cheap', '年俸の安い順', by(seenSort.cheap)], ['pay', '年俸の高い順', by(seenSort.pay)], ['mine', '自球団の選手から', by((a, b) => Number(off.faInfo![b.p.id].from === w.userTeamId) - Number(off.faInfo![a.p.id].from === w.userTeamId))], ['pos', 'ポジション順', by(seenSort.pos)],
      ...abilityItems<Row>((k) => by(seenSort.ability(k))),
    ]);
    const rows: Row[] = fa.list.map((x) => { const p = pById(w, x.playerId); return { x, p, rep: rivalReport(w, p) }; });
    const mineOf = (r: Row) => off.faInfo![r.p.id].from === w.userTeamId;
    const shown = rows.filter((r) => faFilter === 'all' || (faFilter === 'mine') === mineOf(r));
    return `<div class="mk-title"><span>ストーブリーグ</span><b>FA交渉</b></div>${offBar(w)}${waryNote(w)}<div class="card">
        <p>FAの選手 ${fa.list.length}人（まだ決まっていない選手 ${fa.list.filter((x) => x.status === 'open').length}人）</p>
        <p class="small">獲りたい選手に条件を出すと、5〜9日後に回答が届きます。<b>1週間進む</b>ごとに、ほかの選手の行き先も決まっていきます。他球団の選手と交渉できるのは<b>${FA_MAX_SIGN}人まで</b>です。自球団から宣言した選手にも、残留の条件を出せます。</p>
        <p class="muted small">合意できる条件でも、元の球団への思い・地元・チームの強さで、ほかの球団を選ぶことがあります。Aランク・Bランクの選手を獲ると、元の球団に補償（金銭、またはプロテクト${FA_PROTECT}人の外から1人＋金銭）が必要です。相手の希望は、スカウトルームとデータ分析室のレベルが高いほど、くわしくわかります。</p>
        <p class="small">使える資金：<b>${moneyLabel(availableFunds(w))}</b></p>
        <button class="sub" id="fa-go" style="width:100%">FAを終える（残りの日を進める）</button>
      </div>
      ${stayCard(w)}
      <div class="seg">${([['all', '全員'], ['mine', '自球団'], ['other', '他球団']] as const).map(([k, l]) => `<button data-fa-f="${k}" class="${faFilter === k ? 'on' : ''}">${l}（${rows.filter((r) => k === 'all' || (k === 'mine') === mineOf(r)).length}）</button>`).join('')}</div>
      ${order.html}<div class="card">${order.sort(shown).map(({ x }) => {
        const p = pById(w, x.playerId);
        const info = off.faInfo![p.id];
        const [money, plus] = compensation(info);
        const done = x.status !== 'open';
        return `<div class="prow ng-row" style="${done ? 'opacity:.6' : ''}">${faceOf(p)}<div class="grow">
            <div>${head(p)}</div><div class="small">${teamChip(teamOf(w, info.from))} <b>${info.rank}ランク</b>${info.rank === 'C' ? '（補償なし）' : `（補償 ${moneyLabel(money)}、または選手1人＋${moneyLabel(plus)}）`}</div>
            ${ability(w, p)}${info.from === w.userTeamId ? '' : fitHtml(w, p)}
            ${done ? `<div class="small">→ ${x.to == null ? '自由契約' : x.to === info.from ? '残留' : `${teamChip(teamOf(w, x.to))}へ`}</div>` : talkHtml(w, p.id, false)}</div></div>`;
      }).join('') || '<p class="muted">あてはまる選手はいません。</p>'}</div>
      ${logCard('ここまでの動き', fa.log)}`;
  }
  const lost = fa.due.filter((d) => d.from === w.userTeamId);
  const gained = fa.due.filter((d) => d.to === w.userTeamId);
  const protect = new Set(fa.protect ?? []);
  const comp = seenList(w, 'comp');
  const O = ownSort(w);
  const prot = sorter<Player>('protect', [['value', '価値の高い順', () => 0], ['strong', '総合の高い順', O.strong], ['weak', '総合の低い順', O.weak], ['pot', '将来性の高い順', O.pot], ['young', '若い順', O.young], ['pay', '年俸の高い順', O.pay], ['form', '今年の活躍順', O.form], ['pos', 'ポジション順', O.pos]]);
  return `<div class="mk-title"><span>ストーブリーグ</span><b>FA交渉の結果</b></div>${offBar(w)}<div class="card">
      ${fa.phase === 'done' ? '<button id="fa-next" style="width:100%">次へ（現役ドラフト）</button>' : '<p class="small">補償を決めると、次へ進めます。</p>'}</div>
    ${lost.map((d) => {
      const [money, plus] = compensation(off.faInfo![d.playerId]);
      return `<h2>${esc(fullName(pById(w, d.playerId)))}の補償</h2><div class="card">
        <p class="small">${teamChip(teamOf(w, d.to))} から受け取る補償を選んでください。</p>
        <button data-fa-money="${d.playerId}" style="width:100%">金銭だけ（${moneyLabel(money)}）</button>
        <p class="small" style="margin-top:8px">または、プロテクトされていない選手を1人＋${moneyLabel(plus)}</p>
        ${comp.html}${comp.sort(unprotected(w, d.to)).map((p) => `<div class="prow">${faceOf(p)}<div class="grow">${head(p)}${ability(w, p)}</div><button class="sub" data-fa-take="${p.id}" data-fa-for="${d.playerId}">選ぶ</button></div>`).join('')}</div>`;
    }).join('')}
    ${gained.length ? `<h2>プロテクトする選手（${protect.size}/${Math.min(FA_PROTECT, protectCandidates(w).length)}人）</h2><div class="card">
      <p class="small">${gained.map((d) => esc(fullName(pById(w, d.playerId)))).join('、')}の補償として、チェックのない選手から1人取られることがあります。よければこのまま決めてください。</p>
      <button id="fa-protect" style="width:100%">このプロテクトに決める</button>
      <div style="margin-top:8px">${prot.html}</div>${prot.sort(protectCandidates(w)).map((p) => `<label class="prow"><input type="checkbox" class="tr-pick" data-fa-prot="${p.id}" ${protect.has(p.id) ? 'checked' : ''}>${faceOf(p)}<div class="grow">${head(p)}${ability(w, p)}</div></label>`).join('')}</div>` : ''}
    ${logCard('移籍と残留', fa.log)}`;
}

function activeView(w: World): string {
  const a = w.offseason!.active!;
  const me = w.userTeamId;
  if (a.phase === 'list') {
    const mine = new Set(a.lists[me]);
    const O = ownSort(w);
    // どの順番でも、出すと決めた選手を上に出す
    const by = (f: Cmp<Player>) => then<Player>((x, y) => Number(mine.has(y.id)) - Number(mine.has(x.id)), f);
    const order = sorter<Player>('active', [['strong', '総合の高い順', by(O.strong)], ['weak', '総合の低い順', by(O.weak)], ['idle', '出番の少ない順', by(O.idle)], ['lowPot', '将来性の低い順', by(O.lowPot)], ['pay', '年俸の高い順', by(O.pay)], ['old', '年齢の高い順', by(O.old)], ['pos', 'ポジション順', by(O.pos)]]);
    const cands = order.sort(activeCandidates(w, me));
    return `<div class="card">
        <p><b>現役ドラフト</b>　出す選手を選んでください（${mine.size}人）</p>
        <p class="small">出番の少ない選手に、新しい球団でのチャンスを作る仕組みです。各球団が${ACTIVE_LIST_MIN}〜${ACTIVE_LIST_MAX}人を出し、<b>必ず1人を獲って、1人が出ます</b>。</p>
        <p class="muted small">助っ人、年俸${moneyLabel(ACTIVE_MAX_SALARY)}以上の選手、新人、FA権を持つ選手、この冬に移籍した選手は対象外です。</p>
        <div class="row"><button id="ad-list">この選手を出す</button><button class="sub" id="ad-auto">すべておまかせ</button></div>
      </div>
      ${order.html}<div class="card">${cands.map((p) => `<label class="prow"><input type="checkbox" class="tr-pick" data-ad-list="${p.id}" ${mine.has(p.id) ? 'checked' : ''}>${faceOf(p)}<div class="grow">${head(p)}${ability(w, p)}</div></label>`).join('')}</div>`;
  }
  const row = (p: Player, attr: string, label: string) => `<div class="prow">${faceOf(p)}<div class="grow">${head(p)} ${teamChip(teamOf(w, p.teamId))}${ability(w, p)}</div><button data-${attr}="${p.id}">${label}</button></div>`;
  if (a.phase === 'vote') {
    return `<div class="card"><p><b>現役ドラフト</b>　いちばん欲しい選手に投票してください</p>
        <p class="small">出した選手が票を多く集めた球団から、指名できます。次は、選手を取られた球団の番です。</p></div>
      ${seenList(w, 'vote').html}
      ${w.teams.filter((t) => t.id !== me).map((t) => `<div class="card">${seenList(w, 'vote').sort(a.lists[t.id].map((id) => pById(w, id))).map((p) => row(p, 'ad-vote', '投票')).join('')}</div>`).join('')}`;
  }
  const log = a.picks.map((x) => `${teamOf(w, x.teamId)!.shortName}：${fullName(pById(w, x.playerId))}（${teamOf(w, x.from)!.shortName}から）`);
  if (a.phase === 'pick') {
    const pickList = seenList(w, 'vote');
    return `<div class="card"><p><b>現役ドラフト</b>　自球団の番です。獲る選手を指名してください</p><p class="small">自球団が集めた票：${votesFor(a, me)}票</p></div>
      ${pickList.html}<div class="card">${pickList.sort(activeChoices(w)).map((p) => row(p, 'ad-pick', '指名')).join('')}</div>${logCard('指名の経過', log)}`;
  }
  return `<div class="card"><p><b>現役ドラフトの結果</b></p><button id="ad-next" style="width:100%">次へ（戦力の整理）</button></div>${logCard('指名の結果', log)}`;
}

export const renderMarketPhase = (w: World): string => (w.offseason!.phase === 'fa' ? faView(w) : activeView(w));

export function bindMarketPhase(el: HTMLElement, w: World): void {
  const on = (sel: string, ev: string, fn: (b: HTMLElement) => void) => el.querySelectorAll<HTMLElement>(sel).forEach((b) => b.addEventListener(ev, () => fn(b)));
  /** 理由があれば出して、描き直す */
  const done = (why: string | null, top = false) => {
    if (why) alert(why);
    app.refresh();
    if (top && !why) window.scrollTo(0, 0);
  };
  const name = (id: number) => fullName(pById(w, id));
  bindMoneyInputs(el);
  bindTalks(el, w);
  bindOffBar(el, w);
  on('#fa-go', 'click', () => {
    const n = waitingTalks(w).length;
    const no = unoffered(w);
    if (!confirm(`FAの期間を最後（12月5日）まで進めますか？${no.length ? `\n自球団の${no.slice(0, 5).map(name).join('、')}${no.length > 5 ? ` ほか${no.length - 5}人` : ''}に、まだ残留の条件を出していません。ほかの球団へ移るか、自由契約になります。` : ''}${n ? `\n待っている${n}件の回答も届きます。まとまらなかった選手には、もう条件を出せません。` : ''}`)) return;
    const start = startSkip(w);
    answerFa(w);
    const events = takeMarketEvents(w);
    const sum = endSkip(w, start);
    done(null, true);
    void runMarketShow(w, events).then(() => showSkipSummary(sum));
  });
  on('[data-fa-f]', 'click', (b) => { faFilter = b.dataset.faF as typeof faFilter; app.refresh(); });
  on('#fa-cut', 'change', (x) => { stayCut = Number((x as HTMLSelectElement).value); });
  on('#fa-years', 'change', (x) => { stayYears = !!(x as HTMLSelectElement).value; });
  on('#fa-stay', 'click', () => {
    const ids = unoffered(w);
    if (!confirm(`${ids.length}人に、${stayCut ? `希望額から−${Math.round(stayCut * 100)}%` : '希望額どおり'}・${stayYears ? '選手の希望の年数' : '1年契約'}で、残留の条件を出しますか？${stayYears ? '\n年数の間は年俸が変わらず、途中で自由契約にすると残りの年俸を払います。' : ''}`)) return;
    const rng = new Rng(0);
    rng.state = w.rngState;
    const r = sendBulk(w, rng, ids, stayCut, false, stayYears);
    w.rngState = rng.state;
    done(r.errors.length ? `${r.sent}人に条件を出しました。出せなかった選手：\n${r.errors.slice(0, 6).join('\n')}` : null);
  });
  on('[data-fa-money]', 'click', (b) => { if (confirm('補償を金銭だけにしますか？')) done(receiveCompensation(w, Number(b.dataset.faMoney), null)); });
  on('[data-fa-take]', 'click', (b) => { if (confirm(`人的補償で${name(Number(b.dataset.faTake))}を獲得しますか？`)) done(receiveCompensation(w, Number(b.dataset.faFor), Number(b.dataset.faTake))); });
  on('[data-fa-prot]', 'change', (b) => done(toggleProtect(w, Number(b.dataset.faProt))));
  on('#fa-protect', 'click', () => done(submitProtect(w), true));
  on('#fa-next', 'click', () => done(finishFa(w), true));
  on('[data-ad-list]', 'change', (b) => done(toggleActiveList(w, Number(b.dataset.adList))));
  on('#ad-list', 'click', () => done(submitActiveList(w), true));
  on('#ad-auto', 'click', () => { if (confirm('出す選手・投票・指名を、すべておまかせにしますか？')) { autoActive(w); done(null, true); } });
  on('[data-ad-vote]', 'click', (b) => { if (confirm(`${name(Number(b.dataset.adVote))}に投票しますか？`)) done(voteActiveDraft(w, Number(b.dataset.adVote)), true); });
  on('[data-ad-pick]', 'click', (b) => { if (confirm(`${name(Number(b.dataset.adPick))}を指名しますか？`)) done(pickActive(w, Number(b.dataset.adPick)), true); });
  on('#ad-next', 'click', () => done(finishActive(w), true));
}
