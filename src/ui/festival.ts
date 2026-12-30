// オールスターのカード（メイン）と、因縁の相手の表示（対戦カード・順位表）
import { tell } from './ask';
import { ALLSTAR_DAYS, RIVAL_LEVELS, RIVAL_NAMES } from '../config/festival';
import { LEAGUE_NAMES } from '../config/league';
import { allstarHosts, allstarLine, allstarsOf, nominate, nominees, type AllstarGame } from '../core/allstar';
import { fullName } from '../core/labels';
import { myRivals, rivalLevel, rivalOf } from '../core/rivalry';
import { currentDate } from '../core/season/advance';
import { dateLabel, daysBetween } from '../core/season/dates';
import type { World } from '../core/season/types';
import { app } from './app';
import { esc, posShort, teamChip } from './common';
import { faceOf } from './face';
import { fold } from './fold';
import { showLiveGame } from './liveGame';
import { playerLink } from './playerPage';
import { starsOf } from './sales';

let open = false;

/** 出場選手の一覧（1リーグ分） */
function roster(w: World, lg: 0 | 1): string {
  const l = w.season.allstar!.leagues[lg];
  const one = (id: number, note: string) => {
    const p = w.players.find((x) => x.id === id);
    return p ? `<div class="as-row ${p.teamId === w.userTeamId ? 'mine' : ''}"><span class="muted small">${posShort(p)}</span> ${teamChip(w.teams.find((t) => t.id === p.teamId))} ${playerLink(p)} <span class="muted small">${note}</span></div>` : '';
  };
  return `<h3>${LEAGUE_NAMES[lg]}</h3><div class="small muted">ファン投票</div>${l.voted.map((x) => one(x.id, `${x.votes.toLocaleString()}票`)).join('')}
    <div class="small muted" style="margin-top:6px">成績による推薦</div>${l.picked.map((id) => one(id, '')).join('')}<div class="small muted" style="margin-top:6px">各球団の推薦</div>${Object.values(l.club).map((id) => one(id, '')).join('')}`;
}

/** 自球団の選手の、オールスターでの成績（1試合に1行） */
export function ownResult(games: NonNullable<World['season']['allstar']>['games'], id: number): string {
  const rows = (games ?? []).flatMap((g, i) => { const x = g.own?.find((y) => y.id === id); return x ? [{ i, x, mvp: g.mvp.id === id }] : []; });
  return rows.length ? `<div class="as-own">${rows.map(({ i, x, mvp }) => `<div><span class="muted">第${i + 1}戦</span> ${x.bat || x.pitch ? `<b>${allstarLine(x)}</b>` : `<span class="muted">${allstarLine(x)}</span>`}${mvp ? ' <span class="as-mvp">MVP</span>' : ''}</div>`).join('')}</div>` : '';
}

export function allstarCard(w: World): string {
  const a = w.season.allstar;
  const dates = w.season.schedule.allstar;
  if (!a || !dates || w.offseason || w.season.finished || (a.games && daysBetween(dates[1], currentDate(w)) > ALLSTAR_DAYS) || a.closed === (a.games ? 'after' : 'before')) return '';
  const mine = allstarsOf(w, w.userTeamId);
  const hosts = allstarHosts(w);
  const club = mine.find((x) => x.how === '球団推薦');
  const games = (a.games ?? []).map((g, i) => {
    const line = (s: 0 | 1) => `<tr><td class="tl">${esc(g.teams[s])}</td>${g.line[s].map((x) => `<td>${x ?? 'x'}</td>`).join('')}<td><b>${g.score[s]}</b></td><td>${g.hits[s]}</td><td>${g.errors[s]}</td></tr>`;
    const t = w.teams.find((x) => x.id === g.mvp.teamId);
    return `<div class="as-game"><b>第${i + 1}戦</b> <span class="small muted">${dateLabel(g.date)}・${esc(g.park)}</span>
      <div class="scroll"><table class="line"><tr><th></th>${g.line[0].map((_, n) => `<th>${n + 1}</th>`).join('')}<th>計</th><th>安</th><th>失</th></tr>${line(0)}${line(1)}</table></div>
      <div class="small">MVP　${teamChip(t)} <b>${esc(g.mvp.name)}</b>　${esc(g.mvp.line)}</div>
      ${app.allstar?.[i] && app.allstar[i].result.score.join() === g.score.join() ? `<button class="sub" data-as-live="${i}" style="width:100%;margin-top:6px">試合速報を見る</button>` : ''}</div>`;
  }).join('');
  const note = a.games ? `第2戦まで終了・自球団${mine.length}人` : `${dateLabel(dates[0])}から・自球団${mine.length}人${club ? '（推薦を選べます）' : ''}`;
  return fold(a.games ? 'allstarAfter' : 'allstarBefore', a.games ? 'オールスターの結果' : 'オールスター', `
    ${a.games ? games : `<p class="small"><b>${dateLabel(dates[0])}</b> ${esc(hosts[0].stadium.name)}／<b>${dateLabel(dates[1])}</b> ${esc(hosts[1].stadium.name)}</p>`}
    <b class="small">自球団の出場選手（${mine.length}人）</b>
    ${mine.map((x) => `<div class="prow">${faceOf(x.p)}<div class="grow"><b>${playerLink(x.p)}</b> <span class="muted small">${posShort(x.p)}</span><div class="small">${starsOf(x.p)}　${x.how === '投票' ? `ファン投票 ${x.votes!.toLocaleString()}票` : x.how === '推薦' ? '成績による推薦' : '球団の推薦'}</div>${ownResult(a.games, x.p.id)}</div></div>`).join('') || '<p class="muted small">今年は選ばれませんでした。</p>'}
    ${!a.games && club ? `<label class="pk-field"><span>球団の推薦</span><select id="as-nominee">${nominees(w).map((p) => `<option value="${p.id}" ${p.id === club.p.id ? 'selected' : ''}>${fullName(p)}（${posShort(p)}）</option>`).join('')}</select></label>
      ` : ''}
    <details id="as-all" ${open ? 'open' : ''}><summary class="small">すべての出場選手</summary>${roster(w, 0)}${roster(w, 1)}</details>
    <button class="sub" id="as-close" style="width:100%;margin-top:8px">確認したので、このカードを消す</button>`, { open: !!a.games, note, cls: 'as-card' });
}

export function bindAllstar(el: HTMLElement, w: World): void {
  el.querySelector('#as-close')?.addEventListener('click', () => { const a = w.season.allstar!; a.closed = a.games ? 'after' : 'before'; app.refresh(); });
  el.querySelector<HTMLDetailsElement>('#as-all')?.addEventListener('toggle', (e) => { open = (e.target as HTMLDetailsElement).open; });
  el.querySelector('#as-nominee')?.addEventListener('change', (e) => { const why = nominate(w, Number((e.target as HTMLSelectElement).value)); if (why) tell(why); app.refresh(); });
  el.querySelectorAll<HTMLElement>('[data-as-live]').forEach((b) => b.addEventListener('click', () => {
    const g: AllstarGame | undefined = app.allstar?.[Number(b.dataset.asLive)];
    if (g && !app.busy) showLiveGame({ ...g, userTeamId: w.userTeamId, after: '' });
  }));
}

// ---------- 因縁の対戦 ----------

/** 次の試合のカードに出す、因縁の印と今年の対戦成績 */
export function rivalLine(w: World, opponent: number): string {
  const lv = rivalLevel(w, w.userTeamId, opponent);
  const h = w.season.h2h?.[opponent];
  const why = rivalOf(w, w.userTeamId, opponent)?.causes[0]?.text;
  if (!lv && !h) return '';
  return `<div class="bc-rival">${lv ? `<span class="rv-tag lv${lv}">${RIVAL_NAMES[lv]}</span>` : ''}${h ? `<span class="small">今年の対戦 ${h[0]}勝${h[1]}敗${h[2] ? `${h[2]}分` : ''}</span>` : ''}${lv && why ? `<div class="small muted">${esc(why)}</div>` : ''}</div>`;
}

/** 順位表の下に出す、因縁の相手の一覧 */
export function rivalSection(w: World): string {
  const list = myRivals(w).slice(0, 5);
  return `<h2>因縁の相手</h2><div class="card">${list.map(({ id, r }) => {
    const lv = rivalLevel(w, w.userTeamId, id);
    const t = w.teams.find((x) => x.id === id)!;
    const h = w.season.h2h?.[id];
    return `<div class="rv-row"><div>${teamChip(t)} <b>${esc(t.name)}</b> ${lv ? `<span class="rv-tag lv${lv}">${RIVAL_NAMES[lv]}</span>` : ''}${h ? ` <span class="small muted">今年 ${h[0]}勝${h[1]}敗${h[2] ? `${h[2]}分` : ''}</span>` : ''}</div>
      <div class="rv-bar" role="img" aria-label="因縁の強さ ${r.heat}"><i style="width:${r.heat}%"></i><em style="left:${RIVAL_LEVELS[0]}%"></em><em style="left:${RIVAL_LEVELS[1]}%"></em></div>
      ${r.causes.slice(0, 2).map((c) => `<div class="small muted">${Number(c.date.slice(0, 4))}年 ${esc(c.text)}</div>`).join('')}</div>`;
  }).join('') || '<p class="muted small">まだいません。</p>'}
    </div>`;
}
