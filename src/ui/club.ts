// 球団の画面：施設・球場・営業・コーチと育成・お金・設定
import { FACILITIES, FACILITY_MAX, RUNNING_COST, UPGRADE_COST, type FacilityKey } from '../config/facilities';
import { GROWTH_LAG_CLEAR } from '../config/newClub';
import { growthLag } from '../core/newClub';
import { downgradeFacility, facilityCost, facilityLevel, upgradeFacility } from '../core/facilities';
import { availableFunds } from '../core/finance';
import type { World } from '../core/season/types';
import { app } from './app';
import { bindParkTab, renderParkTab } from './ballpark';
import { bindMoneyTab, renderMoneyTab } from './contracts';
import { moneyLabel } from './money';
import { bindOffTodo, offTabBar, offTodoCount } from './offTodo';
import { bindSalesTab, renderSalesTab } from './sales';
import { bindTeamEdit, teamEditList } from './teamEdit';
import { bindTrainingTab, renderTrainingTab } from './training';

export type ClubTab = 'facility' | 'park' | 'sales' | 'training' | 'money' | 'setting';
let tab: ClubTab = 'facility';

/** ほかの画面から、開くタブを指定する */
export function openClubTab(t: ClubTab): void {
  tab = t;
}

function facilityTab(w: World): string {
  const card = (key: FacilityKey) => {
    const f = FACILITIES.find((x) => x.key === key)!;
    const lv = facilityLevel(w, key);
    const top = lv >= FACILITY_MAX;
    const lag = key === 'batting' || key === 'pitching' ? growthLag(w, lv) : 0;
    return `<div class="card fac">
      <div class="fac-head"><div><b>${f.name}</b><div class="muted small">${f.note}</div></div>
        <div class="fac-lv" aria-label="レベル${lv}">Lv<b>${lv}</b></div></div>
      <div class="fac-bar">${Array.from({ length: FACILITY_MAX }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</div>
      <div class="small">今：${f.effect[lv - 1]}</div>
      ${lag > 0 ? `<div class="small lose">設立したばかりなので、${key === 'pitching' ? '投手' : '野手'}の伸び −${Math.round(lag * 100)}%（Lv${GROWTH_LAG_CLEAR}でなくなる。年数でも和らぐ）</div>` : ''}
      ${top ? '' : `<div class="small muted">次：${f.effect[lv]}</div>`}
      <div class="small muted">運用費 年${moneyLabel(RUNNING_COST[lv - 1])}${top ? '' : ` → ${moneyLabel(RUNNING_COST[lv])}`}</div>
      <div class="row fac-btns">
        ${top ? '<span class="muted small">最高のレベルです</span>' : `<button data-up="${key}">上げる（工事費 ${moneyLabel(UPGRADE_COST[lv - 1])}）</button>`}
        ${lv > 1 ? `<button class="sub" data-down="${key}">下げる</button>` : ''}
      </div>
    </div>`;
  };
  return `<div class="card">
      <div class="row" style="justify-content:space-between"><span>使える資金</span><b class="big">${moneyLabel(availableFunds(w))}</b></div>
      <div class="row small" style="justify-content:space-between"><span>施設の運用費の合計</span><span>年${moneyLabel(facilityCost(w))}</span></div>
      <p class="muted small">工事費はその場で払い、効果はすぐに出ます。選手の伸びは年度の終わりに、その年の平均のレベルで決まります。レベルを下げると運用費は減りますが、工事費は戻りません。</p>
    </div>
    ${FACILITIES.map((f) => card(f.key)).join('')}`;
}

function settingTab(w: World): string {
  return `<div class="card"><b>ほかの球団の名前とロゴ</b><p class="small">球団名・略称・ロゴ・色・球場名を、いつでも変えられます。変えると、順位表・試合・成績などの表示がすぐに変わります。これまでのお知らせの文は、前の名前のままです。</p></div>${teamEditList(w.teams)}`;
}

export function renderClub(el: HTMLElement): void {
  const w = app.world!;
  const items: [ClubTab, string][] = [['facility', '施設'], ['park', '球場'], ['sales', '営業'], ['training', 'コーチ・育成'], ['money', 'お金'], ['setting', '設定']];
  el.innerHTML = `<h1>球団</h1>
    <div class="teamtabs tabs-wrap" style="margin-bottom:10px">${items.map(([k, l]) => `<button class="${tab === k ? '' : 'sub'}" data-tab="${k}">${l}${offTodoCount(w, k)}</button>`).join('')}</div>
    ${offTabBar(w, tab)}
    ${tab === 'facility' ? facilityTab(w) : tab === 'park' ? renderParkTab(w) : tab === 'sales' ? renderSalesTab(w) : tab === 'training' ? renderTrainingTab(w) : tab === 'setting' ? settingTab(w) : renderMoneyTab(w)}`;
  const on = (sel: string, fn: (b: HTMLElement) => void) => el.querySelectorAll<HTMLElement>(sel).forEach((b) => b.addEventListener('click', () => fn(b)));
  on('[data-tab]', (b) => { tab = b.dataset.tab as ClubTab; app.refresh(); });
  bindOffTodo(el, w);
  if (tab === 'money') bindMoneyTab(el, w);
  if (tab === 'training') bindTrainingTab(el, w);
  if (tab === 'park') bindParkTab(el, w);
  if (tab === 'sales') bindSalesTab(el, w);
  if (tab === 'setting') bindTeamEdit(el, w.teams);
  const nameOf = (k: string) => FACILITIES.find((f) => f.key === k)!.name;
  on('[data-up]', (b) => {
    const key = b.dataset.up as FacilityKey;
    if (!confirm(`${nameOf(key)}のレベルを上げますか？（工事費 ${moneyLabel(UPGRADE_COST[facilityLevel(w, key) - 1])}）`)) return;
    const why = upgradeFacility(w, key);
    if (why) alert(why);
    app.refresh();
  });
  on('[data-down]', (b) => {
    const key = b.dataset.down as FacilityKey;
    if (!confirm(`${nameOf(key)}のレベルを1つ下げますか？（工事費は戻りません）`)) return;
    const why = downgradeFacility(w, key);
    if (why) alert(why);
    app.refresh();
  });
}
