// ロッカールーム（方針とチーム分析のタブもある）：野手・投手の一軍（左）と二軍（右）を並べ、長押しで動かすか、押して選んで入れ替える。
// 入れ替えは仮の状態で、「確定」を押すまで反映しない。「リセット」で最後に確定した状態に戻す。
import { faceOf } from './face';
import { PROMISE_FINE } from '../config/deal';
import { dealLabel } from '../core/deal';
import type { World } from '../core/season/types';
import { moneyLabel } from './money';
import { FIRST_TEAM_SIZE, ROTATION_MIN, ROTATION_SIZE, SETUP_MIN, SETUP_SIZE } from '../config/league';
import { todayOf } from '../core/draft';
import { fullName, POS_LABEL, ROLE_LABEL, shortName } from '../core/labels';
import {
  brokenPromises,
  benchOf, commitLocker, lineupSubs, farmOf, lockerProblem, openLocker, reliefOf, resetToAuto, setLineupPos, swapSlots,
  type LockerState, type Slot,
} from '../core/locker';
import { ownSort } from '../core/playerSort';
import { overall, potentialOverall } from '../core/ratings';
import { abilityItems, sorter } from './sortBar';
import { avg, era, holdPoints, ipLabel, ops, rate3 } from '../core/season/stats';
import type { LineupPos } from '../core/sim/types';
import type { OffenseTactic, PitchingTactic, Player } from '../core/types';
import { swallowClick } from './longPress';
import { showPlayer } from './playerPage';
import { FIT } from '../config/balance';
import { OFFENSE_NAME, PITCHING_NAME } from '../config/tactics';
import { bindOps, opsCard } from './opsCard';
import { fitMark, headCard } from './headCoach';
import { fitAt, roleFit } from '../core/sim/lineup';
import { promoteClosed } from '../core/ikusei';
import { USES, USE_NAME, USE_NOTE, type UseKey } from '../config/wear';
import { wearWord } from '../core/wear';
import { renderAnalysis } from './analysis';
import { app } from './app';
import { bindPriority, priorityBox, priorityMark } from './priorityBox';
import { bindPromote, promoteBox } from './promoteBox';
import { abilityLine, conditionIcon, esc, fatigueBar, rankBadge } from './common';
import { attachDnd } from './dnd';
import { rosterSummary } from './rosterSummary';

let tab: 'fielders' | 'pitchers' | 'tactics' | 'analysis' = 'fielders';
/** 押して選んだ場所（もう一つ押すと入れ替え） */
let selected: string | null = null;
let message = '';
/** 自球団の選手（同じ姓を見分けるため。描くたびに入れ直す） */
let mates: Player[] = [];

const OFFENSE = Object.entries(OFFENSE_NAME) as [OffenseTactic, string][];
const PITCHING = Object.entries(PITCHING_NAME) as [PitchingTactic, string][];
const POS_OPTIONS: [LineupPos, string][] = [['C', '捕'], ['1B', '一'], ['2B', '二'], ['3B', '三'], ['SS', '遊'], ['OF', '外'], ['DH', '指']];

function parseSlot(s: string): Slot {
  const [k, v] = s.split(':');
  switch (k) {
    case 'lineup': return { k: 'lineup', i: Number(v) };
    case 'rot': return { k: 'rot', i: Number(v) };
    case 'setup': return { k: 'setup', i: Number(v) };
    case 'closer': return { k: 'closer' };
    case 'bench': return { k: 'bench', id: Number(v) };
    case 'relief': return { k: 'relief', id: Number(v) };
    case 'farm': return { k: 'farm', id: Number(v) };
    default: return { k: 'area', name: v as 'bench' | 'relief' | 'farm' };
  }
}

function locker(): LockerState {
  const w = app.world!;
  if (!app.locker || app.locker.teamId !== w.userTeamId) app.locker = openLocker(w);
  return app.locker;
}

function statShort(p: Player): string {
  const s = app.world!.season.stats.first[p.id];
  if (!s) return '';
  if (p.mainPos === 'P') {
    const t = s.pitch;
    if (!t.g) return '';
    const relief = t.sv || holdPoints(t) ? ` ${t.sv}S ${holdPoints(t)}HP` : '';
    return `${t.g}登板 ${t.w}勝${t.l}敗${relief} 防${era(t).toFixed(2)} ${ipLabel(t.outs)}回`;
  }
  const b = s.bat;
  return b.pa ? `${rate3(avg(b))} ${b.hr}本 ${b.rbi}点 OPS${rate3(ops(b))}` : '';
}

/** カードの色の区分：捕手（青）・内野（黄）・外野（緑）・先発（赤）・中継ぎ（赤ピンク）・抑え（ピンク） */
function colorClass(p: Player): string {
  if (p.mainPos === 'P') return p.role === 'SP' ? 'lk-sp' : p.role === 'CL' ? 'lk-cl' : 'lk-rp';
  if (p.mainPos === 'C') return 'lk-c';
  if (p.mainPos === 'OF') return 'lk-of';
  return 'lk-if';
}

/** 4つの能力のランク（2行×2列） */
function miniAbilities(p: Player): string {
  const items: [string, number][] = p.pitch
    ? [['速', p.pitch.velocity], ['制', p.pitch.control], ['変', p.pitch.breaking], ['体', p.pitch.stamina]]
    : [['巧', p.bat.contact], ['長', p.bat.power], ['走', p.bat.speed], ['守', p.bat.defense]];
  return `<div class="lk-abil">${items.map(([l, v]) => `<span><i>${l}</i>${rankBadge(v)}</span>`).join('')}</div>`;
}

/**
 * 小さなカード（1人1行）。名前の横に年齢と将来性（ランクのみ）。
 * 打順・ローテなどの番号が付く狭いカードは、名前だけで1行を使い、年齢・将来性・疲れを下の行に回す
 */
function card(p: Player, slot: string, extra = ''): string {
  const role = p.mainPos === 'P' ? ROLE_LABEL[p.role!].slice(0, 2) : POS_LABEL[p.mainPos];
  const narrow = !!extra;
  // 同じ姓の選手がいるときは、狭いカードでも名の一部を出す
  const name = shortName(p, mates);
  const rest = narrow || name !== p.familyName ? '' : `<span class="lk-given">${esc(p.givenName.slice(0, 2))}</span>`;
  const age = `<span class="lk-age">${p.age}歳</span>`;
  const pot = `<span class="lk-pot">将${rankBadge(potentialOverall(p))}</span>`;
  return `<div class="lk-card ${colorClass(p)} ${selected === slot ? 'lk-sel' : ''} ${p.contract === 'ikusei' ? 'lk-ikusei' : ''} ${p.injury ? 'lk-hurt' : ''}" data-slot="${slot}" data-drag>
    ${extra}
    <div class="lk-main"><div class="lk-name"><span class="lk-nm"><span class="lk-fam">${esc(name)}</span>${rest}</span>${narrow ? '' : age + pot}</div>
    <div class="lk-sub">${narrow ? '' : priorityMark(app.world!, p)}${p.foreign ? '<span class="fgn">助</span>' : ''}${narrow ? age : role} <b>${Math.round(overall(p))}</b> ${p.injury ? `<span class="inj">故障 ${p.injury.days}日</span>` : `${conditionIcon(p)}${narrow ? '' : ` ${fatigueBar(p)}`}`}${narrow ? '' : wearMark(p)}</div>
    ${narrow ? `<div class="lk-sub lk-low">${priorityMark(app.world!, p)}${pot}${p.injury ? '' : fatigueBar(p)}${wearMark(p)}</div>` : ''}</div>
    ${miniAbilities(p)}
  </div>`;
}

function emptySlot(slot: string, label: string): string {
  return `<div class="lk-card lk-empty ${selected === slot ? 'lk-sel' : ''}" data-slot="${slot}"><div class="lk-main muted small">${label}</div></div>`;
}

/** 一軍確約を破ることになるなら、代償を伝えて確かめる。進めてよければ true */
export function confirmPromises(w: World, L: LockerState): boolean {
  const ps = brokenPromises(w, L);
  if (!ps.length) return true;
  const fine = ps.reduce((s, p) => s + Math.round((p.salary * PROMISE_FINE) / 10) * 10, 0);
  return confirm(`${ps.map(fullName).join('、')}とは、一軍に置く約束（一軍確約）をしています。\n二軍に落とすと、違約金 ${moneyLabel(fine)}を払い、愛着が大きく下がります。この1年は、ほかの選手との交渉でも信用が下がります。\nそれでも確定しますか？`);
}

/** その枠にいる選手 */
const playerOf = (L: LockerState, slot: ReturnType<typeof parseSlot>): number | null =>
  slot.k === 'lineup' ? L.lineup[slot.i].playerId : slot.k === 'rot' ? L.rotation[slot.i] : slot.k === 'setup' ? L.setup[slot.i] : slot.k === 'closer' ? L.closer : 'id' in slot ? slot.id : null;

/** 勤続疲労が多い選手の印（「多い」は黄、「重い」は赤） */
const wearMark = (p: Player) => { const t = wearWord(p); return t === '重い' || t === '多い' ? `<span class="wear ${t === '重い' ? 'wear-hi' : ''}" title="勤続疲労：${t}">勤</span>` : ''; };

/** 合わない位置や役割に付ける色（△は黄、×は赤） */
const misfitCls = (fit: number) => (fit >= FIT.ok ? '' : fit >= FIT.so ? 'mis-so' : 'mis-ng');

function dropArea(slot: string, label: string): string {
  return `<div class="lk-area ${selected === slot ? 'lk-sel' : ''}" data-slot="${slot}">${label}</div>`;
}

export function renderLocker(el: HTMLElement): void {
  const w = app.world!;
  const L = locker();
  const pp = (id: number) => w.players.find((p) => p.id === id)!;
  mates = w.players.filter((p) => p.teamId === w.userTeamId && !p.retired);
  // 二軍・控え・中継ぎの並べ方
  const O = ownSort(w);
  const order = sorter<Player>('locker', [
    ['strong', '総合の高い順', O.strong], ['pot', '将来性の高い順', O.pot], ['hot', '調子のよい順', O.hot], ['tired', '疲れている順', O.tired], ['wear', '勤続疲労の重い順', O.wear], ['form', '今年の活躍順', O.form], ['young', '若い順', O.young], ['pos', 'ポジション順', O.pos],
    ...abilityItems(O.ability, tab === 'pitchers' ? 'P' : 'F'),
  ]);
  const farm = order.sort(farmOf(w, L).map(pp));
  const firstPs = L.first.map(pp);
  const problem = lockerProblem(w, L);

  let body = '';
  if (tab === 'analysis') body = '<div id="lk-analysis"></div>';
  else if (tab === 'tactics') {
    const st = w.season.settings[w.userTeamId];
    body = `${headCard(w)}<div class="card">
      <label>攻撃の方針<br><select id="off" class="wide">${OFFENSE.map(([v, l]) => `<option value="${v}" ${v === st.tactics.offense ? 'selected' : ''}>${l}${fitMark(w, v)}</option>`).join('')}</select></label>
      <p class="muted small">打て打て：長打の高い選手が力を発揮。機動力重視：盗塁が増え、走塁の高い選手が力を発揮。スモール：送りバントが増え、巧打の高い選手が力を発揮。守り勝つ：チームの守備が上がる。</p>
      <label>継投の方針<br><select id="pit" class="wide">${PITCHING.map(([v, l]) => `<option value="${v}" ${v === st.tactics.pitching ? 'selected' : ''}>${l}${fitMark(w, v)}</option>`).join('')}</select></label>
      <label>起用の方針<br><select id="use" class="wide">${USES.map((v) => `<option value="${v}" ${v === (st.tactics.use ?? 'normal') ? 'selected' : ''}>${USE_NAME[v]}</option>`).join('')}</select></label>
      <p class="muted small">${USES.map((v) => `${USE_NAME[v]}：${USE_NOTE[v]}`).join('<br>')}<br>ポストシーズンは、どの方針でもいちばんよい顔ぶれで戦います。</p>
      <p class="muted small">方針はすぐに反映されます（確定は不要です）。</p>
    </div>${opsCard(w, st.tactics)}`;
  } else if (tab === 'fielders') {
    const bench = order.sort(benchOf(w, L).map(pp));
    const subs = lineupSubs(w, L);
    const rested = (w.season.restDay ?? []).map(pp).filter((p) => p?.teamId === w.userTeamId);
    const farmF = farm.filter((p) => p.mainPos !== 'P');
    body = `<div class="lk-cols">
      <div>
        <div class="lk-head">スタメン ${L.lineupManual ? '' : '<span class="muted">（自動）</span>'}</div>
        ${rested.length ? `<div class="small muted lk-subs">前の試合の休養日：${rested.map((p) => esc(shortName(p, mates))).join('、')}</div>` : ''}
        ${subs.length ? `<div class="small muted lk-subs">${subs.map((x) => `${esc(shortName(x.out, mates))}${x.out.injury ? '（けが）' : '（二軍）'}の代わりに<b>${esc(shortName(x.inn, mates))}</b>`).join('<br>')}<br>戻ってきたら、元の打順に戻ります</div>` : ''}
        ${L.lineup.map((x, i) => {
          const q = x.playerId != null ? pp(x.playerId) : null;
          const sel = `<span class="lk-order">${i + 1}</span><select class="lk-pos ${q && x.pos && x.pos !== 'DH' && x.pos !== 'P' && x.pos !== 'PH' && x.pos !== 'PR' ? misfitCls(fitAt(q, x.pos)) : ''}" data-pos="${i}">${POS_OPTIONS.map(([v, l]) => `<option value="${v}" ${v === x.pos ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
          return x.playerId != null ? card(pp(x.playerId), `lineup:${i}`, sel) : emptySlot(`lineup:${i}`, `${i + 1}番 空き`);
        }).join('')}
        <div class="lk-head">控え（${bench.length}人）</div>
        ${bench.map((p) => card(p, `bench:${p.id}`)).join('')}
        ${dropArea('area:bench', 'ここに置くと控えへ')}
      </div>
      <div>
        <div class="lk-head">二軍</div>
        ${farmF.filter((p) => p.contract === 'roster').map((p) => card(p, `farm:${p.id}`)).join('')}
        ${dropArea('area:farm', 'ここに置くと二軍へ')}
        <div class="lk-head muted">育成 <span class="small">${promoteClosed(w) ? '' : '押すと支配下に上げられます'}</span></div>
        ${farmF.filter((p) => p.contract === 'ikusei').map((p) => card(p, `farm:${p.id}`)).join('')}
      </div>
    </div>`;
  } else {
    const firstN = L.rotation.filter((x) => x != null).length;
    const relief = order.sort(reliefOf(w, L).map(pp));
    const farmP = farm.filter((p) => p.mainPos === 'P');
    body = `<div class="lk-cols">
      <div>
        <div class="lk-head">先発 ${L.pitchManual ? '' : '<span class="muted">（自動）</span>'}</div>
        ${L.rotation.map((id, i) => (id != null ? card(pp(id), `rot:${i}`, `<span class="lk-order ${misfitCls(roleFit(pp(id), 'SP'))}">${i + 1}</span>`) : emptySlot(`rot:${i}`, `先発${i + 1} 空き${firstN >= ROTATION_MIN ? '（なしでも可）' : ''}`))).join('')}
        <div class="lk-head">中継ぎ（${relief.length}人）</div>
        ${relief.map((p) => card(p, `relief:${p.id}`, roleFit(p, 'RP') < FIT.ok ? `<span class="lk-order ${misfitCls(roleFit(p, 'RP'))}">中</span>` : '')).join('')}
        ${dropArea('area:relief', 'ここに置くと中継ぎへ')}
        <div class="lk-head">セットアッパー</div>
        ${L.setup.map((id, i) => (id != null ? card(pp(id), `setup:${i}`, `<span class="lk-order ${misfitCls(roleFit(pp(id), 'RP'))}">${7 + i}回</span>`) : emptySlot(`setup:${i}`, `${7 + i}回 空き${L.setup.some((x) => x != null) ? '（なしでも可）' : ''}`))).join('')}
        <div class="lk-head">守護神</div>
        ${L.closer != null ? card(pp(L.closer), 'closer', roleFit(pp(L.closer), 'CL') < FIT.ok ? `<span class="lk-order ${misfitCls(roleFit(pp(L.closer), 'CL'))}">抑</span>` : '') : emptySlot('closer', '空き')}
      </div>
      <div>
        <div class="lk-head">二軍</div>
        ${farmP.filter((p) => p.contract === 'roster').map((p) => card(p, `farm:${p.id}`)).join('')}
        ${dropArea('area:farm', 'ここに置くと二軍へ')}
        <div class="lk-head muted">育成 <span class="small">${promoteClosed(w) ? '' : '押すと支配下に上げられます'}</span></div>
        ${farmP.filter((p) => p.contract === 'ikusei').map((p) => card(p, `farm:${p.id}`)).join('')}
      </div>
    </div>`;
  }

  // 選んだ選手の詳しい情報
  let detail = '';
  if (selected && !selected.startsWith('area')) {
    const slot = parseSlot(selected);
    const id = playerOf(L, slot);
    if (id != null) {
      const p = pp(id);
      detail = `<div class="card small lk-detail"><div class="face-row">${faceOf(p, 88)}<div class="grow"><b>${esc(fullName(p))}</b> ${p.age}歳 ${p.mainPos === 'P' ? ROLE_LABEL[p.role!] : POS_LABEL[p.mainPos]}${dealLabel(w, p) ? `<div class="small">契約：<b>${dealLabel(w, p)}</b></div>` : ''}<div class="abil">${abilityLine(p)}</div><div>${statShort(p) || '<span class="muted">一軍の成績なし</span>'}</div>${p.injury ? `<div class="lose">${esc(p.injury.name)}で離脱中（復帰まで約${p.injury.days}日）</div>` : ''}</div></div>${promoteBox(w, p)}${priorityBox(w, p)}<div class="row"><span class="muted grow">${p.contract === 'ikusei' ? '育成選手は、二軍の試合にだけ出られます。' : '入れ替える相手を押すか、長押しして重ねてください。'}</span><button class="sub" data-player="${p.id}">選手のページ</button></div></div>`;
    }
  }

  const st = w.season.settings[w.userTeamId];
  el.innerHTML = `
    <h1>ロッカールーム</h1>
    <div class="seg"><button class="${tab === 'fielders' ? 'on' : ''}" data-tab="fielders">野手</button><button class="${tab === 'pitchers' ? 'on' : ''}" data-tab="pitchers">投手</button><button class="${tab === 'tactics' ? 'on' : ''}" data-tab="tactics">方針</button><button class="${tab === 'analysis' ? 'on' : ''}" data-tab="analysis">分析</button></div>
    ${tab === 'fielders' || tab === 'pitchers' ? `
    ${rosterSummary(w)}
    <div class="card lk-bar">
      <div class="small">一軍 <b>${firstPs.length}</b>/${FIRST_TEAM_SIZE}人（投手${firstPs.filter((p) => p.mainPos === 'P').length}・野手${firstPs.filter((p) => p.mainPos !== 'P').length}）
        ${L.dirty ? '<span class="lose">未確定の変更があります</span>' : '<span class="muted">変更なし</span>'}</div>
      ${message ? `<div class="small lose">${esc(message)}</div>` : ''}
      ${L.dirty && problem ? `<div class="small lose">確定できません：${esc(problem)}</div>` : ''}
      <div class="row" style="margin-top:6px">
        <button id="lk-commit" ${!L.dirty || problem ? 'disabled' : ''}>確定</button>
        <button class="sub" id="lk-reset" ${!L.dirty ? 'disabled' : ''}>リセット</button>
        <button class="sub" id="lk-auto">${tab === 'fielders' ? '打順を自動に' : '投手を自動に'}</button>
      </div>
      <label class="small" style="display:block;margin-top:6px"><input type="checkbox" id="auto-roster" ${st.autoRoster ? 'checked' : ''}> 一軍・二軍の入れ替えを自動で行う（週1回）</label>
      ${st.autoRoster ? `<label class="small" style="display:block;margin-top:6px"><input type="checkbox" id="auto-youth" ${st.youth === false ? '' : 'checked'}> 優勝が決まった後や、Aクラスの見込みがなくなった後は、若手を試す</label>` : ''}
    </div>
    ${detail}
    <p class="muted small">長押しして持ち上げ、入れ替えたい選手や枠の上で離します。押して選んでから、相手を押しても入れ替わります。<b>長押しして動かさずに離すと、選手のページが開きます。</b>守備位置や番号が<span class="mis-so">黄</span>なら不慣れ、<span class="mis-ng">赤</span>なら不向きで、その試合の能力が下がります。${tab === 'pitchers' ? `先発は${ROTATION_MIN}〜${ROTATION_SIZE}人、セットアッパーは${SETUP_MIN}〜${SETUP_SIZE}人で組めます。これより少ないと、確定したときに自動で埋まります。けがや降格で抜けた枠も自動で埋まります。` : ''}<span class="pri">優</span>は、優先して使う選手、<span class="wear">勤</span>は、勤続疲労の多い選手です。</p>${order.html}` : ''}
    ${body}`;

  const analysis = el.querySelector<HTMLElement>('#lk-analysis');
  if (analysis) renderAnalysis(analysis);

  // ---- 操作 ----
  const after = () => app.refresh();
  el.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab as typeof tab; selected = null; message = ''; after(); }));
  bindOps(el, w.season.settings[w.userTeamId].tactics);
  el.querySelector('#off')?.addEventListener('change', (e) => { st.tactics.offense = (e.target as HTMLSelectElement).value as OffenseTactic; after(); });
  el.querySelector('#pit')?.addEventListener('change', (e) => { st.tactics.pitching = (e.target as HTMLSelectElement).value as PitchingTactic; after(); });
  el.querySelector('#use')?.addEventListener('change', (e) => { const v = (e.target as HTMLSelectElement).value as UseKey; if (v === 'normal') delete st.tactics.use; else st.tactics.use = v; after(); });
  el.querySelector('#auto-roster')?.addEventListener('change', (e) => { st.autoRoster = (e.target as HTMLInputElement).checked; after(); });
  el.querySelector('#auto-youth')?.addEventListener('change', (e) => { if ((e.target as HTMLInputElement).checked) delete st.youth; else st.youth = false; after(); });
  el.querySelectorAll<HTMLSelectElement>('[data-pos]').forEach((s) => s.addEventListener('change', () => { setLineupPos(L, Number(s.dataset.pos), s.value as LineupPos); after(); }));
  el.querySelector('#lk-commit')?.addEventListener('click', () => {
    if (!confirmPromises(w, L)) return;
    const why = commitLocker(w, L, todayOf(w));
    message = why ?? '';
    if (!why) {
      app.locker = openLocker(w);
      selected = null;
    }
    after();
  });
  el.querySelector('#lk-reset')?.addEventListener('click', () => { app.locker = openLocker(w); selected = null; message = ''; after(); });
  el.querySelector('#lk-auto')?.addEventListener('click', () => { resetToAuto(w, L, tab === 'fielders' ? 'lineup' : 'pitching'); message = ''; after(); });

  const doSwap = (a: string, b: string) => {
    const why = swapSlots(w, L, parseSlot(a), parseSlot(b), todayOf(w));
    message = why ?? '';
    selected = null;
    after();
  };
  bindPromote(el, w, () => { selected = null; after(); });
  bindPriority(el, w, after);
  const ikuseiAt = (slot: string) => { const id = slot.startsWith('area') ? null : playerOf(L, parseSlot(slot)); return id != null && pp(id).contract === 'ikusei'; };
  attachDnd(el, {
    onDrop: doSwap,
    onHold: (slot) => {
      const id = slot.startsWith('area') ? null : playerOf(L, parseSlot(slot));
      if (id == null) return;
      swallowClick();
      showPlayer(id);
    },
    onTap: (slot) => {
      if (selected == null) {
        if (slot.startsWith('area')) return;
        selected = slot;
        message = '';
        after();
      } else if (selected === slot) {
        selected = null;
        after();
      } else if (ikuseiAt(selected) || ikuseiAt(slot)) {
        // 育成選手は入れ替えられないので、選び直すだけにする
        selected = slot.startsWith('area') ? null : slot;
        message = '';
        after();
      } else doSwap(selected, slot);
    },
  });
  // 空き枠・置き場所は、押して選んだあとの入れ替え先にもなる
  el.querySelectorAll<HTMLElement>('.lk-empty, .lk-area').forEach((x) => x.addEventListener('click', () => {
    if (selected && x.dataset.slot) doSwap(selected, x.dataset.slot);
  }));
}
