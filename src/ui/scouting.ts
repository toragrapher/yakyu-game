// 補強の画面の「スカウト配置」のタブ
import { REGIONS, SCOUT_MAX, SCOUT_MAX_PER_REGION, SCOUT_SALARY, WIDTH_BY_SCOUTS, type RegionKey } from '../config/scouts';
import { availableFunds } from '../core/finance';
import { canMoveScouts, regionOf, scoutTotal, setScouts, type ScoutPlan } from '../core/scouts';
import type { World } from '../core/season/types';
import { app } from './app';
import { moneyLabel } from './money';

/** 決める前の配置（仮） */
let plan: ScoutPlan | null = null;
let planFor: World | null = null;

const widthText = (n: number) => {
  const v = Math.round((WIDTH_BY_SCOUTS[n] - 1) * 100);
  return `能力の幅 ${v > 0 ? '+' : '−'}${Math.abs(v)}%`;
};

export function renderScoutTab(w: World): string {
  const now = w.club!.scouts!;
  if (!plan || planFor !== w) { plan = { ...now }; planFor = w; }
  const p = plan;
  const can = canMoveScouts(w);
  const total = scoutTotal(p);
  const changed = REGIONS.some((r) => p[r.key] !== now[r.key]);
  const cands = w.draft && w.draft.phase !== 'done' ? w.draft.candidates : [];
  return `<div class="card">
      <p class="small">スカウトの多い地域ほど、その地域の出身のドラフト候補の<b>能力の幅が狭まります</b>。いない地域は幅が広がります。配置を変えられるのは<b>1か月に1回</b>です。</p>
      <div class="row small" style="justify-content:space-between"><span>スカウト</span><b>${total}/${SCOUT_MAX}人</b></div>
      <div class="row small" style="justify-content:space-between"><span>スカウトの年俸（1人 ${moneyLabel(SCOUT_SALARY)}）</span><b>年${moneyLabel(total * SCOUT_SALARY)}</b></div>
      <div class="row small" style="justify-content:space-between"><span>使える資金</span><b>${moneyLabel(availableFunds(w))}</b></div>
    </div>
    <div class="card">${REGIONS.map((r) => `<div class="prow sc-row"><div class="grow"><b>${r.name}</b><div class="muted small">${widthText(p[r.key])}${r.key === 'overseas' ? '' : `・候補${cands.filter((c) => regionOf(c.birthPref) === r.key).length}人`}</div></div>
      <button class="sub sc-btn" data-sc-minus="${r.key}" aria-label="${r.name}を減らす" ${!can || p[r.key] <= 0 ? 'disabled' : ''}>−</button>
      <b class="sc-n ${p[r.key] !== now[r.key] ? 'win' : ''}">${p[r.key]}人</b>
      <button class="sub sc-btn" data-sc-plus="${r.key}" aria-label="${r.name}を増やす" ${!can || p[r.key] >= SCOUT_MAX_PER_REGION || total >= SCOUT_MAX ? 'disabled' : ''}>＋</button></div>`).join('')}
      ${can ? `<div class="row" style="margin-top:8px"><button id="sc-save" ${changed ? '' : 'disabled'}>この配置に決める</button><button class="sub" id="sc-reset" ${changed ? '' : 'disabled'}>元に戻す</button></div>` : `<p class="muted small">今月はもう配置を変えました。${w.offseason ? '開幕後' : '来月'}にまた変えられます。</p>`}</div>`;
}

export function bindScoutTab(el: HTMLElement, w: World): void {
  const on = (sel: string, fn: (b: HTMLElement) => void) => el.querySelectorAll<HTMLElement>(sel).forEach((b) => b.addEventListener('click', () => fn(b)));
  on('[data-sc-minus]', (b) => { plan![b.dataset.scMinus as RegionKey]--; app.refresh(); });
  on('[data-sc-plus]', (b) => { plan![b.dataset.scPlus as RegionKey]++; app.refresh(); });
  on('#sc-reset', () => { plan = null; app.refresh(); });
  on('#sc-save', () => {
    if (!confirm('この配置に決めますか？（今月はもう変えられません）')) return;
    const why = setScouts(w, plan!, availableFunds(w));
    if (why) alert(why);
    else plan = null;
    app.refresh();
  });
}
