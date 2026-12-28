// 補強の画面の「助っ人外国人」のタブ
import { faceOf } from './face';
import { FOREIGN_FIRST_TEAM_LIMIT } from '../config/league';
import { seenSort, then, type Cmp } from '../core/playerSort';
import { abilityItems, sorter } from './sortBar';
import { availableFunds } from '../core/finance';
import { foreignCount, foreignReport, marketClosed } from '../core/foreign';
import { fullName, POS_LABEL, ROLE_LABEL } from '../core/labels';
import type { World } from '../core/season/types';
import type { Player } from '../core/types';
import { app } from './app';
import { esc } from './common';
import { talkOf, wishView } from '../core/negotiation';
import { moneyLabel } from './money';
import { fitHtml } from './playerPage';
import { bindMoneyInputs } from './moneyInput';
import { bindOffBar, bindTalks, deadlineNotice, offBar, talkHtml, talkResults, waryNote } from './negotiation';
import { reportAbilities } from './report';

let kind: 'all' | 'P' | 'IF' | 'OF' = 'all';

const kindOf = (p: Player) => (p.mainPos === 'P' ? 'P' : p.mainPos === 'OF' ? 'OF' : 'IF');

export function renderForeignTab(w: World): string {
  const closed = marketClosed(w);
  const funds = availableFunds(w);
  const cands = (w.foreign?.candidates ?? []).filter((p) => kind === 'all' || kindOf(p) === kind).map((p) => ({ p, rep: foreignReport(w, p) }));
  const mid = (r: [number, number]) => r[0] + r[1];
  // 交渉中の選手は上に出す
  const waiting = (id: number) => (talkOf(w, id) && talkOf(w, id)!.status !== 'over' ? 1 : 0);
  type Row = (typeof cands)[number];
  const by = (f: Cmp<Row>) => then<Row>((a, b) => waiting(b.p.id) - waiting(a.p.id), f, seenSort.now);
  const pay = (r: Row) => mid(wishView(w, r.p.id).salary);
  const order = sorter<Row>('foreign', [
    ['now', '即戦力の高い順', by(seenSort.now)], ['cheap', '希望年俸の安い順', by((a, b) => pay(a) - pay(b))], ['rich', '希望年俸の高い順（評判）', by((a, b) => pay(b) - pay(a))], ['young', '若い順', by(seenSort.young)], ['pos', 'ポジション順', by(seenSort.pos)],
    ...abilityItems<Row>((k) => by(seenSort.ability(k)), kind === 'all' ? 'all' : kind === 'P' ? 'P' : 'F'),
  ]);
  const seg = <T extends string>(name: string, cur: T, items: [T, string][]) =>
    `<div class="seg">${items.map(([k, l]) => `<button class="${cur === k ? 'on' : ''}" data-${name}="${k}">${l}</button>`).join('')}</div>`;
  return `${offBar(w)}${deadlineNotice(w)}<div class="card">
      <p class="small">交渉できるのは、年度を締めてから<b>1月31日まで</b>と、開幕から<b>7月31日まで</b>です。条件を出すと、5〜9日後に回答が届きます。支配下70人に数えます。<b>一軍に登録できるのは${FOREIGN_FIRST_TEAM_LIMIT}人まで</b>です。</p>
      <div class="row small" style="justify-content:space-between"><span>今の助っ人</span><b>${foreignCount(w, w.userTeamId)}人</b></div>
      <div class="row small" style="justify-content:space-between"><span>使える資金</span><b>${moneyLabel(funds)}</b></div>
      ${closed ? `<p class="lose small">${closed}</p>` : ''}
    </div>
    ${talkResults(w, 'foreign')}
    ${!w.foreign?.candidates.length ? '<div class="card"><p class="muted">今、候補はいません。年度を締めると、新しい候補が出ます。</p></div>' : `
    ${waryNote(w)}<h2>候補（${cands.length}人）</h2>
    <p class="muted small">能力は報告の幅です。海外のスカウトとデータ分析室で狭まり、相手の希望もくわしくわかるようになります。希望額は評判で決まるので、実力とずれることがあります。待っている間に、ほかの球団に決まることもあります。</p>
    ${seg('fk', kind, [['all', '全員'], ['P', '投手'], ['IF', '内野'], ['OF', '外野']])}
    ${order.html}
    <div class="card">${order.sort(cands).map(({ p, rep }) => {
      return `<div class="prow ng-row">${faceOf(p)}<div class="grow">
        <div><b>${esc(fullName(p))}</b> <span class="muted small">${p.mainPos === 'P' ? ROLE_LABEL[p.role!] : POS_LABEL[p.mainPos]}｜${p.age}歳｜${esc(p.birthPref)}</span></div>
        <div class="abil">${reportAbilities(rep)}</div>${fitHtml(w, p)}
        ${talkHtml(w, p.id, !!closed)}</div></div>`;
    }).join('') || '<p class="muted">該当する候補はいません</p>'}</div>`}`;
}

export function bindForeignTab(el: HTMLElement, w: World): void {
  const on = (sel: string, fn: (b: HTMLElement) => void) => el.querySelectorAll<HTMLElement>(sel).forEach((b) => b.addEventListener('click', () => fn(b)));
  on('[data-fk]', (b) => { kind = b.dataset.fk as typeof kind; app.refresh(); });
  bindMoneyInputs(el);
  bindTalks(el, w);
  bindOffBar(el, w);
}
