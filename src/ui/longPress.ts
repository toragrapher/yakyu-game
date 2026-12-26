// 長押しで選手のページを開く：選手の行（顔や名前の入った行）ならどこでもよい。
// ロッカールームのカードは入れ替えの長押しと重なるので、dnd.ts の側で扱う（動かさずに離すと開く）
import { app } from './app';
import { showPlayer } from './playerPage';

const HOLD_MS = 480;
const MOVE_PX = 10;
const ROWS = '.prow, tr, .tile, .mv-row, .near, .card';
/** 長押しのあとに来る「押した」を1回だけ無視する期限 */
let ignoreClickUntil = 0;
/** 指を離した直後の「押した」で、開いたばかりの画面のボタンが押されないようにする */
export function swallowClick(ms = 600): void {
  ignoreClickUntil = Date.now() + ms;
}

/** 押した場所の行にいる選手。行に2人以上いるときは、押した選手そのものだけ */
function playerAt(target: Element): number | null {
  const direct = target.closest('[data-player]');
  const row = direct ?? target.closest(ROWS);
  if (!row) return null;
  const ids = direct ? [direct.getAttribute('data-player')] : [...new Set([...row.querySelectorAll('[data-player]')].map((x) => x.getAttribute('data-player')))];
  if (ids.length !== 1) return null;
  const id = Number(ids[0]);
  return app.world?.players.some((p) => p.id === id && p.teamId != null && !p.retired) ? id : null;
}

export function installLongPress(): void {
  let timer: number | null = null;
  let x = 0;
  let y = 0;
  let row: Element | null = null;
  let held = false;
  const release = () => { if (held) swallowClick(); held = false; };
  const cancel = () => {
    if (timer != null) clearTimeout(timer);
    timer = null;
    row?.classList.remove('lp-hold');
    row = null;
  };
  const start = (target: Element, px: number, py: number) => {
    cancel();
    if (app.busy || target.closest('.pp-over, .ds-overlay, [data-slot], input:not([type=checkbox]), select, button, a, summary')) return;
    const id = playerAt(target);
    if (id == null) return;
    x = px;
    y = py;
    row = target.closest(ROWS) ?? target;
    row.classList.add('lp-hold');
    timer = window.setTimeout(() => {
      cancel();
      // 指を離すまで待ち、離してから少しの間も無視する
      held = true;
      swallowClick(60000);
      window.getSelection()?.removeAllRanges();
      showPlayer(id);
    }, HOLD_MS);
  };
  const move = (px: number, py: number) => { if (timer != null && Math.hypot(px - x, py - y) > MOVE_PX) cancel(); };
  let lastTouch = 0;
  document.addEventListener('touchstart', (e) => { lastTouch = Date.now(); if (e.touches.length > 1) return cancel(); start(e.target as Element, e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
  document.addEventListener('touchmove', (e) => move(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
  document.addEventListener('touchend', () => { lastTouch = Date.now(); release(); cancel(); });
  document.addEventListener('touchcancel', () => { release(); cancel(); });
  document.addEventListener('scroll', cancel, { passive: true, capture: true });
  document.addEventListener('mousedown', (e) => { if (e.button === 0 && Date.now() - lastTouch > 1000) start(e.target as Element, e.clientX, e.clientY); });
  document.addEventListener('mousemove', (e) => move(e.clientX, e.clientY));
  document.addEventListener('mouseup', () => { release(); cancel(); });
  // 長押しのメニューや文字の選択を出さない
  document.addEventListener('contextmenu', (e) => { if (playerAt(e.target as Element) != null) e.preventDefault(); });
  window.addEventListener('click', (e) => {
    if (Date.now() > ignoreClickUntil) return;
    ignoreClickUntil = 0;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
}
