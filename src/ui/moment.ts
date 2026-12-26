// 覚醒や移籍の結果など、大きな出来事を画面いっぱいに見せる
import type { World } from '../core/season/types';
import { app } from './app';
import { esc } from './common';
import { faceOf } from './face';

/** 見せていない出来事があれば、1件ずつ出す（メインを描いたときに呼ぶ） */
export function showMoments(w: World): void {
  if (app.busy || document.querySelector('.mo-over')) return;
  const m = w.moments?.[0];
  if (!m) return;
  const p = w.players.find((x) => x.id === m.playerId);
  const done = () => { w.moments = w.moments!.slice(1); };
  if (!p) { done(); return showMoments(w); }
  const root = document.createElement('div');
  root.className = `lv mo-over mo-${m.kind}`;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', m.title);
  root.innerHTML = `<div class="lv-in mo-in"><div class="mo-title">${esc(m.title)}</div><div class="mo-face">${faceOf(p, 150)}</div>
    ${m.lines.map((t, i) => `<div class="${i ? 'small muted' : 'mo-line'}">${esc(t)}</div>`).join('')}
    ${m.say ? `<div class="mo-say">${esc(m.say)}</div>` : ''}
    <button id="mo-close" style="width:100%;margin-top:18px">閉じる</button></div>`;
  document.body.append(root);
  document.body.classList.add('lv-open');
  root.querySelector('#mo-close')!.addEventListener('click', () => {
    root.remove();
    done();
    if (!document.querySelector('.lv')) document.body.classList.remove('lv-open');
    // 残りがあれば続けて出す。見せたことも保存する
    app.refresh();
  });
}
