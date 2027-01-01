// オフの準備の表示：ホームの一覧、球団の各タブの完了ボタン、メニューとタブに出す残りの数
import { ask, tell } from './ask';
import { PRICE_NAME } from '../config/revenue';
import { defaultPrices } from '../core/gate';
import { SEATS } from '../config/gate';
import { emptyCoaches, markOffTodo, offTodoLeft, offTodoProblem, offTodos, offTodoWarning, type OffTodo } from '../core/offTodo';
import { parkOf } from '../core/ballpark';
import { returnOffer } from '../core/owner';
import { promoOf } from '../core/promo';
import { currentNaming, currentSponsor, currentTv, pendingContracts } from '../core/revenue';
import type { OffTodoKey, World } from '../core/season/types';
import { coachCost } from '../core/training';
import { app } from './app';
import { openClubTab, type ClubTab } from './club';
import { esc } from './common';
import { fold } from './fold';
import { moneyLabel } from './money';
import { readMoney } from './moneyInput';

const TAB: Record<OffTodoKey, ClubTab> = { coach: 'training', park: 'park', contract: 'sales', fans: 'sales', ticket: 'money', return: 'money' };

/** 今の様子を1行で */
function nowText(w: World, key: OffTodoKey): string {
  if (key === 'coach') {
    const n = emptyCoaches(w).length;
    return `${n ? `<span class="ot-wait">空き${n}人</span>` : '空きなし'}・年俸の合計 ${moneyLabel(coachCost(w))}`;
  }
  if (key === 'park') {
    const p = parkOf(w);
    const list = [...(p?.build ? [`新球場を建設中（${p.build.open}年から）`] : []), ...(p?.works ?? []).map((x) => x.name)];
    return list.length ? `工事中：${list.map(esc).join('、')}` : '工事の予定なし';
  }
  if (key === 'contract') {
    const wait = pendingContracts(w);
    const have = [currentTv(w) ? '放映権' : '', currentSponsor(w) ? 'スポンサー' : '', currentNaming(w) ? '命名権' : ''].filter(Boolean);
    return [wait.length ? `<span class="ot-wait">まだ選んでいない：${wait.join('・')}</span>` : '', have.length ? `契約あり：${have.join('・')}` : ''].filter(Boolean).join('　');
  }
  if (key === 'fans') {
    const p = promoOf(w);
    const lv = (n = 0) => (n ? `${n}段` : 'なし');
    return `シート${PRICE_NAME[w.revenue?.seat ?? 'mid']}・会費${PRICE_NAME[w.revenue?.club ?? 'mid']}・広告${lv(p?.ad)}・地域${lv(p?.local)}・アカデミー${lv(p?.academy)}`;
  }
  if (key === 'return') return `満額 ${moneyLabel(returnOffer(w)!.full)}`;
  const std = defaultPrices();
  const now = w.ticketPrices ?? std;
  return SEATS.every((s) => now[s.key] === std[s.key]) ? '初めの値段のまま' : SEATS.map((s) => `${s.name.replace('席', '')} ${now[s.key].toLocaleString()}円`).join('・');
}

/** 項目名（折り返すときは「・」の後ろで切る） */
const nameHtml = (x: OffTodo) => x.name.replace(/・/g, '・<wbr>');
const btn = (x: OffTodo) => (x.done ? `<button class="sub" data-ot-undo="${x.key}">戻す</button>` : `<button data-ot-done="${x.key}">完了</button>`);

/** ホームの一覧：残っているものだけを出す（全部完了したら消える） */
export function offTodoCard(w: World): string {
  const list = offTodoLeft(w);
  if (!list.length) return '';
  return fold('offTodo', 'オフの準備', `${list.map((x) => `<div class="ot-row"><div class="ot-body"><b>${nameHtml(x)}</b><div class="small muted">${nowText(w, x.key)}</div></div>
      <div class="ot-btns"><button class="sub" data-ot-open="${x.key}">開く</button>${btn(x)}</div></div>`).join('')}`, { open: true, note: `残り${list.length}件`, cls: 'ot-card' });
}

/** 球団の画面に置く完了ボタン */
export function offTodoBar(w: World, ...keys: OffTodoKey[]): string {
  return offTodos(w).filter((x) => keys.includes(x.key)).map((x) => (x.done ? `<div class="small muted ot-fin">✓ ${nameHtml(x)}は完了済み ${btn(x)}</div>` : `<div class="card ot-bar"><div class="ot-body"><span class="small muted">オフの準備</span><div><b>${nameHtml(x)}</b></div></div>${btn(x)}</div>`)).join('');
}
/** そのタブに属する項目の完了ボタン */
export const offTabBar = (w: World, tab: ClubTab) => offTodoBar(w, ...(Object.keys(TAB) as OffTodoKey[]).filter((k) => TAB[k] === tab));

/** 残りの数の印（メニュー全体、またはタブごと） */
export function offTodoCount(w: World, tab?: ClubTab): string {
  const n = offTodoLeft(w).filter((x) => !tab || TAB[x.key] === tab).length;
  return n ? `<span class="nav-count ${tab ? 'tab-count' : ''}" aria-label="オフの準備 残り${n}件">${n}</span>` : '';
}

/** 開幕のボタンの上に出す、進めない理由 */
export function offTodoStop(w: World): string {
  const why = offTodoProblem(w);
  return why ? `<p class="small ot-stop">${why}。<br>上の「オフの準備」で「完了」を押すと、開幕へ進めます。</p>` : '';
}

/** 入力したまま、まだ決めていないチケットの値段があるか */
function unsavedPrice(w: World): boolean {
  const now = w.ticketPrices ?? defaultPrices();
  return [...document.querySelectorAll<HTMLInputElement>('[data-price]')].some((x) => readMoney(x.value) !== now[x.dataset.price as keyof typeof now]);
}

export function bindOffTodo(el: HTMLElement, w: World): void {
  const on = (sel: string, fn: (b: HTMLElement) => void) => el.querySelectorAll<HTMLElement>(sel).forEach((b) => b.addEventListener('click', () => { if (!app.busy) fn(b); }));
  on('[data-ot-done]', async (b) => {
    const key = b.dataset.otDone as OffTodoKey;
    if (key === 'ticket' && unsavedPrice(w)) {
      tell('入力した値段が、まだ決まっていません。\n先に「この値段に決める」を押してください。');
      document.querySelector('#price-save')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const warn = offTodoWarning(w, key);
    if (warn && !await ask(`${warn}\nこのまま完了にしますか？`)) return;
    markOffTodo(w, key, true);
    app.refresh();
  });
  on('[data-ot-undo]', (b) => { markOffTodo(w, b.dataset.otUndo as OffTodoKey, false); app.refresh(); });
  on('[data-ot-open]', (b) => {
    const key = b.dataset.otOpen as OffTodoKey;
    openClubTab(TAB[key]);
    app.screen = 'club';
    app.refresh();
    document.querySelector(`#ot-${key}`)?.scrollIntoView({ block: 'start' });
  });
}
