// 選手からの相談、約束の進み具合、引退の表明（メインに出す）
import { farewellPlayers, careerLine, lastHomeDate } from '../core/farewell';
import { fullName } from '../core/labels';
import { answerRequest, answersOf, openRequests, promiseDue, promiseProgress, promises, promiseText, REQUEST_TITLE, type RequestAnswer } from '../core/requests';
import { Rng } from '../core/rng';
import { addDays, dateLabel } from '../core/season/dates';
import type { World } from '../core/season/types';
import { REQUEST_EXPIRE } from '../config/relations';
import { app } from './app';
import { esc, posShort } from './common';
import { faceOf } from './face';
import { playerLink } from './playerPage';

const pById = (w: World, id: number) => w.players.find((p) => p.id === id);
let reply = '';

export function requestCards(w: World): string {
  const open = openRequests(w);
  const kept = promises(w);
  const leaving = w.players.filter((p) => p.retiring && !p.retired && p.teamId === w.userTeamId && !w.season.finished);
  const said = reply ? `<div class="card rq-say">${esc(reply)}</div>` : '';
  const cards = open.map((r) => {
    const p = pById(w, r.playerId)!;
    const due = promiseDue(w, r);
    return `<div class="card rq-card"><div class="face-row">${faceOf(p, 72)}<div class="grow"><b>${playerLink(p)}</b> <span class="muted small">${posShort(p)}・${p.age}歳・${p.level === 'first' ? '一軍' : '二軍'}</span>
        <div class="rq-title">${REQUEST_TITLE[r.kind]}</div><p class="small">「${esc(r.words)}」</p></div></div>
      <p class="small">約束する場合の中身：<b>${promiseText(w, r, due)}</b></p>
      ${answersOf(r).map((a, i) => `<button class="${i ? 'sub' : ''}" data-rq="${r.id}" data-rq-a="${a.key}" style="width:100%;margin-top:6px">${a.label}</button>`).join('')}
      <p class="muted small">約束を守ると愛着が上がり、破ると大きく下がって、ほかの選手との交渉にも響きます。${dateLabel(addDays(r.date, REQUEST_EXPIRE))}までに返事がないと、愛着が下がります。</p></div>`;
  }).join('');
  const list = kept.length ? `<h2>選手との約束</h2><div class="card">${kept.map((r) => { const p = pById(w, r.playerId); return `<div class="rq-row"><b>${p ? playerLink(p) : esc(r.name)}</b><div class="small">${promiseText(w, r)}</div>${promiseProgress(w, r) ? `<div class="small rq-now">今：${promiseProgress(w, r)}</div>` : ''}</div>`; }).join('')}</div>` : '';
  const last = lastHomeDate(w);
  const bye = leaving.length ? `<h2>今季限りで引退</h2><div class="card">${leaving.map((p) => {
    const on = farewellPlayers(w).includes(p);
    return `<div class="face-row rq-row">${faceOf(p, 64)}<div class="grow"><b>${playerLink(p)}</b> <span class="muted small">${p.age}歳</span><div class="small">${careerLine(w, p)}</div>
      ${p.retiring!.held ? '<div class="small rq-now">引退試合を行いました</div>' : `<label class="small"><input type="checkbox" data-bye="${p.id}" ${on ? 'checked' : ''}> ${last ? dateLabel(last) : ''}のホームゲームを引退試合にする</label>`}</div></div>`;
  }).join('')}${leaving.some((p) => !p.retiring!.held) ? '<p class="muted small">引退試合には大勢の観客が集まり、ファンと、残る選手の愛着が上がります。</p>' : ''}</div>` : '';
  return `${open.length ? '<h2>選手からの相談</h2>' : ''}${said}${cards}${list}${bye}`;
}

export function bindRequests(el: HTMLElement, w: World): void {
  reply = '';
  el.querySelectorAll<HTMLElement>('[data-rq]').forEach((b) => b.addEventListener('click', () => {
    if (app.busy) return;
    const a = b.dataset.rqA as RequestAnswer;
    if (a === 'refuse' && !confirm('きっぱり断りますか？（愛着と調子が下がります）')) return;
    const rng = new Rng(0);
    rng.state = w.rngState;
    reply = answerRequest(w, rng, Number(b.dataset.rq), a);
    w.rngState = rng.state;
    app.refresh();
  }));
  el.querySelectorAll<HTMLInputElement>('[data-bye]').forEach((x) => x.addEventListener('change', () => {
    const p = pById(w, Number(x.dataset.bye));
    if (p?.retiring) p.retiring.game = x.checked;
    if (p && !x.checked) alert(`${fullName(p)}の引退試合は行いません。`);
    app.refresh();
  }));
}
