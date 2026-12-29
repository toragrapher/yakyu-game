// 契約更改の画面のうち、年数・条件を付ける欄と、FA権が近い選手への複数年契約のおすすめ
import { allGoToFa } from '../core/fa';
import { bargainWord } from '../core/bargain';
import { faNext, recommended, suggestTerms, termView, VIEW_LABEL, yearFactor } from '../core/multiYear';
import type { ContractTalk, Terms, World } from '../core/season/types';
import type { Player } from '../core/types';
import { moneyLabel } from './money';
import { draftOf, termsInputs } from './negotiation';

/** 条件の欄を開いている選手（押すまでは、おすすめの選手と延長の話ができる選手だけ開く） */
const toggled = new Map<number, boolean>();
const isOpen = (w: World, p: Player, c: ContractTalk) => toggled.get(p.id) ?? (c.status === 'option' || recommended(w, p));

const round10 = (v: number) => Math.round(v / 10) * 10;

/** 名前の横の印 */
export const faSoonMark = (p: Player): string => (faNext(p) ? ' <span class="fa-mark soon">来年FA権</span>' : '');

/** 交渉力と、契約の長さへの考え */
export function talkTraits(w: World, p: Player): string {
  const b = bargainWord(p);
  const v = termView(w, p);
  return `<div class="small">交渉力 <b class="${b === '強い' ? 'win' : ''}">${b}</b>　<span class="${v === 'short' ? 'lose' : 'muted'}">${VIEW_LABEL[v]}</span></div>`;
}

/** 年数・一軍確約・出来高の欄 */
export function yearsBox(w: World, p: Player, c: ContractTalk): string {
  const open = isOpen(w, p, c);
  const sug = suggestTerms(w, p, c.wish);
  const head = c.status === 'option' ? `今の契約は来年で終わり、そのときFA権を持っています。<b>延長</b>すれば、期間中はFAに出ません（断られても、今の契約は続きます）。`
    : recommended(w, p) ? `来年、FA権を得る見込みです。<b>複数年契約がおすすめ</b>です。期間中はFAに出ません。`
      : faNext(p) && termView(w, p) === 'short' ? '来年、FA権を得る見込みですが、単年契約を強く望んでいます。複数年は、ほぼ受けません。' : '';
  if (!open) return `<div class="row ct-sub">${head ? `<p class="small" style="margin:0">${head}</p>` : ''}<button class="sub" data-my-open="${p.id}">複数年・条件を付ける</button></div>`;
  const d = draftOf(w, p.id);
  const goal = d.years > 1 ? `<div class="small">${d.years}年契約で求める年俸の目安：<b>${moneyLabel(round10(c.wish * yearFactor(w, p, d.years, c.wish)))}</b></div>` : '<div class="muted small">2年以上にすると、期間中は年俸が変わらず、契約更改もありません。</div>';
  return `<div style="width:100%"><div class="ng-box">${head ? `<p class="small" style="margin:0 0 6px">${head}</p>` : ''}${termsInputs(w, p.id, false)}${goal}
    <div class="row" style="margin-top:4px"><button class="sub" data-my-set="${p.id}">目安を入れる（${sug.years}年・${moneyLabel(sug.salary)}）</button>${c.status === 'option' ? '' : `<button class="sub" data-my-close="${p.id}">1年契約に戻す</button>`}</div>
    <div class="muted small">途中で自由契約にすると、残りの年俸を払います。</div></div></div>`;
}

/** 提示に付ける条件（1年で何も付けなければ undefined） */
export function extraTerms(w: World, p: Player, c: ContractTalk): Omit<Terms, 'salary'> | undefined {
  if (!isOpen(w, p, c)) return undefined;
  const { years, firstTeam, incentive } = draftOf(w, p.id);
  return years > 1 || firstTeam || incentive ? { years, bonus: 0, firstTeam, ...(incentive ? { incentive: { ...incentive } } : {}) } : undefined;
}

/** FAの決まりの説明 */
export const faRuleNote = (w: World): string => (allGoToFa(w)
  ? '<b>FA権</b>を持つ選手は、全員がこの後のFA交渉に進み、ほかの球団とも交渉します。残ってほしい選手には、FA権を得る前の年に複数年契約を結んでください。'
  : '<b>FA権</b>の印がある選手は希望額が高く、希望どおりでも保留することがあります。3回断られるか「宣言を認める」を押すと、FAを宣言します。<b>来年の冬からは、FA権を持つ選手は全員がFA交渉に進み、引き留められません</b>。「来年FA権」の選手には、今のうちに複数年契約を結べます。');

/** ボタンの動き。setSalary は年俸の欄に額を入れる */
export function bindYears(el: HTMLElement, w: World, setSalary: (id: number, v: number) => void, redraw: () => void): void {
  const on = (key: string, fn: (id: number) => void) => el.querySelectorAll<HTMLElement>(`[data-my-${key}]`).forEach((b) => b.addEventListener('click', () => {
    fn(Number(b.getAttribute(`data-my-${key}`)));
    redraw();
  }));
  on('open', (id) => toggled.set(id, true));
  on('close', (id) => { toggled.set(id, false); setSalary(id, w.offseason!.contracts[id].wish); });
  on('set', (id) => {
    const s = suggestTerms(w, w.players.find((p) => p.id === id)!, w.offseason!.contracts[id].wish);
    draftOf(w, id).years = s.years;
    setSalary(id, s.salary);
  });
}
