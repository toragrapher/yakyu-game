// 成績の「歴史」：球団の歩み、歴代の記録、名選手の殿堂
import { LEAGUE_NAMES } from '../config/league';
import { careerRanking, GAME_RECORDS, RECORD_KINDS } from '../core/career';
import { fullName } from '../core/labels';
import { dateLabel } from '../core/season/dates';
import type { RecordEntry, World } from '../core/season/types';
import { app } from './app';
import { overseasList } from './overseas';
import { esc, teamChip } from './common';
import { faceOf } from './face';
import { bindHall, hallDecision } from './hall';

let view: 'club' | 'record' | 'hall' = 'club';
let scope: 'club' | 'all' = 'club';
let span: 'season' | 'career' = 'season';
let kind = 'hr';

const seg = <T extends string>(name: string, cur: T, items: [T, string][]) => `<div class="seg">${items.map(([k, l]) => `<button class="${cur === k ? 'on' : ''}" data-hs-${name}="${k}">${l}</button>`).join('')}</div>`;
const chip = (w: World, id: number | null | undefined) => (id == null ? '' : teamChip(w.teams.find((t) => t.id === id)));

function clubView(w: World): string {
  const me = w.userTeamId;
  const league = w.teams.find((t) => t.id === me)!.league;
  const hist = (w.history ?? []).slice().reverse();
  const mine = hist.filter((h) => h.user);
  const sum = mine.reduce((a, h) => ({ w: a.w + h.user!.w, l: a.l + h.user!.l, t: a.t + h.user!.t }), { w: 0, l: 0, t: 0 });
  const tiles: [string, string][] = [
    ['日本一', `${mine.filter((h) => h.championId === me).length}回`], ['リーグ1位', `${mine.filter((h) => h.user!.rank === 1).length}回`],
    ['通算', `${sum.w}勝${sum.l}敗`], ['勝率', sum.w + sum.l ? (sum.w / (sum.w + sum.l)).toFixed(3).replace(/^0/, '') : '-'],
  ];
  const year = (h: (typeof hist)[number]) => {
    const won = h.championId === me ? '<b class="hs-champ">日本一</b>' : h.leagueWinners[league] === me ? '<b class="hs-champ">リーグ代表</b>' : '';
    const own = h.awards.filter((a) => a.teamId === me);
    const po = h.user?.playoff ? ` <span class="chip hs-po">${h.user.playoff === 'division' ? '地区優勝' : 'ワイルドカード'}</span>` : '';
    return `<details class="card hs-year"><summary><b>${h.year}年</b>　${h.user ? `<b class="hs-rank">${h.user.rank}位</b>${po} ${h.user.w}勝${h.user.l}敗${h.user.t ? `(${h.user.t})` : ''}${h.predicted ? ` <span class="muted small">予想${h.predicted}位</span>` : ''}` : ''} ${won}
        ${own.length ? `<div class="small muted">${own.map((a) => `${esc(a.title)} ${esc(a.playerName)}${a.value ? `（${esc(a.value)}）` : ''}`).join('、')}</div>` : ''}</summary>
      <p class="small">日本一：${chip(w, h.championId)} ${esc(w.teams.find((t) => t.id === h.championId)?.name ?? '')}</p>
      ${([0, 1] as const).map((lg) => `<h3>${LEAGUE_NAMES[lg]}</h3><table class="box">${h.standings[lg].map((id, i) => { const r = h.wl?.[id]; return `<tr class="${id === me ? 'mine' : ''}"><td>${i + 1}位</td><td class="tl">${chip(w, id)} ${esc(w.teams.find((t) => t.id === id)?.name ?? '')}</td><td>${r ? `${r[0]}勝${r[1]}敗${r[2] ? `(${r[2]})` : ''}` : ''}</td></tr>`; }).join('')}</table>
        <div class="small muted">${h.awards.filter((a) => a.league === lg).map((a) => `${esc(a.title)}：${esc(a.playerName)}${a.value ? ` ${esc(a.value)}` : ''}`).join('／')}</div>`).join('')}</details>`;
  };
  const feats = w.records?.feats ?? [];
  return `<div class="tiles">${tiles.map(([k, v]) => `<div class="tile"><div class="tile-k">${k}</div><div class="tile-v hs-tile">${v}</div></div>`).join('')}</div>
    <h2>年ごとの成績</h2>${hist.length ? hist.map(year).join('') : '<div class="card"><p class="muted">最初の年度を締めると、ここに残ります。</p></div>'}
    ${overseasList(w)}<h2>選手の達成</h2><div class="card small">${feats.length ? feats.slice(0, 40).map((f) => `<div>${f.date.slice(0, 4)}/${dateLabel(f.date)}　${esc(f.text)}</div>`).join('') : '<p class="muted">節目の記録を達成すると、ここに残ります。</p>'}</div>`;
}

function recordView(w: World): string {
  const k = RECORD_KINDS.find((x) => x.key === kind)!;
  const book = w.records!;
  const list: RecordEntry[] = span === 'career' ? careerRanking(w, k, scope === 'club') : (scope === 'club' ? book.clubSeason : book.season)[k.key] ?? [];
  const val = (v: number) => (k.key === 'era' ? v.toFixed(2) : k.rate ? v.toFixed(3).replace(/^0/, '') : v.toLocaleString());
  const link = (id: number) => w.players.some((p) => p.id === id && p.teamId != null) || book.hall.some((x) => x.player.id === id);
  return `${seg('scope', scope, [['club', '自球団'], ['all', '全球団']])}${seg('span', span, [['season', 'シーズン'], ['career', '通算']])}
    <div class="row" style="margin-bottom:8px"><label>部門 <select id="hs-kind">${RECORD_KINDS.map((x) => `<option value="${x.key}" ${x.key === kind ? 'selected' : ''}>${x.label}</option>`).join('')}</select></label></div>
    <div class="card">${list.length ? `<table class="box"><tr><th></th><th class="tl">選手</th><th>${k.label}</th>${span === 'season' ? '<th>年度</th>' : ''}</tr>${list.map((e, i) => `<tr class="${scope === 'all' && e.t === w.userTeamId ? 'mine' : ''}"><td>${i + 1}</td><td class="tl">${scope === 'all' ? `${chip(w, e.t)} ` : ''}${link(e.id) ? `<span class="pl-link" role="button" tabindex="0" data-player="${e.id}">${esc(e.name)}</span>` : esc(e.name)}</td><td><b>${val(e.v)}</b></td>${span === 'season' ? `<td>${e.y}</td>` : ''}</tr>`).join('')}</table>`
      : `<p class="muted">${span === 'season' ? '年度を締めると、ここに残ります。' : k.rate ? `通算${k.kind === 'bat' ? '3,000打席' : '1,000投球回'}以上の選手がまだいません。` : 'まだ記録がありません。'}</p>`}
      <p class="muted small">${span === 'season' ? `${book.from}年からの記録です。` : scope === 'club' ? '自球団にいた年の成績だけを数えます。' : `${book.from}年より前の分は、能力と年数から推定した数字を含みます。`}${k.rate && span === 'career' ? '通算3,000打席・1,000投球回以上が対象です。' : ''}</p></div>
    ${scope === 'club' ? `<h2>1試合の球団記録</h2><div class="card"><table class="box">${GAME_RECORDS.map(([key, label, unit]) => { const g = book.game[key]; return `<tr><td class="tl small">${label}</td><td>${g ? `<b>${g.v}</b>${unit}` : '-'}</td><td class="tl small">${g ? `${esc(g.name)} ${g.date.slice(0, 4)}/${dateLabel(g.date)} 対${esc(w.teams.find((t) => t.id === g.opp)?.shortName ?? '')}` : ''}</td></tr>`; }).join('')}</table></div>` : ''}`;
}

function hallView(w: World): string {
  const book = w.records!;
  const nos = book.hall.filter((x) => x.retiredNo).map((x) => x.no!);
  return `${hallDecision(w)}${nos.length ? `<h2>永久欠番</h2><div class="card hs-nos">${nos.map((n) => `<b>${n}</b>`).join('')}</div>` : ''}
    <h2>名選手の殿堂</h2><div class="card">${book.hall.length ? book.hall.map((x) => `<div class="prow">${faceOf(x.player, 56)}<div class="grow"><b><span class="pl-link" role="button" tabindex="0" data-player="${x.player.id}">${esc(fullName(x.player))}</span></b>${x.no != null ? ` <span class="muted small">背番号${x.no}</span>` : ''}<div class="small muted">${x.year}年 引退</div></div></div>`).join('')
      : '<p class="muted">まだいません。自球団で長く活躍した名選手が引退すると、殿堂に入れるかを選べます。</p>'}</div>`;
}

export function renderHistory(el: HTMLElement): void {
  const w = app.world!;
  el.innerHTML = `<h1>歴史</h1>${seg('view', view, [['club', '球団の歩み'], ['record', '記録'], ['hall', '殿堂']])}${view === 'club' ? clubView(w) : view === 'record' ? recordView(w) : hallView(w)}`;
  const on = (attr: string, fn: (v: string) => void) => el.querySelectorAll<HTMLElement>(`[data-hs-${attr}]`).forEach((b) => b.addEventListener('click', () => { fn(b.getAttribute(`data-hs-${attr}`)!); app.refresh(); }));
  on('view', (v) => { view = v as typeof view; });
  on('scope', (v) => { scope = v as typeof scope; });
  on('span', (v) => { span = v as typeof span; });
  el.querySelector('#hs-kind')?.addEventListener('change', (e) => { kind = (e.target as HTMLSelectElement).value; app.refresh(); });
  bindHall(el, w);
}
