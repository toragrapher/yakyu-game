// オーナーの緊急支援を頼む欄（資金が足りないときに、メイン・契約更改・お金に出す）
import { SUPPORT_TRUST_LOSS } from '../config/owner';
import { supportAmount, supportProblem, takeSupport } from '../core/owner';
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
    <p class="small sup-note">支援を受けると、オーナーの信頼が大きく下がります。頼めるのは1年に1回までです。</p>
    <button data-support="1" style="width:100%">緊急支援を頼む</button></div>`;
}

export function bindSupport(el: HTMLElement, w: World): void {
  el.querySelectorAll('[data-support]').forEach((b) => b.addEventListener('click', () => {
    if (app.busy) return;
    const now = Math.round(w.owner!.trust);
    if (!confirm(`オーナーに緊急支援を頼みますか？\n受け取る額：${moneyLabel(supportAmount(now))}\n信頼：100点満点の${now}から${Math.max(0, now - SUPPORT_TRUST_LOSS)}に下がります。次の支援の額と、目標の追加予算も減ります。`)) return;
    const why = takeSupport(w);
    if (why) alert(why);
    app.refresh();
  }));
}
