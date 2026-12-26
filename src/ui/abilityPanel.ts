// 選手のページの「能力と推移」「ポジション適性」
import { abilityTrend, type AbilityTrend } from '../core/abilityLog';
import { POS_LABEL, ROLE_LABEL } from '../core/labels';
import { pitcherOverall } from '../core/ratings';
import { fitAt } from '../core/sim/lineup';
import type { World } from '../core/season/types';
import type { FieldPos, PitcherRole, Player } from '../core/types';
import { rankBadge } from './common';

const W = 150;
const H = 40;
const PAD = 5;

/** 全部の行で同じ縦の範囲（いちばん低い値と高い値が入る、10刻み。最低でも20の幅） */
function rangeOf(t: AbilityTrend): [number, number] {
  const all = t.rows.flatMap((r) => r.values);
  let lo = Math.floor((Math.min(...all) - 2) / 10) * 10;
  let hi = Math.ceil((Math.max(...all) + 2) / 10) * 10;
  if (hi - lo < 20) { lo -= 10; hi = lo + 30; }
  return [Math.max(0, lo), Math.min(100, hi)];
}

const signed = (d: number) => (d ? `<span class="${d > 0 ? 'ab-up' : 'ab-down'}">${d > 0 ? '▲' : '▼'}${Math.abs(d)}</span>` : '<span class="muted">±0</span>');

/** 能力と推移（自球団の選手だけ）。1つの能力につき1行で、縦の目盛りはそろえる */
export function abilityPanel(w: World, p: Player): string {
  const t = abilityTrend(w, p);
  const [lo, hi] = rangeOf(t);
  const [a, b] = [t.at[0], t.at.at(-1)!];
  const x = (v: number) => PAD + ((v - a) / Math.max(0.01, b - a)) * (W - PAD * 2);
  const y = (v: number) => H - PAD - ((v - lo) / (hi - lo)) * (H - PAD * 2);
  const xs = t.at.map(x);
  const grid = Array.from({ length: (hi - lo) / 10 + 1 }, (_, i) => lo + i * 10).map((v) => `<line class="ab-grid" x1="0" x2="${W}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/>`).join('');
  const row = (r: AbilityTrend['rows'][number]) => {
    const v = r.values.at(-1)!;
    return `<div class="ab-row"><div class="ab-name">${r.name}</div>
      <div class="ab-now">${r.name === '総合' ? '' : rankBadge(v)}<b data-ab-v>${v}</b></div>
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${grid}<line class="ab-cross" x1="-9" x2="-9" y1="0" y2="${H}"/>
        <polyline class="ab-line" points="${r.values.map((q, i) => `${xs[i].toFixed(1)},${y(q).toFixed(1)}`).join(' ')}"/><line class="ab-dot" x1="${xs.at(-1)!.toFixed(1)}" x2="${xs.at(-1)!.toFixed(1)}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/></svg>
      <div class="ab-diff" title="記録の始まりからの変化">${signed(v - r.values[0])}</div></div>`;
  };
  // 総合を先頭に出す
  const rows = [t.rows.at(-1)!, ...t.rows.slice(0, -1)];
  const table = `<details><summary class="small">数字で見る</summary><div class="scroll"><table class="box pp-table"><tr><th class="tl">時期</th>${rows.map((r) => `<th>${r.name}</th>`).join('')}</tr>
    ${t.labels.map((l, i) => `<tr><td class="tl">${l}</td>${rows.map((r) => `<td>${r.values[i]}</td>`).join('')}</tr>`).join('')}</table></div></details>`;
  return `<div class="ab-panel" data-ab='${JSON.stringify({ x: xs.map((v) => v / W), l: t.labels, v: rows.map((r) => r.values) })}'>
    <div class="ab-head small"><span data-ab-when>今</span><span class="muted">${t.labels[0]}から</span></div>
    <div class="ab-rows">${rows.map(row).join('')}</div>
    <div class="ab-row ab-axis small muted"><span></span><span></span><div><span>${t.labels[0]}</span><span>今</span></div><span></span></div>
    <p class="muted small">縦の目盛りは${lo}〜${hi}で、どの能力も同じです。グラフをなぞると、その時期の数字が出ます。${t.labels.length <= 2 ? '毎年の開幕と、シーズン中は月ごとに記録されていきます。' : ''}</p>${table}</div>`;
}

/** グラフをなぞると、いちばん近い時期の数字を出す。離すと今に戻す */
export function bindAbilityPanel(root: HTMLElement): void {
  const el = root.querySelector<HTMLElement>('.ab-panel');
  if (!el) return;
  const d = JSON.parse(el.dataset.ab!) as { x: number[]; l: string[]; v: number[][] };
  const svgs = [...el.querySelectorAll('svg')];
  const nums = [...el.querySelectorAll<HTMLElement>('[data-ab-v]')];
  const badges = nums.map((n) => n.previousElementSibling as HTMLElement | null);
  const when = el.querySelector<HTMLElement>('[data-ab-when]')!;
  const show = (i: number, cross: boolean) => {
    when.textContent = d.l[i];
    el.classList.toggle('ab-past', cross && i < d.l.length - 1);
    nums.forEach((n, k) => {
      n.textContent = String(d.v[k][i]);
      if (badges[k]) badges[k]!.outerHTML = rankBadge(d.v[k][i]);
      badges[k] = n.previousElementSibling as HTMLElement | null;
    });
    svgs.forEach((s) => { const c = s.querySelector('.ab-cross')!; const x = cross ? d.x[i] * W : -9; c.setAttribute('x1', String(x)); c.setAttribute('x2', String(x)); });
  };
  const at = (e: PointerEvent) => {
    const box = svgs[0].getBoundingClientRect();
    const x = (e.clientX - box.left) / box.width;
    show(d.x.reduce((best, v, i) => (Math.abs(v - x) < Math.abs(d.x[best] - x) ? i : best), 0), true);
  };
  const area = el.querySelector<HTMLElement>('.ab-rows')!;
  area.addEventListener('pointerdown', at);
  area.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons || e.pressure) at(e); });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) area.addEventListener(ev, () => show(d.l.length - 1, false));
}

const FIELD: FieldPos[] = ['C', '1B', '2B', '3B', 'SS', 'OF'];
/** 守備位置ごとの適性。投手は、役割ごとの力（自球団の選手だけ） */
export function fitPanel(p: Player, mine: boolean): string {
  if (p.pitch) {
    if (!mine) return '';
    const roles: PitcherRole[] = ['SP', 'RP', 'CL'];
    return `<h2>役割の適性</h2><div class="card"><div class="fit-grid three">${roles.map((r) => `<div class="fit-cell ${p.role === r ? 'main' : ''}"><span class="small">${ROLE_LABEL[r]}</span>${rankBadge(pitcherOverall(p.pitch!, r))}<span class="small muted">${p.role === r ? '本職' : '&nbsp;'}</span></div>`).join('')}</div>
      <p class="muted small">今の能力を、それぞれの役割で使ったときの力です。</p></div>`;
  }
  const word = (v: number, main: boolean) => (main ? ['◎', '本職', 'main'] : v >= 60 ? ['○', '守れる', 'ok'] : v >= 40 ? ['△', '不慣れ', 'so'] : ['×', '不向き', 'ng']);
  return `<h2>ポジション適性</h2><div class="card"><div class="fit-grid">${FIELD.map((f) => {
    const [mark, text, cls] = word(fitAt(p, f), p.mainPos === f);
    return `<div class="fit-cell ${cls}"><span class="small">${POS_LABEL[f]}</span><b>${mark}</b><span class="small muted">${text}</span></div>`;
  }).join('')}</div></div>`;
}
