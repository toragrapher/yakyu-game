// チーム分析の画面：年齢の散布図と、能力の多角形（リーグ平均との比較）
import { faceOf } from './face';
import { LEAGUE_NAMES } from '../config/league';
import { compareLeague, type AxisCompare } from '../core/analysis';
import { fullName } from '../core/labels';
import { overall, potentialOverall } from '../core/ratings';
import type { World } from '../core/season/types';
import type { Player } from '../core/types';
import { app } from './app';
import { outlookCard } from './outlook';
import { abilityLine, esc, posShort, rankBadge } from './common';

type Level = 'all' | 'first' | 'farm';
type Pos = 'all' | 'P' | 'C' | 'IF' | 'OF';
let level: Level = 'all';
let pos: Pos = 'all';
let picked: number | null = null;

/** 点の種類：色はロッカーのカードと同じ。文字でも見分けられるようにする */
const KINDS = [
  { cls: 'lk-sp', mark: '先', label: '先発' }, { cls: 'lk-rp', mark: '中', label: '中継ぎ' }, { cls: 'lk-cl', mark: '抑', label: '抑え' },
  { cls: 'lk-c', mark: '捕', label: '捕手' }, { cls: 'lk-if', mark: '内', label: '内野' }, { cls: 'lk-of', mark: '外', label: '外野' },
] as const;
const kindOf = (p: Player) => KINDS[p.mainPos === 'P' ? { SP: 0, RP: 1, CL: 2 }[p.role!] : p.mainPos === 'C' ? 3 : p.mainPos === 'OF' ? 5 : 4];
const groupOf = (p: Player): Pos => (p.mainPos === 'P' ? 'P' : p.mainPos === 'C' ? 'C' : p.mainPos === 'OF' ? 'OF' : 'IF');

const W = 340;
const H = 300;
const PAD = { l: 28, r: 10, t: 10, b: 26 };

function scatter(list: Player[], all: Player[]): string {
  // 目盛りは全選手で決めて、絞り込んでも動かないようにする
  const ages = all.map((p) => p.age);
  const vals = all.map((p) => overall(p));
  const a0 = Math.min(18, ...ages) - 0.8;
  const a1 = Math.max(36, ...ages) + 0.8;
  const v0 = Math.max(0, Math.floor(Math.min(40, ...vals) / 10) * 10);
  const v1 = Math.min(100, Math.ceil(Math.max(80, ...vals) / 10) * 10);
  const x = (a: number) => PAD.l + ((a - a0) / (a1 - a0)) * (W - PAD.l - PAD.r);
  const y = (v: number) => H - PAD.b - ((v - v0) / (v1 - v0)) * (H - PAD.t - PAD.b);
  let grid = '';
  for (let v = v0; v <= v1; v += 10) grid += `<line x1="${PAD.l}" x2="${W - PAD.r}" y1="${y(v)}" y2="${y(v)}"/><text x="${PAD.l - 5}" y="${y(v) + 3.5}" text-anchor="end">${v}</text>`;
  for (let a = 20; a <= a1; a += 5) grid += `<line x1="${x(a)}" x2="${x(a)}" y1="${PAD.t}" y2="${H - PAD.b}"/><text x="${x(a)}" y="${H - PAD.b + 13}" text-anchor="middle">${a}歳</text>`;
  // 同じ年齢の選手が重なりすぎないよう、IDで少しだけ左右にずらす
  const dot = (p: Player) => {
    const k = kindOf(p);
    const cx = x(p.age + ((p.id % 5) - 2) * 0.13);
    const cy = y(overall(p));
    return `<g class="sc-dot ${k.cls} ${picked === p.id ? 'on' : ''}" data-dot="${p.id}" role="button" aria-label="${esc(fullName(p))} ${p.age}歳 総合${Math.round(overall(p))}"><circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${picked === p.id ? 10 : 7.5}"/><text x="${cx.toFixed(1)}" y="${(cy + 3.2).toFixed(1)}" text-anchor="middle">${k.mark}</text></g>`;
  };
  // 選んだ選手は一番上に描く
  const sorted = list.slice().sort((a, b) => Number(a.id === picked) - Number(b.id === picked) || overall(a) - overall(b));
  return `<svg class="sc" viewBox="0 0 ${W} ${H}"><g class="sc-grid">${grid}</g>${sorted.map(dot).join('')}</svg>`;
}

function radar(rows: AxisCompare[]): string {
  const cx = 170;
  const cy = 132;
  const R = 92;
  // 差が見えるように、内側と外側の点を、比べる値の範囲に合わせる（10点きざみ）
  const vals = rows.flatMap((r) => [r.mine, r.average]);
  const lo = Math.max(0, Math.floor((Math.min(...vals) - 8) / 10) * 10);
  const hi = Math.min(100, Math.ceil((Math.max(...vals) + 3) / 10) * 10);
  const pt = (i: number, v: number) => {
    const r = (Math.max(0.04, Math.min(1, (v - lo) / (hi - lo)))) * R;
    const a = -Math.PI / 2 + (Math.PI * 2 * i) / rows.length;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const;
  };
  const poly = (f: (r: AxisCompare) => number) => rows.map((r, i) => pt(i, f(r)).map((n) => n.toFixed(1)).join(',')).join(' ');
  const rings = Array.from({ length: (hi - lo) / 10 }, (_, i) => lo + (i + 1) * 10).map((v) => `<polygon class="rd-ring" points="${poly(() => v)}"/>`).join('');
  const spokes = rows.map((_, i) => { const [px, py] = pt(i, hi); return `<line class="rd-ring" x1="${cx}" y1="${cy}" x2="${px.toFixed(1)}" y2="${py.toFixed(1)}"/>`; }).join('');
  const labels = rows.map((r, i) => {
    const [px, py] = pt(i, hi);
    const dx = px - cx;
    return `<text x="${(px + Math.sign(Math.round(dx)) * 8).toFixed(1)}" y="${(py + (Math.abs(dx) < 1 ? (py < cy ? -8 : 17) : 4)).toFixed(1)}" text-anchor="${Math.abs(dx) < 1 ? 'middle' : dx > 0 ? 'start' : 'end'}">${r.label} <tspan class="rd-v">${Math.round(r.mine)}</tspan></text>`;
  }).join('');
  return `<svg class="rd" viewBox="0 0 340 262" role="img" aria-label="チームの能力とリーグ平均の比較">${rings}${spokes}<polygon class="rd-avg" points="${poly((r) => r.average)}"/><polygon class="rd-me" points="${poly((r) => r.mine)}"/>${labels}</svg>`;
}

function detail(w: World): string {
  const p = w.players.find((x) => x.id === picked && x.teamId === w.userTeamId && !x.retired);
  if (!p) return '<p class="muted small">点を押すと、選手の名前と能力が出ます。</p>';
  return `<div class="sc-detail ${kindOf(p).cls}"><div class="face-row">${faceOf(p, 72)}<div class="grow"><b>${esc(fullName(p))}</b> <span class="small">${posShort(p)}・${p.age}歳・${p.level === 'first' ? '一軍' : '二軍'}${p.contract === 'ikusei' ? '（育成）' : ''}</span>
    <div class="abil">${abilityLine(p)} <span>将来性${rankBadge(potentialOverall(p))}</span></div></div></div></div>`;
}

export function renderAnalysis(el: HTMLElement): void {
  const w = app.world!;
  const all = w.players.filter((p) => p.teamId === w.userTeamId && !p.retired);
  const list = all.filter((p) => (level === 'all' || p.level === level) && (pos === 'all' || groupOf(p) === pos));
  const rows = compareLeague(w);
  const league = w.teams.find((t) => t.id === w.userTeamId)!.league;
  const avgAge = (xs: Player[]) => (xs.length ? (xs.reduce((s, p) => s + p.age, 0) / xs.length).toFixed(1) : '-');
  const seg = <T extends string>(name: string, cur: T, items: [T, string][]) => `<div class="seg">${items.map(([k, l]) => `<button class="${cur === k ? 'on' : ''}" data-${name}="${k}">${l}</button>`).join('')}</div>`;
  const best = rows.slice().sort((a, b) => (b.mine - b.average) - (a.mine - a.average));
  const sign = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`;
  el.innerHTML = `
    <h1>チーム分析</h1>
    <h2>能力とリーグ平均</h2>
    <div class="card">
      ${radar(rows)}
      <div class="rd-legend"><span><i class="me"></i>自球団</span><span><i class="avg"></i>${LEAGUE_NAMES[league]}の平均</span></div>
      <p class="small">強み：<b class="up">${best[0].label}</b>（平均${sign(best[0].mine - best[0].average)}）　弱み：<b class="down">${best.at(-1)!.label}</b>（平均${sign(best.at(-1)!.mine - best.at(-1)!.average)}）</p>
      <table class="box"><tr><th class="tl">項目</th><th>自球団</th><th>平均</th><th>差</th><th>順位</th></tr>
      ${rows.map((r) => { const d = Math.round(r.mine * 10) / 10 - Math.round(r.average * 10) / 10; return `<tr><td class="tl">${r.label}</td><td><b>${r.mine.toFixed(1)}</b></td><td>${r.average.toFixed(1)}</td><td class="${d >= 0 ? 'up' : 'down'}">${sign(d)}</td><td>${r.rank}位<span class="muted small">/${r.teams}</span></td></tr>`; }).join('')}</table>
      <p class="muted small">巧打・長打・走塁・守備は総合の高い野手9人、先発は6人、救援は7人の平均です。図の内側と外側の点は、差が見やすいように自動で変わります。</p>
    </div>
    <h2>3年後の戦力図</h2>${outlookCard(w)}
    <h2>年齢と総合</h2>
    ${seg('lv', level, [['all', '全員'], ['first', '一軍'], ['farm', '二軍']])}
    ${seg('ps', pos, [['all', '全員'], ['P', '投手'], ['C', '捕手'], ['IF', '内野'], ['OF', '外野']])}
    <div class="card">
      <div class="small">${list.length}人　平均年齢 <b>${avgAge(list)}歳</b>${pos === 'all' ? `　<span class="muted">投手 ${avgAge(list.filter((p) => p.mainPos === 'P'))}歳・野手 ${avgAge(list.filter((p) => p.mainPos !== 'P'))}歳</span>` : ''}</div>
      ${scatter(list, all)}
      <div class="sc-legend">${KINDS.map((k) => `<span class="${k.cls}"><i>${k.mark}</i>${k.label}</span>`).join('')}</div>
      ${detail(w)}
      <p class="muted small">横が年齢、縦が総合です。右下に多いポジションは、若返りが必要です。</p>
    </div>`;
  const on = (sel: string, fn: (b: HTMLElement) => void) => el.querySelectorAll<HTMLElement>(sel).forEach((b) => b.addEventListener('click', () => { fn(b); app.refresh(); }));
  on('[data-lv]', (b) => { level = b.dataset.lv as Level; });
  on('[data-ps]', (b) => { pos = b.dataset.ps as Pos; });
  // 点は小さいので、押した場所から一番近い点を選ぶ
  el.querySelector<SVGSVGElement>('.sc')?.addEventListener('click', (e) => {
    const box = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
    const [px, py] = [((e.clientX - box.left) / box.width) * W, ((e.clientY - box.top) / box.height) * H];
    let best: { id: number; d: number } | null = null;
    for (const g of el.querySelectorAll<SVGGElement>('[data-dot]')) {
      const c = g.querySelector('circle')!;
      const d = Math.hypot(Number(c.getAttribute('cx')) - px, Number(c.getAttribute('cy')) - py);
      if (d < 22 && (!best || d < best.d)) best = { id: Number(g.dataset.dot), d };
    }
    picked = best && best.id !== picked ? best.id : null;
    app.refresh();
  });
}
