// 全画面の上に固定する帯：使える資金・順位・オーナーの信頼・年俸の総額
import { TRUST_HIGH, TRUST_LOW } from '../config/owner';
import { availableFunds, payroll } from '../core/finance';
import { trustWord } from '../core/owner';
import { shownRank } from '../core/season/divisions';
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
  const cell = (label: string, text: string, cls = '') => `<span class="tb-c"><small>${label}</small><b class="${cls}">${text}</b></span>`;
  const funds = availableFunds(w);
  // 開幕前で、まだ試合をしていなければ「－」
  const s = w.season.standings.first[w.userTeamId];
  // 地区制の年は、地区の順位
  const at = shownRank(w, w.userTeamId);
  const rank = s && s.w + s.l + s.t > 0 ? `${at.rank}位` : '－';
  const trust = w.owner?.trust;
  bar.classList.toggle('tb-warn', w.finance.balance < 0);
  bar.setAttribute('aria-label', 'お金の画面を開く');
  bar.innerHTML = cell('使える資金', moneyShort(funds), funds < 0 ? 'tb-minus' : '') + cell(at.label || '順位', rank)
    + (trust == null ? cell('オーナーの信頼', '－') : `<span class="tb-c"><small>オーナーの信頼</small><span class="tb-gauge ${trust >= TRUST_HIGH ? 'high' : trust <= TRUST_LOW ? 'low' : ''}" role="img" aria-label="${trustWord(trust)}"><i style="width:${trust}%"></i></span></span>`)
    + cell('年俸', moneyShort(payroll(w)));
}
