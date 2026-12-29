// ほかの球団の名前・略称・ロゴ・色・球場名を変える欄。設立の確認の画面と、始めた後の「球団」→「設定」で使う
import { SHORT_NAME_MAX, STADIUM_NAME_MAX, TEAM_NAME_MAX } from '../config/founding';
import { LEAGUE_NAMES } from '../config/league';
import { COLOR_CANDIDATES } from '../config/teams';
import { editTeam, lookOf, type TeamLook } from '../core/teamEdit';
import type { Team } from '../core/types';
import { app } from './app';
import { esc, teamChip } from './common';
import { logoSvg } from './logo';
import { logoFields, readLogo } from './logoForm';

/** 開いている球団と、入力中の内容（画面を描き直しても残す） */
let open: { team: Team; draft: TeamLook } | null = null;

const preview = (d: TeamLook, t: Team) => `${logoSvg(d.logo, 56)}<div><div class="big">${esc(d.name || '（球団名なし）')}</div>
  <div class="small">${teamChip({ ...t, shortName: d.shortName || '？', colorMain: d.logo.main })} <span class="muted">${esc(d.stadium)}</span></div></div>`;

function form(t: Team, d: TeamLook): string {
  return `<div class="te-form"><div class="row te-prev" id="te-preview" style="border-left:6px solid ${d.logo.main}">${preview(d, t)}</div>
    <label>球団名<br><input id="te-name" class="wide" value="${esc(d.name)}" maxlength="${TEAM_NAME_MAX}"></label>
    <div class="row" style="margin:8px 0"><label>略称 <input id="te-short" value="${esc(d.shortName)}" maxlength="${SHORT_NAME_MAX}" style="width:5em"></label><span class="muted small">${SHORT_NAME_MAX}文字まで（順位表やスコアに使います）</span></div>
    <label>球場名<br><input id="te-park" class="wide" value="${esc(d.stadium)}" maxlength="${STADIUM_NAME_MAX}"></label>
    <div style="margin-top:12px">${logoFields(d.logo)}</div>
    <div class="row"><button id="te-save">この内容にする</button><button class="sub" id="te-close">やめる</button></div></div>`;
}

/** 一覧（球団を押すと、その下に入力欄が開く） */
export function teamEditList(teams: readonly Team[]): string {
  const others = teams.filter((t) => !t.isUser);
  if (open && !others.includes(open.team)) open = null;
  return ([0, 1] as const).map((lg) => {
    const list = others.filter((t) => t.league === lg);
    return list.length ? `<h2>${LEAGUE_NAMES[lg]}</h2><div class="card">${list.map((t) => `<div class="te-row"><div class="row te-head">${logoSvg(t.logo, 36)}<div class="grow"><b>${esc(t.name)}</b><div class="small">${teamChip(t)} <span class="muted">${esc(t.homePref)}</span></div></div>
      ${open?.team === t ? '' : `<button class="sub" data-te-open="${t.id}" aria-label="${esc(t.name)}を変える">変える</button>`}</div>${open?.team === t ? form(t, open.draft) : ''}</div>`).join('')}</div>` : '';
  }).join('') + '<p class="muted small">変わるのは見た目と呼び方だけで、球団の強さ・本拠地の場所・球場の特性は変わりません。</p>';
}

export function bindTeamEdit(el: HTMLElement, teams: readonly Team[]): void {
  const $ = <T extends HTMLElement>(id: string) => el.querySelector<T>(`#${id}`);
  const val = (id: string) => ($<HTMLInputElement>(id)?.value ?? '').trim();
  const read = () => { if (open) open.draft = { name: val('te-name'), shortName: val('te-short'), stadium: val('te-park'), logo: readLogo(el) }; };
  // 入力の途中で画面を作り直さず、見本だけを描き直す（キーボードや色の選択が閉じないように）
  const update = () => {
    read();
    const box = $('te-preview');
    if (!open || !box) return;
    box.innerHTML = preview(open.draft, open.team);
    box.style.borderLeftColor = open.draft.logo.main;
  };
  el.querySelectorAll<HTMLElement>('[data-te-open]').forEach((b) => b.addEventListener('click', () => {
    const team = teams.find((t) => t.id === Number(b.dataset.teOpen))!;
    open = { team, draft: lookOf(team) };
    app.refresh();
    document.querySelector('.te-form')?.closest('.te-row')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));
  if (!open) return;
  el.querySelectorAll('.te-form input, .te-form select').forEach((x) => { x.addEventListener('input', update); x.addEventListener('change', update); });
  el.querySelectorAll<HTMLElement>('.te-form [data-color]').forEach((b) => b.addEventListener('click', () => {
    const [m, s] = COLOR_CANDIDATES[Number(b.dataset.color)];
    $<HTMLInputElement>('lg-main')!.value = m;
    $<HTMLInputElement>('lg-sub')!.value = s;
    update();
  }));
  $('te-close')!.addEventListener('click', () => { open = null; app.refresh(); });
  $('te-save')!.addEventListener('click', () => {
    read();
    const why = editTeam(teams, open!.team.id, open!.draft);
    if (why) return alert(why);
    open = null;
    app.refresh();
  });
}
