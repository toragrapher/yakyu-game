// メインに出す、オーナーの目標・順位予想・月間MVP・止まる設定
import { MONTHLY_DAYS, PREDICT_DAYS, STOPS, type StopKey } from '../../config/owner';
import { LEAGUE_NAMES } from '../../config/league';
import { allBonus, goalBonus, goalProgress, trustWord } from '../../core/owner';
import { checkPredictions, predictedRank } from '../../core/predict';
import { daysBetween } from '../../core/season/dates';
import { currentDate } from '../../core/season/advance';
import { hasDivisions } from '../../core/season/divisions';
import { rankOfTeam, standingsTable } from '../../core/season/standings';
import type { OwnerGoal, World } from '../../core/season/types';
import { setStop, stopOn } from '../../core/stops';
import { app } from '../app';
import { esc, teamChip } from '../common';
import { fold } from '../fold';
import { moneyLabel, moneyShort } from '../money';

const team = (w: World, id: number) => w.teams.find((t) => t.id === id);
const man = (n: number) => `${(n / 10000).toFixed(1)}万人`;

function goalText(w: World, g: OwnerGoal): string {
  if (g.kind === 'rank') {
    const lg = team(w, w.userTeamId)!.league;
    const n = w.teams.filter((t) => t.league === lg).length;
    const a = Math.ceil(n / 2);
    // 地区制の年も、目標はリーグ全体の順位で決める
    const all = hasDivisions(w) ? 'リーグ全体で' : '';
    return g.target === 1 ? 'リーグ1位になる' : all + (g.target === a ? `Aクラス（${a}位以内）に入る` : g.target === n - 1 ? `最下位を避ける（${g.target}位以内）` : `${g.target}位以内に入る`);
  }
  if (g.kind === 'profit') return `年度末の残高を${moneyShort(g.target)}以上にする`;
  if (g.kind === 'fans') return g.target > (g.from ?? 0) ? `ファンを${man(g.target)}に増やす` : `ファンを${man(g.target)}より減らさない`;
  return `25歳以下の${g.target}人に、一軍で経験を積ませる`;
}
const nowText = (g: OwnerGoal, now: number) => (g.kind === 'rank' ? (now ? `${now}位` : '開幕前') : g.kind === 'profit' ? moneyShort(now) : g.kind === 'fans' ? man(now) : `${now}人`);
const trustBar = (t: number) => `<div class="ow-trust"><span class="small">オーナーの信頼　<b>${trustWord(t)}</b></span><div class="progress"><span style="width:${t}%"></span></div></div>`;

/** 今年の目標と、今の進み具合 */
export function ownerCard(w: World): string {
  const o = w.owner;
  if (!o || o.year !== w.season.year || !o.goals.length) return '';
  const done = o.goals.filter((g) => goalProgress(w, w.userTeamId, g).ok).length;
  return fold('owner', `オーナーの目標`, `${o.goals.map((g) => {
    const p = goalProgress(w, w.userTeamId, g);
    return `<div class="ow-goal ${p.ok ? 'ok' : ''}"><span class="ow-mark">${p.ok ? '○' : '・'}</span><div class="grow"><b>${goalText(w, g)}</b><div class="small muted">今 ${nowText(g, p.now)}　達成すると ＋${moneyLabel(goalBonus(g, o.trust))}</div></div></div>`;
  }).join('')}
    <p class="muted small">年度を締めるときに判定し、達成した分は翌年の予算に足されます。全部達成すると、さらに＋${moneyLabel(allBonus(o.trust))}。信頼が高いほど、金額が上がります。${o.goals.some((g) => g.kind === 'youth') ? '若手の経験は、一軍で200打席、先発60回、または救援25登板からです。' : ''}${o.goals.some((g) => g.kind === 'profit') ? '残高は、年俸と費用を払い、スポンサー収益を受け取った後の額で見ます。' : ''}</p>${trustBar(o.trust)}`, { note: `${done}/${o.goals.length} 達成中` });
}

/** 年度を締めた後の、目標の結果 */
export function ownerResult(w: World): string {
  const l = w.owner?.last;
  if (!l || l.year !== w.offseason?.year) return '';
  const n = l.results.filter((r) => r.ok).length;
  const say = n === l.results.length ? '見事だ。約束どおり、来年はもっと出そう' : n ? 'よくやったところもある。残りは来年に期待しよう' : '正直、がっかりしている。来年は結果を見せてほしい';
  return fold('ownerResult', `オーナーの評価`, `${l.results.map((r) => `<div class="ow-goal ${r.ok ? 'ok' : 'ng'}"><span class="ow-mark">${r.ok ? '○' : '×'}</span><div class="grow"><b>${goalText(w, r)}</b><div class="small muted">結果 ${nowText(r, r.now)}</div></div></div>`).join('')}
    <p>オーナー「${say}」</p><p class="small">追加予算 <b class="${l.bonus ? 'win' : ''}">${l.bonus ? `＋${moneyLabel(l.bonus)}` : 'なし'}</b>　信頼 ${l.trust[1] > l.trust[0] ? '▲' : l.trust[1] < l.trust[0] ? '▼' : ''}</p>${trustBar(l.trust[1])}`, { open: true, note: `${n}/${l.results.length} 達成` });
}

/** 開幕前の順位予想（開幕からしばらくの間） */
export function predictCard(w: World): string {
  const ps = w.season.predictions;
  if (!ps || w.season.finished || daysBetween(w.season.schedule.days[0].date, currentDate(w)) > PREDICT_DAYS) return '';
  const lg = team(w, w.userTeamId)!.league;
  return `<details class="card" ${w.season.dayIndex === 0 ? 'open' : ''}><summary><b>解説者の順位予想</b>　<span class="small">自球団の予想は${hasDivisions(w) ? 'リーグ全体で' : ''} <b class="hs-rank">${predictedRank(w, w.userTeamId)}位</b></span></summary>${predictTable(w, lg)}</details>`;
}

/** 解説者の予想の表。real なら、実際の順位と並べて当たりに印を付ける */
function predictTable(w: World, lg: 0 | 1, real = false): string {
  const ps = w.season.predictions ?? [];
  const rows = standingsTable(w, 'first', lg).map((r) => r.teamId);
  return `<table class="box pr-table"><tr><th></th>${real ? '<th>実際</th>' : ''}${ps.map((p) => `<th>${esc(p.name.split(' ')[0])}</th>`).join('')}</tr>
    ${rows.map((id, i) => `<tr><td>${i + 1}位</td>${real ? `<td>${teamChip(team(w, id))}</td>` : ''}${ps.map((p) => `<td class="${real && p.order[lg][i] === id ? 'pr-hit' : ''} ${p.order[lg][i] === w.userTeamId ? 'pr-me' : ''}">${teamChip(team(w, p.order[lg][i]))}</td>`).join('')}</tr>`).join('')}</table>`;
}

/** 答え合わせ（レギュラーシーズンの後） */
export function predictResult(w: World): string {
  const c = checkPredictions(w);
  if (!c.length) return '';
  const pred = predictedRank(w, w.userTeamId);
  const real = rankOfTeam(w, 'first', w.userTeamId);
  const word = real < pred ? `予想の${pred}位を上回る<b class="win">${real}位</b>でした` : real > pred ? `予想の${pred}位を下回る<b class="lose">${real}位</b>でした` : `予想どおりの<b>${real}位</b>でした`;
  return `<details class="card"><summary><b>順位予想の答え合わせ</b>　<span class="small">${word}</span></summary>
    <p class="small">いちばん近かったのは <b>${esc(c[0].name)}</b>さん。${c.map((x) => `${esc(x.name.split(' ')[0])} ${x.hits}球団的中`).join('・')}</p>
    ${([0, 1] as const).map((lg) => `<h3>${LEAGUE_NAMES[lg]}</h3>${predictTable(w, lg, true)}`).join('')}</details>`;
}

/** 月間MVP（決まってから1週間はメインに、そのほかは「成績」で見る） */
export function monthlyCard(w: World): string {
  const list = w.season.monthly ?? [];
  if (!list.length) return '';
  const month = list.at(-1)!.month;
  const days = w.season.schedule.days;
  const from = days.find((d) => Number(d.date.slice(5, 7)) > month)?.date;
  if (w.season.finished || !from || daysBetween(from, currentDate(w)) > MONTHLY_DAYS) return '';
  const mine = list.filter((x) => x.month === month && x.teamId === w.userTeamId).length;
  return fold('mvp', `${month}月の月間MVP`, `${monthlyRows(w, month)}`, { note: mine ? `自球団から${mine}人` : '' });
}
export function monthlyRows(w: World, month: number): string {
  return `${(w.season.monthly ?? []).filter((x) => x.month === month).map((x) => `<div class="mv-row ${x.teamId === w.userTeamId ? 'mine' : ''}"><span class="muted small">${LEAGUE_NAMES[x.league].replace('リーグ', '')}・${x.kind === 'P' ? '投手' : '野手'}</span><div>${teamChip(team(w, x.teamId))} <span class="pl-link" role="button" tabindex="0" data-player="${x.playerId}">${esc(x.name)}</span></div><div class="small">${esc(x.line)}</div></div>`).join('')}`;
}

let stopsOpen = false;
/** 飛ばす途中で止まる出来事の設定 */
export function stopsBox(w: World): string {
  return `<details class="st-box" id="st-box" ${stopsOpen ? 'open' : ''}><summary class="small">途中で止まる出来事を選ぶ（${STOPS.filter((s) => stopOn(w, s.key)).length}つ）</summary>
    ${STOPS.map((s) => `<label class="st-row"><input type="checkbox" data-stop="${s.key}" ${stopOn(w, s.key) ? 'checked' : ''}><span><b>${s.label}</b> <span class="muted small">${s.note}</span></span></label>`).join('')}
    <label class="st-row"><input type="checkbox" id="st-end" ${w.stops?.untilEnd ? 'checked' : ''}><span><b>「終了まで」でも止まる</b> <span class="muted small">外すと、1週間と1か月だけ</span></span></label></details>`;
}
export function bindStops(el: HTMLElement, w: World): void {
  el.querySelector<HTMLDetailsElement>('#st-box')?.addEventListener('toggle', (e) => { stopsOpen = (e.target as HTMLDetailsElement).open; });
  el.querySelectorAll<HTMLInputElement>('[data-stop]').forEach((x) => x.addEventListener('change', () => { setStop(w, x.dataset.stop as StopKey, x.checked); app.refresh(); }));
  el.querySelector<HTMLInputElement>('#st-end')?.addEventListener('change', (e) => { (w.stops ??= {}).untilEnd = (e.target as HTMLInputElement).checked; app.refresh(); });
}
