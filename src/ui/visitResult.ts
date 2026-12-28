// 視察の結果：どの能力がわかったかを、視察の前と後で並べて見せる
import { ABILITY_NAME } from '../core/abilities';
import type { AbilityKey } from '../config/camp';
import { scoutReport, seenCount, visit, visitsLeftThisMonth, widthFactor, type ScoutReport } from '../core/draft';
import { fullName } from '../core/labels';
import type { World } from '../core/season/types';
import { app } from './app';
import { esc, posShort } from './common';
import { faceOf } from './face';
import { rankRangeBadge, SEEN_NOTE } from './report';

type Range = [number, number];
const DOTS = 5;

/** 視察して、結果の画面を開く */
export function visitAndShow(w: World, id: number): void {
  const d = w.draft!;
  const p = d.candidates.find((c) => c.id === id);
  if (!p) return;
  const k = widthFactor(w, p);
  const before: ScoutReport = scoutReport(d, p, k);
  const why = visit(w, id);
  if (why) return alert(why);
  const after = scoutReport(d, p, k);
  const got = d.scout[id].last ?? [];
  const move = (a: Range, b: Range) => {
    const [x, y] = [rankRangeBadge(a), rankRangeBadge(b)];
    return x === y ? y : `<span class="vr-old">${x}</span><i class="vr-arrow">→</i>${y}`;
  };
  const row = (label: string, a: Range, b: Range, n: number | null, hit: boolean) => `<div class="vr-row ${hit ? 'vr-hit' : ''}">
    <b class="vr-name">${label}</b><span class="vr-range">${move(a, b)}</span>
    <span class="vr-side">${n == null ? '' : `<span class="sn-dots">${'●'.repeat(Math.min(DOTS, n))}<span class="vr-off">${'●'.repeat(Math.max(0, DOTS - n))}</span></span>`}${hit ? '<em>わかった</em>' : ''}</span></div>`;
  const same = got.some((key) => { const i = after.abilities.findIndex((x) => x.key === key); return rankRangeBadge(before.abilities[i].range) === rankRangeBadge(after.abilities[i].range); });

  document.querySelector('.vr-over')?.remove();
  const root = document.createElement('div');
  root.className = 'lv bf-over vr-over';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', '視察の結果');
  root.innerHTML = `<div class="lv-in"><h1>視察の結果</h1><div class="lv-log">
    <div class="card"><div class="face-row">${faceOf(p, 72)}<div class="grow"><b class="big">${esc(fullName(p))}</b><div class="small muted">${posShort(p)}・${p.age}歳・${esc(p.birthPref)}</div></div></div>
      <p>今回わかった能力：<b class="sc-new">${got.map((x) => ABILITY_NAME[x as AbilityKey]).join('・')}</b></p></div>
    <div class="card">${after.abilities.map((x, i) => row(ABILITY_NAME[x.key as AbilityKey], before.abilities[i].range, x.range, seenCount(d, id, x.key), got.includes(x.key))).join('')}</div>
    <div class="card">${row('即戦力', before.now, after.now, null, false)}${row('将来性', before.pot, after.pot, null, false)}</div>
    <p class="muted small">${SEEN_NOTE}${same ? '「わかった」のに矢印がない能力も、幅は少し狭まっています（ランクの表示が変わるほどではありませんでした）。' : ''}</p></div>
    <div class="lv-ctl"><button id="vr-close" style="width:100%">閉じる（今月の視察 残り${visitsLeftThisMonth(w)}回）</button></div></div>`;
  document.body.append(root);
  document.body.classList.add('lv-open');
  root.querySelector('#vr-close')!.addEventListener('click', () => { root.remove(); if (!document.querySelector('.lv')) document.body.classList.remove('lv-open'); });
  app.refresh();
}
