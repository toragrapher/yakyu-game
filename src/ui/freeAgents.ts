// 補強の「自由契約交渉」：候補の一覧、1人ずつの交渉、まとめて条件を出す
import { andThen, ask, tell } from './ask';
import { offerRoom, roomProblem } from '../core/room';
import { BULK_CUTS, FREE_WORRY } from '../config/freeAgents';
import { seenSort, then, type Cmp } from '../core/playerSort';
import { abilityItems, sorter } from './sortBar';
import { availableFunds } from '../core/finance';
import { freeIkuseiChance, interest, lastSalary, worryOf } from '../core/freeAgents';
import { fullName, POS_LABEL, ROLE_LABEL } from '../core/labels';
import { bulkTerms, sendBulk, talkOf, waitingTalks, wishView } from '../core/negotiation';
import { Rng } from '../core/rng';
import type { World } from '../core/season/types';
import { rivalReport } from '../core/trade';
import { emergencyFill, lastCall, openingCounts, openingShortfall, suggestFree, tryoutCandidates, tryoutSigned } from '../core/tryout';
import type { Player } from '../core/types';
import { app } from './app';
import { clubsOf } from '../core/career';
import { esc, teamChip } from './common';
import { faceOf } from './face';
import { moneyLabel } from './money';
import { bindMoneyInputs } from './moneyInput';
import { bindOffBar, bindTalks, offBar, talkHtml, talkResults, waryNote } from './negotiation';
import { fitHtml } from './playerPage';
import { returneeOf } from '../core/overseas';
import { returneeCard, returneeMark } from './overseas';
import { reportAbilities } from './report';

type Filter = 'all' | 'P' | 'C' | 'IF' | 'OF' | 'talk' | 'abroad';
let filter: Filter = 'all';
let shown = 30;
let cut = 0;
let ikusei = false;
/** まとめて条件を出す選手 */
const chosen = new Set<number>();
let chosenFor: World | null = null;

const posOf = (p: Player) => (p.mainPos === 'P' ? ROLE_LABEL[p.role!] : POS_LABEL[p.mainPos]);
const groupOf = (p: Player) => (p.mainPos === 'P' || p.mainPos === 'C' || p.mainPos === 'OF' ? p.mainPos : 'IF');
const mid = ([a, b]: [number, number]) => (a + b) / 2;
/** 交渉している途中か（終わった交渉は含めない） */
const inTalk = (w: World, p: Player) => { const s = talkOf(w, p.id)?.status; return s === 'waiting' || s === 'counter'; };
/** まとめて条件を出せる選手か */
const pickable = (w: World, p: Player) => { const s = talkOf(w, p.id)?.status; return s == null || s === 'counter'; };

/** 前の所属球団と、それまでに所属した球団（古い順） */
function clubLine(w: World, p: Player): string {
  const chips = clubsOf(p).map((id) => w.teams.find((t) => t.id === id)).filter((t) => !!t).map((t) => teamChip(t));
  if (!chips.length) return '<div class="small muted">前の所属：独立リーグなど</div>';
  return `<div class="small fr-clubs"><span class="muted">前の所属</span> ${chips.at(-1)}${chips.length > 1 ? `<span class="muted">これまで</span> ${chips.join('<span class="muted">→</span>')}` : ''}</div>`;
}

export function renderFreeTab(w: World): string {
  if (chosenFor !== w) { chosen.clear(); chosenFor = w; }
  const all = tryoutCandidates(w);
  if (filter === 'abroad' && !all.some((p) => returneeOf(w, p.id))) filter = 'all';
  for (const id of [...chosen]) if (!all.some((p) => p.id === id && pickable(w, p))) chosen.delete(id);
  const rows = all.filter((p) => filter === 'all' || (filter === 'talk' ? inTalk(w, p) : filter === 'abroad' ? !!returneeOf(w, p.id) : groupOf(p) === filter)).map((p) => ({ p, rep: rivalReport(w, p), wish: mid(wishView(w, p.id).salary), n: interest(w, p) }));
  type Row = (typeof rows)[number];
  const by = (f: Cmp<Row>) => then<Row>(f, seenSort.now);
  const order = sorter<Row>('free', [
    ['now', '即戦力の高い順', seenSort.now], ['pot', '将来性の高い順', seenSort.pot], ['cheap', '希望額の安い順', by((a, b) => a.wish - b.wish)], ['quiet', 'ほかの球団の関心が少ない順', by((a, b) => a.n - b.n)], ['hot', 'ほかの球団の関心が多い順', by((a, b) => b.n - a.n)],
    ['last', '今年の年俸の高い順（実績）', by((a, b) => lastSalary(w, b.p) - lastSalary(w, a.p))], ['young', '若い順', by(seenSort.young)], ['pos', 'ポジション順', by(seenSort.pos)],
    ...abilityItems<Row>((k) => by(seenSort.ability(k)), filter === 'P' ? 'P' : filter === 'C' || filter === 'IF' || filter === 'OF' ? 'F' : 'all'),
  ]);
  const back = all.some((p) => returneeOf(w, p.id));
  const counts = openingCounts(w);
  const short = openingShortfall(w).length > 0;
  const signed = tryoutSigned(w);
  const seg = <T extends string>(name: string, cur: T, items: [T, string][]) => `<div class="seg">${items.map(([k, l]) => `<button class="${cur === k ? 'on' : ''}" data-fr-${name}="${k}">${l}</button>`).join('')}</div>`;
  const total = [...chosen].reduce((s, id) => s + bulkTerms(w, id, cut, ikusei).salary, 0);
  const last = lastCall(w);
  // 支配下で選べるのは、枠の空きの数まで
  const room = offerRoom(w);
  const over = !ikusei && chosen.size > room;
  return `<div class="mk-title"><span>ストーブリーグ</span><b>自由契約交渉</b></div>${offBar(w)}${waryNote(w)}
    <div class="card">
      <div class="row small" style="justify-content:space-between"><span>使える資金 <b>${moneyLabel(availableFunds(w))}</b></span><span>回答待ち <b>${waitingTalks(w).filter((t) => t.kind === 'free').length}件</b>・獲得 <b>${signed.length}人</b></span></div>
      <div class="row small" style="justify-content:space-between"><span>支配下のオファー</span><span>あと <b class="${room ? '' : 'lose'}">${room}人</b></span></div>
      <div class="tiles" style="margin:8px 0">${counts.map((c) => `<div class="tile"><div class="tile-k">${c.label}</div><div class="tile-v ${c.have < c.need ? 'short' : 'ok'}">${c.have}<small>/${c.need}</small></div></div>`).join('')}</div>
      ${last ? (short ? '<p class="small lose">もう回答が期限に間に合いません。足りない分は、残った選手をその場で獲れます。</p><button id="fr-fill" style="width:100%">足りない分をその場で獲る</button>' : '<p class="small">もう回答が期限に間に合わないので、新しい条件は出せません。</p>') : `<button class="sub" id="fr-suggest" style="width:100%" ${short ? '' : 'disabled'}>${short ? '足りない人数分をおまかせで選ぶ' : '必要な人数はそろっています'}</button>`}
    </div>
    ${returneeCard(w, all)}${talkResults(w, 'free')}
    ${last ? '' : `<div class="card mk-bulk"><div class="row" style="justify-content:space-between"><b>まとめて条件を出す</b><span class="small">選んだ選手 <b class="${over ? 'lose' : ''}">${chosen.size}${ikusei ? '' : `/${room}`}人</b></span></div>
      <div class="row" style="margin-top:6px"><label class="small">契約 <select id="fr-kind"><option value="" ${ikusei ? '' : 'selected'}>支配下</option><option value="1" ${ikusei ? 'selected' : ''}>育成</option></select></label>
        ${ikusei ? '' : `<label class="small">年俸 <select id="fr-cut">${BULK_CUTS.map((c) => `<option value="${c}" ${c === cut ? 'selected' : ''}>${c ? `希望から−${Math.round(c * 100)}%` : '希望額どおり'}</option>`).join('')}</select></label>`}</div>
      <p class="small">年俸の合計 <b>${moneyLabel(total)}</b>（1年契約・契約金なし）</p>
      <div class="row"><button id="fr-bulk" ${chosen.size && !over ? '' : 'disabled'}>この条件を出す</button><button class="sub" id="fr-clear" ${chosen.size ? '' : 'disabled'}>選び直す</button></div></div>`}
    ${seg('filter', filter, [['all', '全員'], ['P', '投'], ['C', '捕'], ['IF', '内'], ['OF', '外'], ['talk', '交渉'], ...(back ? [['abroad', '海外'] as [Filter, string]] : [])])}
    ${order.html}
    <div class="card">${order.sort(rows).slice(0, shown).map(({ p, n, rep }) => {
      const can = !last && pickable(w, p) && (chosen.has(p.id) || ikusei || chosen.size < room);
      const ch = freeIkuseiChance(w, p);
      const worry = worryOf(w, p);
      return `<div class="prow ng-row">${last ? '' : `<input type="checkbox" class="tr-pick" data-fr-pick="${p.id}" aria-label="${esc(fullName(p))}を選ぶ" ${chosen.has(p.id) ? 'checked' : ''} ${can ? '' : 'disabled'}>`}${faceOf(p)}<div class="grow">
        <div><b>${esc(fullName(p))}</b> <span class="muted small">${posOf(p)}｜${p.age}歳｜${returneeOf(w, p.id) ? '復帰の目安の年俸' : '今年の年俸'}${moneyLabel(lastSalary(w, p))}</span></div>${returneeOf(w, p.id) ? `<div>${returneeMark(w, p)}</div>` : ''}
        ${clubLine(w, p)}
        <div class="abil">${reportAbilities(rep)}</div>
        <div><span class="fit ${n ? 'bad' : 'good'}">${n ? `${n}球団が関心` : 'ほかの球団の関心なし'}</span>${worry > 0 ? `<span class="fit good">${worry >= FREE_WORRY.giveUp ? '条件を大きく譲りそう' : '来年の所属を気にしている'}</span>` : ''}${fitHtml(w, p)}${ch >= 0.5 ? '<span class="fit">育成でも受けそう</span>' : ''}</div>
        ${talkHtml(w, p.id, last)}</div></div>`;
    }).join('') || '<p class="muted">該当する選手はいません</p>'}
      ${rows.length > shown ? `<button class="sub" id="fr-more" style="width:100%;margin-top:8px">もっと見る（残り${rows.length - shown}人）</button>` : ''}</div>
    ${w.tryout?.log?.length ? `<h2>ほかの球団の動き</h2><div class="card small">${w.tryout.log.slice().reverse().slice(0, 20).map((l) => `<div>${esc(l)}</div>`).join('')}</div>` : ''}`;
}

export function bindFreeTab(el: HTMLElement, w: World): void {
  const on = (sel: string, ev: string, fn: (b: HTMLElement) => void | Promise<void>) => el.querySelectorAll<HTMLElement>(sel).forEach((b) => b.addEventListener(ev, () => andThen(fn(b), () => app.refresh())));
  const withRng = <T>(fn: (rng: Rng) => T): T => { const rng = new Rng(0); rng.state = w.rngState; const r = fn(rng); w.rngState = rng.state; return r; };
  bindMoneyInputs(el);
  bindTalks(el, w);
  bindOffBar(el, w);
  on('[data-fr-filter]', 'click', (b) => { filter = b.dataset.frFilter as Filter; shown = 30; });
  // 「この選手たちを見る」を押したら、一覧まで動かす
  el.querySelector('.ab-card [data-fr-filter]')?.addEventListener('click', () => document.querySelector('.ab-mark')?.closest('.card')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  on('[data-fr-pick]', 'change', (b) => { const id = Number(b.dataset.frPick); if (!chosen.delete(id)) chosen.add(id); });
  on('#fr-more', 'click', () => { shown += 30; });
  on('#fr-clear', 'click', () => chosen.clear());
  on('#fr-kind', 'change', (b) => { ikusei = !!(b as HTMLSelectElement).value; });
  on('#fr-cut', 'change', (b) => { cut = Number((b as HTMLSelectElement).value); });
  on('#fr-suggest', 'click', () => {
    const ids = suggestFree(w, waitingTalks(w).filter((t) => t.kind === 'free').map((t) => t.playerId), ikusei);
    for (const id of ids) if (ikusei || chosen.size < offerRoom(w)) chosen.add(id);
    if (!ids.length && !ikusei && !offerRoom(w)) tell(roomProblem(w) ?? '');
    else if (!ids.length) tell(waitingTalks(w).length ? '回答待ちの選手で足りる見込みです。1週間進めて、回答を待ってください。' : '使える資金の中で選べる選手がいません。');
  });
  on('#fr-bulk', 'click', async () => {
    const ids = [...chosen];
    if (!await ask(`${ids.length}人にまとめて条件を出しますか？\n${ikusei ? '育成契約' : `支配下・1年契約・${cut ? `希望額から−${Math.round(cut * 100)}%` : '希望額どおり'}`}\n回答は5〜9日後に届きます。`)) return;
    const r = withRng((rng) => sendBulk(w, rng, ids, cut, ikusei));
    chosen.clear();
    tell(`${r.sent}人に条件を出しました。「1週間進む」で回答を待ってください。${r.errors.length ? `\n\n出せなかった選手（${r.errors.length}人）\n${r.errors.slice(0, 6).join('\n')}${r.errors.length > 6 ? '\nほか' : ''}` : ''}`);
  });
  on('#fr-fill', 'click', async () => {
    if (!await ask('残った選手から、足りない人数をその場で獲りますか？（支配下を中心に、今の希望額で契約します）')) return;
    withRng((rng) => emergencyFill(w, rng));
  });
}
