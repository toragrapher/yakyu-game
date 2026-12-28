// 優先して使う選手に入れる・外すボタン（ロッカーと選手のページ）
import { PRIORITY_MAX } from '../config/priority';
import { isPriority, togglePriority } from '../core/priority';
import type { World } from '../core/season/types';
import type { Player } from '../core/types';
import { app } from './app';

export const priorityMark = (w: World, p: Player): string => (p.teamId === w.userTeamId && isPriority(w, p) ? '<span class="pri">優</span>' : '');

export function priorityBox(w: World, p: Player): string {
  if (p.teamId !== w.userTeamId || p.retired || p.contract !== 'roster') return '';
  const on = isPriority(w, p);
  const n = w.players.filter((x) => x.teamId === w.userTeamId && !x.retired && isPriority(w, x)).length;
  return `<div class="pr-box small"><button class="${on ? '' : 'sub'}" data-pri="${p.id}" aria-pressed="${on}">${on ? '優先して使う：オン' : '優先して使う'}</button><span class="muted">${on ? '二軍に落ちにくく、自動のスタメンや先発に選ばれやすくなっています' : '二軍に落ちにくくなります'}（${n}/${PRIORITY_MAX}人）</span></div>`;
}
export function bindPriority(el: HTMLElement, w: World, done: () => void): void {
  el.querySelectorAll<HTMLElement>('[data-pri]').forEach((b) => b.addEventListener('click', () => {
    const why = togglePriority(w, Number(b.dataset.pri));
    if (why) return alert(why);
    // 自動で組んだスタメンや先発に、すぐ反映する（動かしている途中なら、そのまま残す）
    if (app.locker && !app.locker.dirty) app.locker = null;
    done();
  }));
}
