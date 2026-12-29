// 「ロッカー」→「方針」の、作戦の頻度を選ぶ欄と、今年の結果
import { OP_LEVELS, OP_NORMAL, OPS, type OpKey, type OpLevel } from '../config/ops';
import type { World } from '../core/season/types';
import type { Tactics } from '../core/types';
import { app } from './app';

const rate = (ok: number, n: number) => `${Math.round((ok / n) * 100)}%`;

/** 今年の一軍での結果 */
function resultOf(w: World, key: OpKey): string {
  const x = w.season.ops?.[key];
  if (!x?.n) return '今年はまだありません';
  switch (key) {
    case 'bunt': case 'steal': return `今年 ${x.n}回・成功${x.ok}回（${rate(x.ok, x.n)}）`;
    case 'hnr': return `今年 ${x.n}回・走者が進んだ${x.ok}回（${rate(x.ok, x.n)}）`;
    case 'ph': return `今年 ${x.n}人・${x.ab ?? 0}打数${x.ok}安打${x.ab ? `（打率${(x.ok / x.ab).toFixed(3).replace(/^0/, '')}）` : ''}`;
    case 'pr': return `今年 ${x.n}人・ホームにかえった${x.ok}人`;
    default: return `今年 ${x.n}回`;
  }
}

export function opsCard(w: World, t: Tactics): string {
  const changed = OPS.some(({ key }) => (t.ops?.[key] ?? OP_NORMAL) !== OP_NORMAL);
  return `<div class="card"><p><b>作戦の頻度</b></p>
    <p class="muted small">一軍の試合で、それぞれの作戦をどのくらい使うかを決めます。だれを使うかは、控えの中から自動で選びます。退いた選手は、その試合には戻れません。すぐに反映されます。</p>
    ${OPS.map(({ key, name, note }) => {
      const now = t.ops?.[key] ?? OP_NORMAL;
      return `<div class="op-row"><div class="op-head"><b>${name}</b><span class="muted small">${resultOf(w, key)}</span></div>
        <div class="seg op-seg" role="group" aria-label="${name}の頻度">${OP_LEVELS.map((x) => `<button data-op="${key}" data-lv="${x.v}" class="${now === x.v ? 'on' : ''}" aria-pressed="${now === x.v}">${x.name}</button>`).join('')}</div>
        <p class="muted small">${note}</p></div>`;
    }).join('')}
    <button class="sub" id="op-reset" style="width:100%" ${changed ? '' : 'disabled'}>全部「ふつう」に戻す</button></div>`;
}

export function bindOps(el: HTMLElement, t: Tactics): void {
  el.querySelectorAll<HTMLElement>('[data-op]').forEach((b) => b.addEventListener('click', () => {
    (t.ops ??= {})[b.dataset.op as OpKey] = Number(b.dataset.lv) as OpLevel;
    app.refresh();
  }));
  el.querySelector('#op-reset')?.addEventListener('click', () => { delete t.ops; app.refresh(); });
}
