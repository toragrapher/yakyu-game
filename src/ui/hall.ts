// 名選手の殿堂に入れるかを決める欄（メインと「歴史」に出す）
import { ask } from './ask';
import { careerOf, decideHall } from '../core/career';
import { fullName } from '../core/labels';
import type { World } from '../core/season/types';
import { app } from './app';
import { esc } from './common';
import { faceOf } from './face';

export function hallDecision(w: World): string {
  const list = w.records?.pending ?? [];
  if (!list.length) return '';
  return `<h2>殿堂の候補</h2>${list.map(({ player: p, no }) => {
    const c = careerOf(w, p);
    const line = p.pitch ? `通算${c.pitch.w}勝・${c.pitch.sv}セーブ・${c.pitch.hld}ホールド` : `通算${c.bat.h.toLocaleString()}安打・${c.bat.hr}本塁打・${c.bat.sb}盗塁`;
    return `<div class="card"><div class="face-row">${faceOf(p, 72)}<div class="grow"><b><span class="pl-link" role="button" tabindex="0" data-player="${p.id}">${esc(fullName(p))}</span></b>${no != null ? `　背番号${no}` : ''}<div class="small">${line}</div><p class="small">引退した名選手です。殿堂に迎えますか？</p></div></div>
      ${no != null ? `<label class="small"><input type="checkbox" data-hall-no="${p.id}"> 背番号${no}を永久欠番にする（ほかの選手は使えなくなります）</label>` : ''}
      <div class="bc-go2"><button data-hall-yes="${p.id}">殿堂に迎える</button><button class="sub" data-hall-skip="${p.id}">見送る</button></div></div>`;
  }).join('')}`;
}

export function bindHall(el: HTMLElement, w: World): void {
  el.querySelectorAll<HTMLElement>('[data-hall-yes]').forEach((b) => b.addEventListener('click', () => {
    const id = Number(b.dataset.hallYes);
    decideHall(w, id, true, !!el.querySelector<HTMLInputElement>(`[data-hall-no="${id}"]`)?.checked);
    app.refresh();
  }));
  el.querySelectorAll<HTMLElement>('[data-hall-skip]').forEach((b) => b.addEventListener('click', async () => {
    if (!await ask('殿堂入りを見送りますか？（あとから入れることはできません）')) return;
    decideHall(w, Number(b.dataset.hallSkip), false, false);
    app.refresh();
  }));
}
