// 順位表の画面：リーグの順位（地区制の年は、地区ごとの順位とワイルドカード争い）、ポストシーズンの方式の変更
import { LEAGUE_NAMES } from '../../config/league';
import { divisionTables, hasDivisions, slotsFor, slotsText, wildRace } from '../../core/season/divisions';
import { standingsTable, type StandingRow } from '../../core/season/standings';
import type { LevelKey, World } from '../../core/season/types';
import { app } from '../app';
import { rivalSection } from '../festival';
import { esc, teamChip } from '../common';
import { fitGames, gamesFields, readGames } from '../gamesForm';
import { raceView } from './race';

let level: LevelKey = 'first';

const pctText = (v: number) => v.toFixed(3).replace(/^0/, '');
function table(w: World, rows: StandingRow[], title = '優勝'): string {
  const race = raceView(w, rows, title);
  return `<div class="card scroll"><table class="box">
      <tr><th></th><th class="tl">球団</th><th>勝</th><th>敗</th><th>分</th><th>差</th><th>残</th><th>勝率</th><th>試合</th><th>得点</th><th>失点</th></tr>
      ${rows.map((r, i) => {
        const t = w.teams.find((x) => x.id === r.teamId)!;
        return `<tr class="${t.id === w.userTeamId ? 'mine' : ''}"><td>${i + 1}</td><td class="tl">${teamChip(t)} ${esc(t.name)}</td><td>${r.w}</td><td>${r.l}</td><td>${r.t}</td><td>${race.gap(r, i)}</td><td>${race.left(r.teamId)}</td><td>${pctText(r.pct)}</td><td>${r.games}</td><td>${r.rs}</td><td>${r.ra}</td></tr>`;
      }).join('')}
    </table>${race.note}</div>`;
}

/** ワイルドカード争い（地区の首位を除いた順位。線より上が進出圏） */
function wildCard(w: World, lg: 0 | 1): string {
  const race = wildRace(w, lg);
  const n = slotsFor(w.teams.filter((t) => t.league === lg).length).wild;
  return `<h3 class="wc-title">ワイルドカード争い（${n}球団が進出）</h3><div class="card"><table class="box wc-table">
      <tr><th></th><th class="tl">球団</th><th>勝敗</th><th>勝率</th><th>圏内との差</th></tr>
      ${race.map((x, i) => { const t = w.teams.find((y) => y.id === x.row.teamId)!; return `<tr class="${t.id === w.userTeamId ? 'mine' : ''} ${i === n - 1 ? 'wc-line' : ''}"><td>${i + 1}</td><td class="tl">${teamChip(t)}</td><td>${x.row.w}-${x.row.l}</td><td>${pctText(x.row.pct)}</td><td>${x.in ? `<span class="win">${x.lead ? `+${x.lead.toFixed(1)}` : '圏内'}</span>` : x.lead ? (-x.lead).toFixed(1) : '並ぶ'}</td></tr>`; }).join('')}
    </table></div>`;
}

/** ポストシーズンの方式を変える欄（年度を締めた後、開幕までの間だけ） */
function formatCard(w: World): string {
  if (!w.offseason || w.offseason.firstYear) return '';
  const wild = w.config.postseason.format === 'wild';
  const n = w.config.teamCounts;
  return `<h2>来年のポストシーズンの方式</h2><div class="card">
    <div class="seg"><button class="${wild ? '' : 'on'}" data-psf="ladder">上位から順に進出</button><button class="${wild ? 'on' : ''}" data-psf="wild">地区制＋WC</button></div>
    ${wild ? `<p class="small"><b>${LEAGUE_NAMES[0]}</b>：${slotsText(n[0])}<br><b>${LEAGUE_NAMES[1]}</b>：${slotsText(n[1])}</p><p class="muted small">地区は本拠地の場所で分け、同じ地区の相手との試合が多くなります。収入やオーナーの目標は、これまでどおりリーグ全体の順位で決まります。</p>`
      : `<p class="small">各リーグ上位${w.config.postseason.teams[0]}・${w.config.postseason.teams[1]}球団が進出し、下位から順に勝ち上がります${w.config.postseason.advantage ? '（1位に1勝のアドバンテージ）' : ''}。</p>`}
    <p class="muted small">次の開幕から変わります。変えられるのは、オフの間だけです。</p></div>`;
}

/** 来年の試合数を変える欄（年度を締めた後、開幕までの間だけ） */
function gamesCard(w: World): string {
  if (!w.offseason || w.offseason.firstYear) return '';
  return `<h2>来年の試合数</h2><div class="card" id="st-games">${gamesFields(w.config, w.season.year + 1)}
    <p class="muted small">次の開幕から変わります。変えられるのは、オフの間だけです。試合が少ない年ほど、1試合に客が集まり、選手は少ない出場でも伸びます。</p></div>`;
}

export function renderStandings(el: HTMLElement): void {
  const w = app.world!;
  const split = hasDivisions(w) && level === 'first';
  const tables = ([0, 1] as const).map((lg) => {
    if (!split) return `<h2>${LEAGUE_NAMES[lg]}</h2>${table(w, standingsTable(w, level, lg))}`;
    return `<h2>${LEAGUE_NAMES[lg]}</h2>${divisionTables(w, level, lg).map((d) => `${d.name ? `<h3 class="wc-title">${d.name}</h3>` : ''}${table(w, d.rows, d.name ? '地区優勝' : undefined)}`).join('')}${wildCard(w, lg)}`;
  }).join('');
  el.innerHTML = `
    <h1>順位表</h1>
    <div class="seg"><button class="${level === 'first' ? 'on' : ''}" data-lv="first">一軍</button><button class="${level === 'farm' ? 'on' : ''}" data-lv="farm">二軍</button></div>
    ${tables}${level === 'first' ? gamesCard(w) + formatCard(w) + rivalSection(w) : ''}`;
  el.querySelectorAll<HTMLButtonElement>('[data-lv]').forEach((b) =>
    b.addEventListener('click', () => {
      level = b.dataset.lv as LevelKey;
      app.refresh();
    }),
  );
  const games = el.querySelector<HTMLElement>('#st-games');
  games?.querySelectorAll('select').forEach((x) => x.addEventListener('change', () => { readGames(games, w.config); fitGames(w.config); app.refresh(); }));
  el.querySelectorAll<HTMLButtonElement>('[data-psf]').forEach((b) =>
    b.addEventListener('click', () => {
      if (b.dataset.psf === 'wild') w.config.postseason.format = 'wild';
      else delete w.config.postseason.format;
      app.refresh();
    }),
  );
}
