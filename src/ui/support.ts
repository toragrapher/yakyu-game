// オーナーとのお金のやりとり：緊急支援を頼む欄（資金が足りないときに、メイン・契約更改・お金に出す）、赤字の見込みの警告、利益の還元
import { ask, tell } from './ask';
import { SUPPORT_TRUST_LOSS } from '../config/owner';
import { deficitForecast } from '../core/gameover';
import { returnOffer, returnProfit, supportAmount, supportProblem, takeSupport } from '../core/owner';
import type { World } from '../core/season/types';
import { app } from './app';
import { esc } from './common';
import { moneyLabel } from './money';

/** showWhy なら、頼めない理由も出す */
export function supportCard(w: World, showWhy = false): string {
  const why = supportProblem(w);
  if (why != null) return showWhy && why ? `<div class="card small"><b>オーナーの緊急支援</b><p class="muted">${esc(why)}</p></div>` : '';
  return `<div class="card sup-card"><b>資金が足りません</b>
    <p class="small">オーナーに緊急支援を頼めます。今の信頼で受けられる額は <b>${moneyLabel(supportAmount(w.owner!.trust))}</b> です。</p>
    <button data-support="1" style="width:100%">緊急支援を頼む</button></div>`;
}

/** 年度末の残高が赤字になりそうなときの警告（メインとお金に出す） */
export function deficitCard(w: World): string {
  const d = deficitForecast(w);
  if (!d) return '';
  return `<div class="card small sup-card"><b>このままでは赤字です</b>
    <div class="row" style="justify-content:space-between"><span>年度末の残高の見込み</span><b class="lose">${moneyLabel(d.balance)}</b></div>
    <div class="row" style="justify-content:space-between"><span>今年の緊急支援</span><b>${d.support ? `あと ${moneyLabel(d.support)}` : '残りなし'}</b></div>
    <p>支援でも埋まらない赤字で年度を終えると、GMを解任されます。</p></div>`;
}

/** 利益の還元（オフの間だけ。還元した後は結果だけを出す） */
export function returnCard(w: World): string {
  const done = w.owner?.returned;
  if (w.offseason && done?.year === w.offseason.year) return `<div class="card small" id="ot-return"><b>オーナーへの利益還元</b><p class="win">✓ ${moneyLabel(done.amount)}を還元しました（信頼 ${done.trust[0]} → ${done.trust[1]}）</p></div>`;
  const x = returnOffer(w);
  if (!x) return '';
  return `<div class="card" id="ot-return"><b>オーナーへの利益還元</b>
    <div class="row small" style="justify-content:space-between"><span>${w.offseason!.year}年の利益</span><b class="win">${moneyLabel(x.profit)}</b></div>
    ${x.options.map((o) => `<div class="ot-row"><div class="ot-body"><b>${moneyLabel(o.amount)}</b>${o.amount === x.full ? ' <span class="small">満額</span>' : ''}<div class="small muted">信頼 <b class="win">＋${o.gain}</b>${o.ok ? '' : '　<span class="lose">資金が足りません</span>'}</div></div>
      <div class="ot-btns"><button class="${o.amount === x.full ? '' : 'sub'}" data-return="${o.amount}" ${o.ok ? '' : 'disabled'}>還元する</button></div></div>`).join('')}</div>`;
}

export function bindSupport(el: HTMLElement, w: World): void {
  el.querySelectorAll('[data-support]').forEach((b) => b.addEventListener('click', async () => {
    if (app.busy) return;
    const now = Math.round(w.owner!.trust);
    if (!await ask(`オーナーに緊急支援を頼みますか？\n受け取る額：${moneyLabel(supportAmount(now))}\n信頼：100点満点の${now}から${Math.max(0, now - SUPPORT_TRUST_LOSS)}に下がります。次の支援の額と、目標の追加予算も減ります。`)) return;
    const why = takeSupport(w);
    if (why) tell(why);
    app.refresh();
  }));
  el.querySelectorAll<HTMLElement>('[data-return]').forEach((b) => b.addEventListener('click', async () => {
    if (app.busy) return;
    const amount = Number(b.dataset.return);
    const gain = returnOffer(w)?.options.find((x) => x.amount === amount)?.gain ?? 0;
    const now = Math.round(w.owner!.trust);
    if (!await ask(`オーナーに ${moneyLabel(amount)}を還元しますか？\n信頼：${now} → ${Math.min(100, now + gain)}\nこのオフに還元できるのは1回だけで、取り消せません。`)) return;
    const why = returnProfit(w, amount);
    if (why) tell(why);
    app.refresh();
  }));
}
