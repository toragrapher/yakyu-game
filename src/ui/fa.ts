// 補強の画面の「契約更改」のタブのうち、FAと現役ドラフトの段階
import { faceOf } from './face';
import { ACTIVE_LIST_MAX, ACTIVE_LIST_MIN, ACTIVE_MAX_SALARY } from '../config/activeDraft';
import { FA_MAX_SIGN, FA_MIN_RATIO, FA_PROTECT } from '../config/fa';
import { activeCandidates, activeChoices, pickActive, submitActiveList, toggleActiveList, votesFor } from '../core/activeDraft';
import { compensation, protectCandidates, receiveCompensation, setFaOffer, submitProtect, toggleProtect, unprotected } from '../core/fa';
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
const logCard = (title: string, log: string[]) => (log.length ? `<h2>${title}</h2><div class="card small">${log.map((l) => `<div>${esc(l)}</div>`).join('')}</div>` : '');

/** 入力中の年俸 */
const drafts = new Map<number, number>();

function faView(w: World): string {
  const off = w.offseason!;
  const fa = off.fa!;
  if (fa.phase === 'bid') {
    return `<div class="card">
        <p><b>FA</b>　宣言した選手 ${fa.list.length}人</p>
        <p class="small">獲りたい選手に年俸を提示し、最後に「回答を受ける」を押すと、全員の行き先が決まります。他球団の選手に提示できるのは<b>${FA_MAX_SIGN}人まで</b>です。自球団から宣言した選手にも、残留の条件を出せます。</p>
        <p class="muted small">選手は、金額のほかに、元の球団への思い・地元・チームの強さも考えます。Aランク・Bランクの選手を獲ると、元の球団に補償（金銭、またはプロテクト${FA_PROTECT}人の外から1人＋金銭）が必要です。</p>
        <p class="small">使える資金：<b>${moneyLabel(availableFunds(w))}</b></p>
        <div class="row"><button id="fa-go">回答を受ける</button></div>
      </div>
      <div class="card">${fa.list.map((x) => {
        const p = pById(w, x.playerId);
        const info = off.faInfo![p.id];
        const offer = fa.offers[p.id];
        const [money, plus] = compensation(info);
        return `<div class="prow" style="flex-wrap:wrap">${faceOf(p)}<div class="grow">
            <div>${head(p)}</div><div class="small">${teamChip(teamOf(w, info.from))} <b>${info.rank}ランク</b>${info.rank === 'C' ? '（補償なし）' : `（補償 ${moneyLabel(money)}、または選手1人＋${moneyLabel(plus)}）`}</div>
            ${ability(w, p)}
            <div class="small">希望 <b>${moneyLabel(x.wish)}</b>${offer ? `　<span class="win">提示中 ${moneyLabel(offer)}</span>` : ''}</div></div>
          <div class="row" style="width:100%;gap:4px;margin-top:4px">
            <input type="number" inputmode="numeric" data-fa-in="${p.id}" value="${drafts.get(p.id) ?? offer ?? x.wish}" min="${Math.ceil(x.wish * FA_MIN_RATIO)}" step="100" style="width:7em">万円
            <button data-fa-offer="${p.id}">${offer ? '変える' : '提示'}</button>${offer ? `<button class="sub" data-fa-cancel="${p.id}">取り消す</button>` : ''}
          </div></div>`;
      }).join('') || '<p class="muted">今年、宣言した選手はいません。</p>'}</div>`;
  }
  const lost = fa.due.filter((d) => d.from === w.userTeamId);
  const gained = fa.due.filter((d) => d.to === w.userTeamId);
  const protect = new Set(fa.protect ?? []);
  return `<div class="card"><p><b>FAの結果</b></p>
      ${fa.phase === 'done' ? '<button id="fa-next" style="width:100%">次へ（現役ドラフト）</button>' : '<p class="small">補償を決めると、次へ進めます。</p>'}</div>
    ${lost.map((d) => {
      const [money, plus] = compensation(off.faInfo![d.playerId]);
      return `<h2>${esc(fullName(pById(w, d.playerId)))}の補償</h2><div class="card">
        <p class="small">${teamChip(teamOf(w, d.to))} から受け取る補償を選んでください。</p>
        <button data-fa-money="${d.playerId}" style="width:100%">金銭だけ（${moneyLabel(money)}）</button>
        <p class="small" style="margin-top:8px">または、プロテクトされていない選手を1人＋${moneyLabel(plus)}</p>
        ${unprotected(w, d.to).map((p) => `<div class="prow">${faceOf(p)}<div class="grow">${head(p)}${ability(w, p)}</div><button class="sub" data-fa-take="${p.id}" data-fa-for="${d.playerId}">選ぶ</button></div>`).join('')}</div>`;
    }).join('')}
    ${gained.length ? `<h2>プロテクトする選手（${protect.size}/${Math.min(FA_PROTECT, protectCandidates(w).length)}人）</h2><div class="card">
      <p class="small">${gained.map((d) => esc(fullName(pById(w, d.playerId)))).join('、')}の補償として、チェックのない選手から1人取られることがあります。よければこのまま決めてください。</p>
      <button id="fa-protect" style="width:100%">このプロテクトに決める</button>
      ${protectCandidates(w).map((p) => `<label class="prow"><input type="checkbox" class="tr-pick" data-fa-prot="${p.id}" ${protect.has(p.id) ? 'checked' : ''}>${faceOf(p)}<div class="grow">${head(p)}${ability(w, p)}</div></label>`).join('')}</div>` : ''}
    ${logCard('移籍と残留', fa.log)}`;
}

function activeView(w: World): string {
  const a = w.offseason!.active!;
  const me = w.userTeamId;
  if (a.phase === 'list') {
    const mine = new Set(a.lists[me]);
    const cands = activeCandidates(w, me).sort((x, y) => Number(mine.has(y.id)) - Number(mine.has(x.id)) || overall(y) - overall(x));
    return `<div class="card">
        <p><b>現役ドラフト</b>　出す選手を選んでください（${mine.size}人）</p>
        <p class="small">出番の少ない選手に、新しい球団でのチャンスを作る仕組みです。各球団が${ACTIVE_LIST_MIN}〜${ACTIVE_LIST_MAX}人を出し、<b>必ず1人を獲って、1人が出ます</b>。</p>
        <p class="muted small">助っ人、年俸${moneyLabel(ACTIVE_MAX_SALARY)}以上の選手、新人、FA権を持つ選手、この冬に移籍した選手は対象外です。</p>
        <div class="row"><button id="ad-list">この選手を出す</button><button class="sub" id="ad-auto">すべておまかせ</button></div>
      </div>
      <div class="card">${cands.map((p) => `<label class="prow"><input type="checkbox" class="tr-pick" data-ad-list="${p.id}" ${mine.has(p.id) ? 'checked' : ''}>${faceOf(p)}<div class="grow">${head(p)}${ability(w, p)}</div></label>`).join('')}</div>`;
  }
  const row = (p: Player, attr: string, label: string) => `<div class="prow">${faceOf(p)}<div class="grow">${head(p)} ${teamChip(teamOf(w, p.teamId))}${ability(w, p)}</div><button data-${attr}="${p.id}">${label}</button></div>`;
  if (a.phase === 'vote') {
    return `<div class="card"><p><b>現役ドラフト</b>　いちばん欲しい選手に投票してください</p>
        <p class="small">出した選手が票を多く集めた球団から、指名できます。次は、選手を取られた球団の番です。</p></div>
      ${w.teams.filter((t) => t.id !== me).map((t) => `<div class="card">${a.lists[t.id].map((id) => row(pById(w, id), 'ad-vote', '投票')).join('')}</div>`).join('')}`;
  }
  const log = a.picks.map((x) => `${teamOf(w, x.teamId)!.shortName}：${fullName(pById(w, x.playerId))}（${teamOf(w, x.from)!.shortName}から）`);
  if (a.phase === 'pick') {
    return `<div class="card"><p><b>現役ドラフト</b>　自球団の番です。獲る選手を指名してください</p><p class="small">自球団が集めた票：${votesFor(a, me)}票</p></div>
      <div class="card">${activeChoices(w).map((p) => row(p, 'ad-pick', '指名')).join('')}</div>${logCard('指名の経過', log)}`;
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
  on('[data-fa-in]', 'change', (b) => drafts.set(Number(b.dataset.faIn), Number((b as HTMLInputElement).value)));
  on('[data-fa-offer]', 'click', (b) => {
    const id = Number(b.dataset.faOffer);
    done(setFaOffer(w, id, Number(el.querySelector<HTMLInputElement>(`[data-fa-in="${id}"]`)!.value)));
  });
  on('[data-fa-cancel]', 'click', (b) => { drafts.delete(Number(b.dataset.faCancel)); done(setFaOffer(w, Number(b.dataset.faCancel), 0)); });
  on('#fa-go', 'click', () => {
    const n = Object.keys(w.offseason!.fa!.offers).length;
    if (!confirm(n ? `${n}人に提示した条件で、選手の回答を受けますか？` : '誰にも条件を出さずに、回答を受けますか？')) return;
    answerFa(w);
    drafts.clear();
    done(null, true);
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
