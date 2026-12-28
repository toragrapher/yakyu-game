// 球団の画面の「コーチ・育成」のタブ
import { coachFace, faceOf } from './face';
import { COACH_DEFS, FOCUS_PLAYERS, type CoachKind } from '../config/coach';
import { availableFunds } from '../core/finance';
import { fullName } from '../core/labels';
import { ownSort } from '../core/playerSort';
import { overall, potentialOverall } from '../core/ratings';
import type { Coach, World } from '../core/season/types';
import { styleName } from '../core/tactics';
import { ABILITY_NAME, canChangeCoach, coachCost, fireCoach, hireCoach, isFocus, toggleFocus } from '../core/training';
import type { Player } from '../core/types';
import { app } from './app';
import { abilityItems, sorter } from './sortBar';
import { abilityLine, esc, posShort, rankBadge } from './common';
import { moneyLabel } from './money';

let openKind: CoachKind | null = null;
let focusFilter: 'P' | 'F' = 'P';
let focusShown = 15;

/** 元選手のコーチは、選手のときの顔と実績も出す */
const coachLine = (c: Coach, w: World) => {
  const t = c.ex && w.teams.find((x) => x.id === c.ex!.team);
  const face = c.ex ? `<div class="co-face">${coachFace(c.ex.playerId, c.age, t)}</div>` : '';
  return `<div class="co-line">${face}<div><b>${esc(c.name)}</b> <span class="muted small">${c.age}歳</span>${t ? ` <span class="fit good">元${esc(t.shortName)}</span>` : ''}<div class="small">${c.style ? '指導力' : '育成力'}${rankBadge(c.skill)}　得意：${c.style ? styleName(c.style) : c.focus ? ABILITY_NAME[c.focus] : ''}　年俸${moneyLabel(c.salary)}</div>${c.ex ? `<div class="small muted">${esc(c.ex.line)}</div>` : ''}</div></div>`;
};

export function renderTrainingTab(w: World): string {
  const club = w.club!;
  const change = canChangeCoach(w);
  const byId = (id: number) => w.players.find((p) => p.id === id);
  const coaches = [...COACH_DEFS].sort((a, b) => Number(b.kind === 'head') - Number(a.kind === 'head')).map((d) => {
    const c = club.coaches?.[d.kind];
    const pool = (club.coachPool ?? []).filter((x) => x.kind === d.kind).sort((a, b) => b.skill - a.skill);
    const open = openKind === d.kind;
    return `<div class="card">
      <div class="row" style="justify-content:space-between"><b class="co-kind">${d.name}</b><span class="muted small">${d.note}</span></div>
      <div class="row" style="justify-content:space-between;align-items:center;flex-wrap:nowrap"><div>${c ? coachLine(c, w) : '<span class="lose">空いています</span>'}</div>
        ${change ? `<button class="sub" data-co-open="${d.kind}" style="flex:none;white-space:nowrap">${open ? '閉じる' : '替える'}</button>` : ''}</div>
      ${open && change ? `<div class="co-pool">${pool.map((x) => `<div class="prow"><div class="grow">${coachLine(x, w)}</div><button data-co-hire="${x.id}">雇う</button></div>`).join('') || '<p class="muted small">候補がいません</p>'}
        ${c ? `<button class="sub" data-co-fire="${d.kind}" style="width:100%;margin-top:6px">雇わずに退任してもらう</button>` : ''}</div>` : ''}
    </div>`;
  }).join('');

  const chosen = (club.focus ?? []).map(byId).filter((p): p is Player => !!p && p.teamId === w.userTeamId && !p.retired);
  const list = w.players
    .filter((p) => p.teamId === w.userTeamId && !p.retired && (p.mainPos === 'P') === (focusFilter === 'P') && !isFocus(w, p.id));
  const O = ownSort(w);
  const order = sorter<Player>('focus', [
    ['pot', '将来性の高い順', O.pot], ['room', '伸びしろの大きい順', O.room], ['young', '若い順', O.young], ['strong', '総合の高い順', O.strong], ['form', '今年の活躍順', O.form], ['pos', 'ポジション順', O.pos], ...abilityItems(O.ability, focusFilter),
  ]);
  const row = (p: Player, on: boolean) => `<div class="prow">${faceOf(p)}<div class="grow"><b>${esc(fullName(p))}</b> <span class="muted small">${posShort(p)} ${p.age}歳${p.contract === 'ikusei' ? ' 育成' : ''}</span> 将${rankBadge(potentialOverall(p))}<div class="abil">${abilityLine(p)}</div></div>
    <button class="${on ? 'sub' : ''}" data-focus="${p.id}">${on ? '外す' : '指定'}</button></div>`;

  const last = club.lastMonth;
  const byPlayer = new Map<number, string[]>();
  for (const g of last?.gains ?? []) byPlayer.set(g.playerId, [...(byPlayer.get(g.playerId) ?? []), ABILITY_NAME[g.key]]);
  const lastHtml = last
    ? [...byPlayer].map(([id, keys]) => ({ p: byId(id), keys })).filter((x) => x.p).sort((a, b) => b.keys.length - a.keys.length || overall(b.p!) - overall(a.p!)).slice(0, 12)
      .map((x) => `<div>${esc(fullName(x.p!))} <span class="muted">${posShort(x.p!)} ${x.p!.age}歳</span>　<span class="win">${x.keys.map((k) => `${k}↑`).join(' ')}</span></div>`).join('') || '<p class="muted">総合か能力のランクが上がった選手はいません。</p>'
    : '<p class="muted">シーズン中、月が替わるたびに、総合か能力のランクが上がった選手をここに出します。</p>';

  return `<div class="card">
      <p class="small">コーチの<b>育成力</b>が高いほど、担当する能力が伸びやすくなります。得意な分野は、さらに伸びます。<b>ヘッドコーチ</b>は選手を伸ばす代わりに、得意な方針と「ロッカー」→「方針」の采配が合うと、試合で選手の力を引き出します。コーチを替えられるのは<b>ストーブリーグの間だけ</b>です。</p>
      <div class="row small" style="justify-content:space-between"><span>コーチの年俸の合計</span><b>年${moneyLabel(coachCost(w))}</b></div>
      ${change ? `<div class="row small" style="justify-content:space-between"><span>使える資金</span><b>${moneyLabel(availableFunds(w))}</b></div>` : ''}
    </div>
    <h2>コーチ</h2>${coaches}
    <h2>強化指定選手（${chosen.length}/${FOCUS_PLAYERS}人）</h2>
    <div class="card"><p class="muted small">指定した選手は、月ごとの伸びも年度末の伸びも大きくなります。長く指定しているほど、年度末の効果が上がります。</p>
      ${chosen.map((p) => row(p, true)).join('') || '<p class="muted small">まだいません</p>'}</div>
    ${chosen.length < FOCUS_PLAYERS ? `<div class="teamtabs" style="margin-bottom:8px"><button class="${focusFilter === 'P' ? '' : 'sub'}" data-ff="P">投手</button><button class="${focusFilter === 'F' ? '' : 'sub'}" data-ff="F">野手</button></div>
    ${order.html}<div class="card">${order.sort(list).slice(0, focusShown).map((p) => row(p, false)).join('')}
      ${list.length > focusShown ? '<button class="sub" id="ff-more" style="width:100%;margin-top:8px">もっと見る</button>' : ''}</div>` : ''}
    <h2>${last ? `${last.month}月に伸びた選手` : '月ごとの伸び'}</h2><div class="card small">${lastHtml}</div>`;
}

export function bindTrainingTab(el: HTMLElement, w: World): void {
  const on = (sel: string, fn: (b: HTMLElement) => void) => el.querySelectorAll<HTMLElement>(sel).forEach((b) => b.addEventListener('click', () => fn(b)));
  const done = (why: string | null) => { if (why) alert(why); app.refresh(); };
  on('[data-co-open]', (b) => { const k = b.dataset.coOpen as CoachKind; openKind = openKind === k ? null : k; app.refresh(); });
  on('[data-co-hire]', (b) => {
    const c = w.club!.coachPool!.find((x) => x.id === Number(b.dataset.coHire))!;
    const old = w.club!.coaches?.[c.kind];
    if (!confirm(`${c.name}コーチを雇いますか？${old ? `（${old.name}コーチは退任します）` : ''}`)) return;
    const why = hireCoach(w, c.id, availableFunds(w));
    if (!why) openKind = null;
    done(why);
  });
  on('[data-co-fire]', (b) => { if (confirm(`退任してもらいますか？（${b.dataset.coFire === 'head' ? '采配との相性がなくなります' : '枠が空くと、担当する能力が伸びにくくなります'}）`)) done(fireCoach(w, b.dataset.coFire as CoachKind)); });
  on('[data-focus]', (b) => done(toggleFocus(w, Number(b.dataset.focus))));
  on('[data-ff]', (b) => { focusFilter = b.dataset.ff as 'P' | 'F'; focusShown = 15; app.refresh(); });
  on('#ff-more', () => { focusShown += 20; app.refresh(); });
}
