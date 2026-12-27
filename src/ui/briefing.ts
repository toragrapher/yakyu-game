// ドラフト前の補強ポイント：スカウト部長の報告
import { faceOf } from './face';
import { draftBriefing } from '../core/analysis';
import { isAcademy, scoutReport, visitedThisMonth, visitsLeftThisMonth, widthFactor } from '../core/draft';
import { fullName } from '../core/labels';
import type { DraftState, World } from '../core/season/types';
import { esc, posShort } from './common';
import { reportAbilities, visitNote } from './report';

const CAREER_LABEL = { highSchool: '高校', college: '大学', industrial: '社会人' } as const;

/** 補強の優先順位と、合う候補。buttons なら視察・指名のボタンも出す */
export function briefingHtml(w: World, d: DraftState, buttons: { visit: boolean; pick: boolean }): string {
  return draftBriefing(w, d).map((x, i) => `<div class="bf ${i === 0 ? 'bf-top' : ''}">
    <div class="bf-head"><span class="bf-no">${i + 1}</span><b>${x.label}</b><span class="small muted">今の力 リーグ${x.rank}位・${x.count}人</span></div>
    <ul class="bf-why">${x.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
    ${x.candidates.length ? `<div class="small muted">すすめる候補（${x.now ? '即戦力' : '将来性'}を重視）</div>
    ${x.candidates.map((p) => `<div class="prow">${faceOf(p)}<div class="grow"><b>${esc(fullName(p))}</b> <span class="muted small">${posShort(p)}｜${CAREER_LABEL[p.career]} ${p.age}歳</span>${isAcademy(w, d, p.id) ? ' <span class="ac-mark">アカデミー出身</span>' : ''}
      <div class="abil">${reportAbilities(scoutReport(d, p, widthFactor(w, p)))}</div>${buttons.visit && visitedThisMonth(w, p.id) ? `<div class="muted small">${visitNote(w, d, p.id)}</div>` : ''}</div>
      ${buttons.visit ? `<button class="sub" data-visit="${p.id}" ${visitsLeftThisMonth(w) <= 0 || visitedThisMonth(w, p.id) ? 'disabled' : ''}>${visitedThisMonth(w, p.id) ? '視察済' : '視察'}</button>` : ''}
      ${buttons.pick ? `<button data-pick="${p.id}">指名</button>` : ''}</div>`).join('')}` : ''}
  </div>`).join('');
}

/** 会議の直前に、報告を1枚の画面で見せる。「始める」を押したら onStart */
export function showBriefing(w: World, d: DraftState, onStart: () => void): void {
  document.querySelector('.bf-over')?.remove();
  const root = document.createElement('div');
  root.className = 'lv bf-over';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', '補強ポイント');
  root.innerHTML = `<div class="lv-in"><h1>会議の前に：補強ポイント</h1>
    <p class="small">スカウト部長「今年のドラフトでは、次の順に補強をおすすめします」</p>
    <div class="lv-log">${briefingHtml(w, d, { visit: false, pick: false })}</div>
    <div class="lv-ctl lv-btns" style="grid-template-columns:1fr 1.6fr"><button class="sub" id="bf-back">戻る</button><button id="bf-go">ドラフト会議を始める</button></div></div>`;
  document.body.append(root);
  document.body.classList.add('lv-open');
  const close = () => { root.remove(); document.body.classList.remove('lv-open'); };
  root.querySelector('#bf-back')!.addEventListener('click', close);
  root.querySelector('#bf-go')!.addEventListener('click', () => { close(); onStart(); });
}
