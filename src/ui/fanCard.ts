// ファンの増減の表：理由ごとに、コア層とライト層
import type { FanRow } from '../core/fanLog';

const n = (v: number) => (v ? `<span class="${v > 0 ? 'win' : 'lose'}">${v > 0 ? '+' : '−'}${Math.abs(v).toLocaleString()}</span>` : '<span class="muted">-</span>');

/** from と to は [コア層, ライト層] */
export function fanTable(from: [number, number], to: [number, number], rows: FanRow[]): string {
  const d = [to[0] - from[0], to[1] - from[1]];
  return `<table class="box fan-table"><tr><th class="tl">理由</th><th>コア層</th><th>ライト層</th></tr>
    ${rows.map((r) => `<tr class="${r.cause === 'move' ? 'fan-move' : ''}"><td class="tl">${r.label}</td><td>${n(r.core)}</td><td>${n(r.light)}</td></tr>`).join('')}
    <tr class="fan-sum"><td class="tl"><b>増減の合計</b></td><td><b>${n(d[0])}</b></td><td><b>${n(d[1])}</b></td></tr>
    <tr><td class="tl">人数</td><td class="small">${from[0].toLocaleString()}<br>→ <b>${to[0].toLocaleString()}</b></td><td class="small">${from[1].toLocaleString()}<br>→ <b>${to[1].toLocaleString()}</b></td></tr></table>`;
}
