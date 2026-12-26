// 全画面の上に固定する、お金の帯：資金・使える資金・次の年俸の支払い
import { availableFunds, nextSalary, payroll } from '../core/finance';
import { app } from './app';
import { openClubTab } from './club';
import { moneyShort } from './money';

const bar = document.createElement('button');
bar.id = 'topbar';
bar.type = 'button';
bar.addEventListener('click', () => {
  if (app.busy) return;
  openClubTab('money');
  app.screen = 'club';
  app.refresh();
  window.scrollTo(0, 0);
});

/** 帯を描き直す（球団の設立中・解任・タイトルでは出さない） */
export function renderTopbar(): void {
  if (!bar.isConnected) document.body.prepend(bar);
  const w = app.world;
  const show = !!w?.finance && !w.tenure?.fired && app.screen !== 'found' && app.screen !== 'dev';
  document.body.classList.toggle('has-topbar', show);
  bar.hidden = !show;
  if (!show || !w?.finance) return;
  const cell = (label: string, v: number) => `<span class="tb-c"><small>${label}</small><b class="${v < 0 ? 'tb-minus' : ''}">${moneyShort(v)}</b></span>`;
  const next = nextSalary(w);
  bar.classList.toggle('tb-warn', w.finance.balance < 0);
  bar.setAttribute('aria-label', 'お金の画面を開く');
  bar.innerHTML = cell('資金', w.finance.balance) + cell('使える資金', availableFunds(w))
    + (next ? cell(`${next.month}月分の年俸`, next.amount) : cell('年俸の総額', payroll(w)));
}
