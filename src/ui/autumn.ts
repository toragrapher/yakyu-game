// 秋の教育リーグの画面：契約更改の間に選ぶ欄と、終わった後の結果
import { ownSort } from '../core/playerSort';
import { sorter } from './sortBar';
import type { Player } from '../core/types';
import { AUTUMN_AGE, AUTUMN_COST, AUTUMN_MAX } from '../config/autumn';
import type { AbilityKey } from '../config/camp';
import { ABILITY_NAME } from '../core/abilities';
import { autumnCandidates, autumnOpen, autumnPicks, pickAutumn } from '../core/autumn';
import { fullName } from '../core/labels';
import { potentialOverall } from '../core/ratings';
import type { World } from '../core/season/types';
import { app } from './app';
import { abilityLine, esc, posShort, rankBadge } from './common';
import { faceOf } from './face';
import { moneyLabel } from './money';

let open = false;

/** 選ぶ欄（契約更改の画面） */
export function autumnCard(w: World): string {
  if (!autumnOpen(w)) return '';
  const picks = autumnPicks(w);
  const list = autumnCandidates(w);
  const O = ownSort(w);
  const order = sorter<Player>('autumn', [['pot', '将来性の高い順', O.pot], ['room', '伸びしろの大きい順', O.room], ['strong', '総合の高い順', O.strong], ['young', '若い順', O.young], ['idle', '出番の少ない順', O.idle], ['pos', 'ポジション順', O.pos]]);
  if (!list.length) return '';
  const name = (id: number) => esc(fullName(w.players.find((p) => p.id === id)!));
  return `<div class="card au-card"><div class="ot-head"><b>秋の教育リーグ</b><span class="ot-left">選んだ選手<b>${picks.length}</b>/${AUTUMN_MAX}人</span></div>
    <p class="small">${AUTUMN_AGE}歳以下の若手を${AUTUMN_MAX}人まで送り出せます（1人${moneyLabel(AUTUMN_COST)}）。多くは少し伸び、まれに大きくつかみます。疲れがたまって、キャンプに出遅れる（成果が小さくなる）こともあります。結果は、契約更改を終えると出ます。</p>
    ${picks.length ? `<p class="small">${picks.map(name).join('、')}</p>` : ''}
    <button class="sub" id="au-open" style="width:100%">${open ? '閉じる' : '選手を選ぶ'}</button>
    ${open ? `<div style="margin-top:8px">${order.html}${order.sort(list).map((p) => { const on = picks.includes(p.id); return `<div class="prow">${faceOf(p)}<div class="grow"><b>${esc(fullName(p))}</b> <span class="muted small">${posShort(p)} ${p.age}歳${p.contract === 'ikusei' ? '・育成' : ''}</span><div class="abil">${abilityLine(p)} <span class="ab1">将来性${rankBadge(potentialOverall(p))}</span></div></div>
      <button class="${on ? '' : 'sub'}" data-au="${p.id}" aria-pressed="${on}" ${!on && picks.length >= AUTUMN_MAX ? 'disabled' : ''}>${on ? '✓ 送る' : '送る'}</button></div>`; }).join('')}</div>` : ''}</div>`;
}

export function bindAutumn(el: HTMLElement, w: World): void {
  el.querySelector('#au-open')?.addEventListener('click', () => { open = !open; app.refresh(); });
  el.querySelectorAll<HTMLElement>('[data-au]').forEach((b) => b.addEventListener('click', () => { const why = pickAutumn(w, Number(b.dataset.au)); if (why) alert(why); app.refresh(); }));
}

/** だれも選ばずに契約更改を終えようとしたとき、確かめる */
export const autumnSkipOk = (w: World): boolean => !autumnOpen(w) || autumnPicks(w).length > 0 || !autumnCandidates(w).length || confirm('秋の教育リーグに送る選手を選んでいません。このまま契約更改を終えますか？');

const WORD = { big: '大きくつかんだ！', normal: '', tired: '疲れが残った' } as const;
/** 結果を1枚の画面で見せる（まだ見せていないときだけ） */
export function showAutumn(w: World): void {
  const a = w.offseason?.autumn;
  if (!a || a.shown || document.querySelector('.au-over')) return;
  a.shown = true;
  if (!a.results.length) return;
  const root = document.createElement('div');
  root.className = 'lv au-over';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', '秋の教育リーグの結果');
  root.innerHTML = `<div class="lv-in"><h1>秋の教育リーグ</h1><p class="small">若手${a.results.length}人が、鍛えて帰ってきました。</p>
    <div class="lv-log">${a.results.map((r) => { const p = w.players.find((x) => x.id === r.playerId); const ups = Object.entries(r.up);
      return `<div class="card au-res au-${r.kind}"><div class="face-row">${p ? faceOf(p, 56) : ''}<div class="grow"><b>${esc(r.name)}</b> ${WORD[r.kind] ? `<span class="au-word">${WORD[r.kind]}</span>` : ''}
        <div class="small">${ups.length ? ups.map(([k, n]) => `${ABILITY_NAME[k as AbilityKey]}<b class="up">+${n}</b>`).join('　') : '能力は変わりませんでした'}</div>
        <div class="small muted">総合 ${Math.round(r.before)} → <b>${Math.round(r.after)}</b>${r.kind === 'tired' ? '　キャンプに出遅れ、成果が小さくなります' : ''}</div></div></div></div>`; }).join('')}</div>
    <div class="lv-ctl"><button id="au-close" style="width:100%">閉じる</button></div></div>`;
  document.body.append(root);
  document.body.classList.add('lv-open');
  root.querySelector('#au-close')!.addEventListener('click', () => { root.remove(); if (!document.querySelector('.lv')) document.body.classList.remove('lv-open'); app.refresh(); });
}
