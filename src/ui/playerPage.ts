// 選手のページ：顔・能力・契約・年度別成績・タイトル・移籍の歩み。顔や名前（data-player）を押すか、選手の行を長押し（longPress.ts）すると、どの画面からでも開く
import { adaptLabel, fitNotes } from '../core/awakening';
import { stageWord } from '../core/stage';
import { bindPriority, priorityBox } from './priorityBox';
import { careerOf, batOf, pitchOf } from '../core/career';
import { dealLabel } from '../core/deal';
import { fullName, handLabel, POS_LABEL, ROLE_LABEL, salaryLabel } from '../core/labels';
import { freeNumbers, setNumber } from '../core/numbers';
import { potentialOverall } from '../core/ratings';
import { avg, era, ipLabel, ops, rate3 } from '../core/season/stats';
import type { BatTotals, PitchTotals, World } from '../core/season/types';
import { rivalReport } from '../core/trade';
import type { Player } from '../core/types';
import { INCENTIVES } from '../config/relations';
import { incentiveNow, incentiveText } from '../core/incentive';
import { starsOf } from './sales';
import { app } from './app';
import { bindPromote, promoteBox } from './promoteBox';
import { moneyLabel } from './money';
import { abilityPanel, bindAbilityPanel, fitPanel } from './abilityPanel';
import { wearWord } from '../core/wear';
import { conditionIcon, conditionLabel, esc, fatigueBar, overallBadge, rankBadge, teamChip } from './common';
import { faceOf } from './face';
import { reportAbilities } from './report';

const team = (w: World, id: number | null | undefined) => w.teams.find((t) => t.id === id);

/** 自球団に来たときの、目に見える相性 */
export const fitHtml = (w: World, p: Player): string => fitNotes(w, p, w.userTeamId).map((x) => `<span class="fit ${x.good ? 'good' : 'bad'}">${x.text}</span>`).join('');

/** 名前を押せる文字にする */
export const playerLink = (p: Player, text = fullName(p)): string => `<span class="pl-link" role="button" tabindex="0" data-player="${p.id}">${esc(text)}</span>`;

const batRow = (b: BatTotals) => `<td>${b.g}</td><td>${rate3(avg(b))}</td><td>${b.h}</td><td>${b.hr}</td><td>${b.rbi}</td><td>${b.sb}</td><td>${rate3(ops(b))}</td>`;
const pitchRow = (p: PitchTotals) => `<td>${p.g}</td><td>${p.w}</td><td>${p.l}</td><td>${p.sv}</td><td>${p.hld}</td><td>${p.outs ? era(p).toFixed(2) : '-'}</td><td>${ipLabel(p.outs)}</td><td>${p.k}</td>`;

/** 年度別成績の表（今シーズンの分も出す） */
function yearsTable(w: World, p: Player, inHall: boolean): string {
  const pitcher = !!p.pitch;
  const live = inHall || p.years?.at(-1)?.y === w.season.year ? undefined : w.season.stats.first[p.id];
  const rows = (p.years ?? []).map((y) => `<tr><td class="tl">${y.y} ${teamChip(team(w, y.t))}</td>${pitcher ? pitchRow(pitchOf(y.p)) : batRow(batOf(y.b))}</tr>`);
  if (live) rows.push(`<tr class="mine"><td class="tl">${w.season.year} ${teamChip(team(w, p.teamId))}</td>${pitcher ? pitchRow(live.pitch) : batRow(live.bat)}</tr>`);
  const c = careerOf(w, p);
  const any = pitcher ? c.pitch.g > 0 : c.bat.g > 0;
  if (!any) return '<p class="muted small">一軍の成績は、まだありません。</p>';
  const past = p.past ? `<tr class="muted"><td class="tl">前の${p.past.n}年※</td>${pitcher ? pitchRow(pitchOf(p.past.p)) : batRow(batOf(p.past.b))}</tr>` : '';
  const head = pitcher ? ['登', '勝', '敗', 'S', 'H', '防御率', '回', '振'] : ['試', '打率', '安', '本', '点', '盗', 'OPS'];
  return `<div class="scroll"><table class="box pp-table"><tr><th class="tl">年度</th>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${past}${rows.join('')}
    <tr class="pp-total"><td class="tl">通算</td>${pitcher ? pitchRow(c.pitch) : batRow(c.bat)}</tr></table></div>
    ${p.past ? '<p class="muted small">※記録を取り始める前の分は、能力と年数から推定した数字です。</p>' : ''}`;
}

export function showPlayer(id: number): void {
  const w = app.world;
  if (!w) return;
  const legend = w.records?.hall.find((x) => x.player.id === id) ?? w.records?.pending.find((x) => x.player.id === id);
  const active = w.players.find((x) => x.id === id && x.teamId != null && !x.retired);
  const p = active ?? legend?.player;
  if (!p) return;
  document.querySelector('.pp-over')?.remove();
  const mine = p.teamId === w.userTeamId && !!active;
  const t = team(w, p.teamId);
  const no = active ? p.no : legend?.no;
  const titles = [...(p.years ?? []).flatMap((y) => (y.a ?? []).map((a) => `${y.y}年 ${a}`)), ...(p.mvps ?? []).map((x) => `${x.y}年${x.m}月 月間MVP`)];
  const free = mine && p.contract === 'roster' ? freeNumbers(w, p) : [];
  const root = document.createElement('div');
  root.className = 'lv pp-over';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', '選手のページ');
  root.innerHTML = `<div class="lv-in"><div class="lv-log">
    <div class="pp-head" style="--tc:${t?.colorMain ?? '#24304f'}">${faceOf(p, 96, t ?? null)}
      <div class="grow"><div class="pp-no">${no != null ? no : ''}</div><div class="pp-name">${esc(fullName(p))}</div>
      <div class="small">${teamChip(t)} ${p.mainPos === 'P' ? ROLE_LABEL[p.role!] : POS_LABEL[p.mainPos]}・${handLabel(p)}・${p.age}歳${p.foreign ? '・助っ人' : ''}${active ? '' : '（引退）'}</div>
      <div class="small muted">${esc(p.birthPref)}出身・プロ${p.proYears + (active && !w.offseason ? 1 : 0)}年目</div></div></div>
    ${active ? `<div class="card"><div class="abil">${mine ? `${overallBadge(p)} <span>将来性${rankBadge(potentialOverall(p))}</span>` : reportAbilities(rivalReport(w, p))}</div>
      ${mine ? `<p class="small">調子 ${conditionIcon(p)}${conditionLabel(p)}　疲労 ${fatigueBar(p)}　勤続疲労 <b>${wearWord(p)}</b></p>${wearWord(p) === 'なし' ? '' : '<p class="small muted">勤続疲労は、年をまたいでたまる疲れです。能力は下がりませんが、多いほど疲れやすく、けがをしやすく、治りも遅くなります。休ませると減ります。</p>'}` : ''}
      <p class="small">年俸 <b>${salaryLabel(p.salary)}</b>${p.contract === 'ikusei' ? '（育成）' : ''}${dealLabel(w, p) ? `　契約：<b>${dealLabel(w, p)}</b>` : ''}${p.injury ? `　<span class="inj">${esc(p.injury.name)}（約${p.injury.days}日）</span>` : ''}</p>
      ${p.teamId != null ? `<p class="small">人気 ${starsOf(p)}${p.stars?.length ? `　オールスター ${p.stars.length}回（最近は${p.stars.at(-1)}年）` : ''}</p>` : ''}
      ${mine && p.incentive ? `<p class="small">出来高：${incentiveText(w, p)}で ${moneyLabel(p.incentive.amount)}（${p.incentive.until}年まで。今年は${incentiveNow(w, p)}${INCENTIVES[p.incentive.kind].unit}）</p>` : ''}${mine && p.retiring ? '<p class="small"><b>今季限りでの引退を表明しています</b></p>' : ''}
      ${mine && stageWord(p) ? `<p class="small">大舞台の経験 <b>${stageWord(p)}</b>${p.stage!.y === w.season.year && p.stage!.g ? `（今年のポストシーズン ${p.stage!.g}試合）` : ''}</p>` : ''}
      ${mine && p.adapt ? `<p class="small ${p.adapt.kind === 'bloom' ? 'up' : 'down'}">${esc(adaptLabel(p))}</p>` : ''}${mine && p.omen ? `<p class="small">${esc(p.omen.say)}</p>` : ''}
      ${mine ? promoteBox(w, p) + priorityBox(w, p) : fitHtml(w, p)}
      ${free.length ? `<label class="small">背番号 <select id="pp-no">${free.map((n) => `<option value="${n}" ${n === p.no ? 'selected' : ''}>${n}</option>`).join('')}</select></label>` : ''}</div>` : ''}
    ${mine ? `<h2>能力と推移</h2><div class="card">${abilityPanel(w, p)}</div>` : ''}
    ${active ? fitPanel(p, mine) : ''}
    <h2>一軍の成績</h2><div class="card">${yearsTable(w, p, !active)}</div>
    ${titles.length ? `<h2>タイトル（${titles.length}）</h2><div class="card small pp-titles">${titles.map((x) => `<span>${esc(x)}</span>`).join('')}</div>` : ''}
    ${p.moves?.length ? `<h2>歩み</h2><div class="card small">${p.moves.map((m) => `<div>${m.y}年　${teamChip(team(w, m.t))} ${esc(m.how)}</div>`).join('')}</div>` : ''}
    </div><div class="lv-ctl"><button id="pp-close" style="width:100%">閉じる</button></div></div>`;
  document.body.append(root);
  bindAbilityPanel(root);
  document.body.classList.add('lv-open');
  root.querySelector('#pp-close')!.addEventListener('click', () => {
    root.remove();
    // ほかの全画面（まとめなど）の上に開いていたときは、そちらを残す
    if (!document.querySelector('.lv')) document.body.classList.remove('lv-open');
  });
  bindPromote(root, w, () => { app.refresh(); showPlayer(id); });
  bindPriority(root, w, () => { app.refresh(); showPlayer(id); });
  root.querySelector('#pp-no')?.addEventListener('change', (e) => {
    const why = setNumber(w, p, Number((e.target as HTMLSelectElement).value));
    if (why) return alert(why);
    app.refresh();
    showPlayer(id);
  });
}

// 顔や名前を押したら開く。チェック欄の付いた行の中でも、チェックは動かさない
const open = (e: Event) => {
  const el = (e.target as Element | null)?.closest?.('[data-player]');
  if (!el || el.closest('.pp-over')) return;
  const id = Number(el.getAttribute('data-player'));
  if (!app.world?.players.some((p) => p.id === id && p.teamId != null) && !app.world?.records?.hall.concat(app.world.records.pending as never[]).some((x) => x.player.id === id)) return;
  e.preventDefault();
  e.stopPropagation();
  showPlayer(id);
};
document.addEventListener('click', open, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.target as Element).matches?.('[data-player]')) open(e); });
