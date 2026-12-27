// 海外リーグの画面：挑戦の希望への返事（契約更改の画面）、復帰の知らせ（自由契約交渉）、海外にいる選手の一覧（歴史）
import { ABROAD_FA_YEARS } from '../config/overseas';
import { abroadAnswers, answerAbroad, openAsks, persuadeChance, returneeOf, type AbroadAnswer } from '../core/overseas';
import { fullName } from '../core/labels';
import { potentialOverall } from '../core/ratings';
import type { World } from '../core/season/types';
import type { Player } from '../core/types';
import { app } from './app';
import { abilityLine, esc, posShort, rankBadge, teamChip } from './common';
import { faceOf } from './face';
import { moneyLabel } from './money';
import { playerLink } from './playerPage';

const chanceWord = (c: number) => (c >= 0.6 ? '高い' : c >= 0.35 ? '五分くらい' : '低い');

/** 自球団の選手の希望と、返事のボタン */
export function abroadCards(w: World): string {
  const asks = openAsks(w);
  if (!asks.length) return '';
  return `<h2>海外リーグへの挑戦の希望</h2>${asks.map((a) => {
    const p = w.players.find((x) => x.id === a.playerId)!;
    return `<div class="card ab-card"><div class="face-row">${faceOf(p, 72)}<div class="grow"><b>${playerLink(p)}</b> <span class="muted small">${posShort(p)}・${p.age}歳</span>
        <div class="abil">${abilityLine(p)} <span class="ab1">将来性${rankBadge(potentialOverall(p))}</span></div>
        <p class="small">「海外リーグで、自分の力を試したいです」</p></div></div>
      ${a.free ? `<p class="small">一軍の日数が${ABROAD_FA_YEARS}年分たまり、<b>自分で決められる選手</b>（海外FA）です。譲渡金は入りません。引き留めがうまくいく見込み：<b>${chanceWord(persuadeChance(p))}</b></p>`
        : `<p class="small">認めると、譲渡金 <b>${moneyLabel(a.fee)}</b>がすぐに入ります。送り出すと、残る選手の愛着とコア層のファンも少し上がります。</p>`}
      ${abroadAnswers(a).map((x, i) => `<button class="${i ? 'sub' : ''}" data-ab="${p.id}" data-ab-a="${x.key}" style="width:100%;margin-top:6px">${x.label}</button>`).join('')}
      <p class="muted small">${a.free ? '' : '待ってもらうと愛着が少し、認めないと大きく下がります。'}海外に行った選手は、何年かして日本に帰ってくることがあります。</p></div>`;
  }).join('')}`;
}

const ASK: Record<AbroadAnswer, string> = { allow: '海外リーグへの挑戦を認めますか？\n来年からチームを離れます。', wait: 'もう1年待ってもらいますか？', refuse: '挑戦を認めませんか？\n愛着が大きく下がります。', persuade: '引き留めますか？\nうまくいかなければ、そのまま海外へ行きます。' };
export function bindAbroad(el: HTMLElement, w: World): void {
  el.querySelectorAll<HTMLElement>('[data-ab]').forEach((b) => b.addEventListener('click', () => {
    const id = Number(b.dataset.ab);
    const key = b.dataset.abA as AbroadAnswer;
    const p = w.players.find((x) => x.id === id);
    if (!p || !confirm(`${fullName(p)}\n${ASK[key]}`)) return;
    alert(answerAbroad(w, id, key));
    app.refresh();
  }));
}

/** 復帰を目指す選手の印 */
export function returneeMark(w: World, p: Player): string {
  const r = returneeOf(w, p.id);
  if (!r) return '';
  const mine = r.from === w.userTeamId;
  return `<span class="ab-mark">海外から復帰</span><span class="small muted"> 元${esc(w.teams.find((t) => t.id === r.from)?.shortName ?? '')}・海外${w.season.year - r.left}年${mine ? '。古巣への思いがあります' : ''}</span>`;
}
/** 市場に復帰を目指す選手がいるときの知らせ */
export function returneeCard(w: World, list: Player[]): string {
  const xs = list.filter((p) => returneeOf(w, p.id));
  if (!xs.length) return '';
  return `<div class="card ab-card"><b>海外リーグから復帰を目指す選手（${xs.length}人）</b>
    <p class="small">${xs.map((p) => `${esc(fullName(p))}（${posShort(p)}・${p.age}歳）`).join('、')}</p>
    <p class="muted small">希望額は、今の力ではなく昔の実績で決まります。年をとって帰るほど力が落ちていることが多く、まれに、もう一度活躍する選手もいます。能力は幅で確かめてください。</p>
    <button class="sub" data-fr-filter="abroad" style="width:100%">この選手たちを見る</button></div>`;
}

/** 海外で戦っている選手（歴史の画面）。元自球団の選手を先に */
export function overseasList(w: World): string {
  const list = (w.overseas ?? []).slice().sort((a, b) => Number(b.from === w.userTeamId) - Number(a.from === w.userTeamId) || b.left - a.left);
  if (!list.length) return '';
  return `<h2>海外リーグの日本人選手</h2><div class="card">${list.map((a) => `<div class="prow">${faceOf(a.player, 44).replace(/ data-player="\d+"/, '')}<div class="grow"><b>${esc(fullName(a.player))}</b> <span class="muted small">${posShort(a.player)}・${a.player.age}歳</span> ${teamChip(w.teams.find((t) => t.id === a.from))}
      <div class="small">${a.left}年から挑戦${a.form ? `。${esc(a.form)}` : ''}</div></div></div>`).join('')}</div>`;
}
