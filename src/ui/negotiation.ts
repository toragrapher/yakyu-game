// 契約交渉の画面の部品：相手の希望、条件の入力、回答待ちの表示、オフの日付
import { DEAL_MAX_YEARS } from '../config/deal';
import { DEADLINE_NOTICE, OFF_CALENDAR } from '../config/calendar';
import { MAX_TRIES } from '../config/negotiation';
import { daysToDeadline } from '../core/foreign';
import { autoBonus, outlook, priorityText, sendOffer, talkOf, target, waitingTalks, wishView, withdrawOffer } from '../core/negotiation';
import { TRUST_RANK, WARY_SALARY } from '../config/newClub';
import { wariness } from '../core/newClub';
import { passWeek } from '../core/offseason/offseason';
import { phaseTo } from '../core/calendar';
import { Rng } from '../core/rng';
import { dateLabel, daysBetween } from '../core/season/dates';
import type { Talk, Terms, World } from '../core/season/types';
import { endSkip, startSkip } from '../core/skipSummary';
import { app } from './app';
import { esc } from './common';
import { moneyLabel, moneyShort } from './money';
import { moneyStepper, readMoney } from './moneyInput';
import { faceOf } from './face';
import { playerLink } from './playerPage';
import { joinedTeam, marksHtml, resultBadge } from './talkResult';
import { termsText } from './terms';
import { runMarketShow, takeMarketEvents } from './marketShow';
import { MIN_SALARY_IKUSEI, MIN_SALARY_ROSTER } from '../config/budget';
import { FOREIGN_MAX_SALARY } from '../config/foreign';
import { INCENTIVES, type IncentiveKind } from '../config/relations';
import { incentiveKinds, needOf, seasonPart } from '../core/incentive';
import { showSkipSummary } from './skipSummary';

/** 入力中の条件（画面を描き直しても残す）と、開いている選手 */
const drafts = new Map<number, Terms>();
let openId: number | null = null;
let draftsFor: World | null = null;

/** 希望の幅の真ん中。きりのよい額にし、出せる下限より低くしない */
const startSalary = (w: World, id: number, [a, b]: [number, number]) => { const v = (a + b) / 2; const s = v < 3000 ? 10 : 100; return Math.max(minTerm(w, id), Math.round(v / s) * s); };
/** その相手に出せる、いちばん低い年俸 */
const minTerm = (w: World, id: number) => (target(w, id)?.kind === 'foreign' ? 100 : MIN_SALARY_ROSTER);
const range = ([a, b]: [number, number]) => (a === b ? moneyShort(a) : `${moneyShort(a)}〜${moneyShort(b)}`);

/** 今の入力（なければ、わかっている希望の真ん中から始める） */
export function draftOf(w: World, id: number): Terms {
  if (draftsFor !== w) { drafts.clear(); draftsFor = w; }
  let d = drafts.get(id);
  if (!d) {
    const v = wishView(w, id);
    const old = talkOf(w, id)?.terms;
    // 契約更改は1年契約から始める（FA権を持つ選手の引き留めだけは、相手の希望に合わせる）
    const renew = target(w, id)?.kind === 'stay' && !w.offseason?.faInfo?.[id];
    d = renew ? { salary: w.offseason!.contracts[id].wish, years: w.offseason!.contracts[id].status === 'option' ? 2 : 1, bonus: 0, firstTeam: false } : old ? { ...old, ...(old.incentive ? { incentive: { ...old.incentive } } : {}) } : { salary: startSalary(w, id, v.salary), years: v.years ?? 1, bonus: 0, firstTeam: v.firstTeam ?? false };
    drafts.set(id, d);
  }
  return d;
}
export const clearDraft = (id: number) => drafts.delete(id);


/** 設立して間もない間のお知らせ：希望額が高めになっていること */
export function waryNote(w: World): string {
  const k = wariness(w);
  if (k <= 0) return '';
  return `<div class="card small"><b>新しい球団への不安</b><p>できたばかりの球団なので、選手の希望額が約${Math.round(WARY_SALARY * k * 100)}%高く、同じ条件でも断られやすくなっています。年数がたつほど和らぎ、${TRUST_RANK}位以内に入ると早くなくなります。</p></div>`;
}

/** 相手の希望（スカウトとデータ分析室の力で、わかることが増える） */
export function wishHtml(w: World, id: number): string {
  const v = wishView(w, id);
  const unknown = '<span class="muted">不明</span>';
  return `<div class="ng-wish"><span>希望の年俸 <b>${range(v.salary)}</b></span><span>年数 ${v.years ? `<b>${v.years}年</b>` : unknown}</span>
    <span>一軍確約 ${v.firstTeam == null ? unknown : `<b>${v.firstTeam ? '望んでいる' : 'こだわらない'}</b>`}</span><span>重く見ること ${v.priority ? `<b>${priorityText(v.priority)}</b>` : unknown}</span></div>`;
}

/** 自動で決まる契約金（ない相手には出さない） */
function bonusHtml(w: World, id: number): string {
  const kind = target(w, id)?.kind;
  return kind === 'foreign' || kind === 'fa' ? `<span class="small" data-ng-bonus="${id}">${bonusText(w, id)}</span>` : '';
}
const bonusText = (w: World, id: number) => { const b = autoBonus(target(w, id)!.kind, draftOf(w, id).salary); return `契約金 <b>${moneyLabel(b)}</b><span class="muted">（年俸に合わせて自動）</span>`; };

/** 条件の入力欄（年俸・年数・一軍確約・出来高） */
export function termsInputs(w: World, id: number, withSalary = true): string {
  const d = draftOf(w, id);
  const free = target(w, id)?.kind === 'free';
  const kind = free ? `<label>契約 <select data-ng-i="${id}"><option value="" ${d.ikusei ? '' : 'selected'}>支配下</option><option value="1" ${d.ikusei ? 'selected' : ''}>育成</option></select></label>` : '';
  if (d.ikusei) return `<div class="ng-in">${kind}<span class="small">年俸${moneyLabel(MIN_SALARY_IKUSEI)}。受けるかどうかは、選手しだいです。</span></div>`;
  return `<div class="ng-in">${kind}
    ${withSalary ? `<div class="ng-pay"><span>年俸</span>${moneyStepper(`data-ng-s="${id}"`, d.salary, minTerm(w, id), FOREIGN_MAX_SALARY * 2)}</div>` : ''}
    <label>年数 <select data-ng-y="${id}">${Array.from({ length: DEAL_MAX_YEARS }, (_, i) => `<option value="${i + 1}" ${d.years === i + 1 ? 'selected' : ''}>${i + 1}年</option>`).join('')}</select></label>
    ${withSalary ? bonusHtml(w, id) : ''}
    <label><input type="checkbox" data-ng-f="${id}" ${d.firstTeam ? 'checked' : ''}> 一軍確約</label>
    <label>出来高 <select data-ng-k="${id}"><option value="">なし</option>${incentiveKinds(target(w, id)!.p).map((k) => `<option value="${k}" ${d.incentive?.kind === k ? 'selected' : ''}>${INCENTIVES[k].label}</option>`).join('')}</select></label>
    ${d.incentive && seasonPart(w) < 1 && d.incentive.kind !== 'title' ? `<span class="small muted">途中の入団なので、今年は${needOf(d.incentive.kind, seasonPart(w))}${INCENTIVES[d.incentive.kind].unit}で達成です。</span>` : ''}
    ${d.incentive ? `<div class="ng-pay"><span>達成したら</span>${moneyStepper(`data-ng-m="${id}"`, d.incentive.amount, 20, FOREIGN_MAX_SALARY)}</div>` : ''}</div>`;
}

/** 見込み（知識が高いときだけ） */
export function outlookHtml(w: World, id: number, salary?: number): string {
  return wishView(w, id).outlook ? `<span class="small" data-ng-look="${id}">${outlookText(w, id, salary)}</span>` : '';
}
function outlookText(w: World, id: number, salary?: number): string {
  const d = draftOf(w, id);
  if (d.ikusei) return '';
  const o = outlook(w, id, salary == null ? d : { ...d, salary });
  return `この条件での見込み：<b class="${o === '高い' ? 'up' : o === '低い' ? 'down' : ''}">${o}</b>`;
}

/** 打っている途中の金額に合わせて、見込みだけを書き直す（画面全体は描き直さず、入力を続けられるようにする） */
export function updateOutlook(el: HTMLElement, w: World, id: number): void {
  const box = el.querySelector(`[data-ng-look="${id}"]`);
  const offer = el.querySelector<HTMLInputElement>(`[data-offer="${id}"]`);
  const bonus = el.querySelector(`[data-ng-bonus="${id}"]`);
  if (bonus) bonus.innerHTML = bonusText(w, id);
  if (box) box.innerHTML = outlookText(w, id, offer ? readMoney(offer.value) : undefined);
}

/** 1人分の交渉欄。closed なら、新しい条件は出せない */
export function talkHtml(w: World, id: number, closed: boolean): string {
  const t = talkOf(w, id);
  if (t?.status === 'waiting') {
    return `<div class="ng-box ng-wait"><b>回答待ち</b>（${dateLabel(t.due)}ごろまで）<div class="small">${termsText(t.terms)}</div><button class="sub" data-ng-back="${id}">取り下げる</button></div>`;
  }
  if (t && (t.status === 'over' || t.status === 'signed')) return `<div class="ng-box small">${resultBadge(w, t)} ${esc(t.message)}<div class="muted">出した条件：${termsText(t.terms)}</div>${marksHtml(t.marks)}</div>`;
  if (!target(w, id)) return '';
  const said = t?.status === 'counter' ? `<div class="ng-box ng-say">${resultBadge(w, t)} ${esc(t.message)}${marksHtml(t.marks)}<div class="small muted">前の条件：${termsText(t.terms)}（${t.tries}/${MAX_TRIES}回）</div></div>` : '';
  if (closed) return wishHtml(w, id) + said;
  if (openId !== id) return `${wishHtml(w, id)}${said}<button data-ng-open="${id}">${t ? '条件を出し直す' : '交渉する'}</button>`;
  return `${wishHtml(w, id)}${said}<div class="ng-box">${termsInputs(w, id)}${outlookHtml(w, id)}
    <div class="row"><button data-ng-send="${id}">この条件を出す</button><button class="sub" data-ng-close="1">閉じる</button></div>
    <div class="muted small">回答まで5〜9日かかります。待っている間、この条件の分は使える資金から引かれます。</div></div>`;
}

/** 入力欄の動き（契約更改の引き留めでも使う） */
export function bindTerms(el: HTMLElement, w: World): void {
  const on = (sel: string, fn: (x: HTMLInputElement) => void) => el.querySelectorAll<HTMLInputElement>(sel).forEach((x) => x.addEventListener('change', () => { fn(x); app.refresh(); }));
  // 金額は打つたびに覚える。「入力が終わった」合図（change）は、区切りを入れ直す欄ではiPhoneのSafariで出ないので頼らない
  const typed = (sel: string, fn: (x: HTMLInputElement) => number) => el.querySelectorAll<HTMLInputElement>(sel).forEach((x) => x.addEventListener('input', () => updateOutlook(el, w, fn(x))));
  typed('[data-ng-s]', (x) => { const id = Number(x.dataset.ngS); draftOf(w, id).salary = readMoney(x.value); return id; });
  on('[data-ng-i]', (x) => { const d = draftOf(w, Number(x.dataset.ngI)); if (x.value) d.ikusei = true; else delete d.ikusei; });
  typed('[data-ng-m]', (x) => { const id = Number(x.dataset.ngM); const c = draftOf(w, id).incentive; if (c) c.amount = readMoney(x.value); return id; });
  on('[data-ng-k]', (x) => { const d = draftOf(w, Number(x.dataset.ngK)); if (x.value) d.incentive = { kind: x.value as IncentiveKind, amount: d.incentive?.amount || Math.max(100, Math.round(d.salary * 0.2 / 100) * 100) }; else delete d.incentive; });
  on('[data-ng-y]', (x) => { draftOf(w, Number(x.dataset.ngY)).years = Number(x.value); });
  on('[data-ng-f]', (x) => { draftOf(w, Number(x.dataset.ngF)).firstTeam = x.checked; });
}

/** 交渉の経過と結果の一覧（候補から消えた選手の分も残す）。回答待ち・話し合いの続くものを上に、終わったものは新しい順 */
export function talkResults(w: World, kind: Talk['kind']): string {
  const order = { counter: 0, waiting: 1, signed: 2, over: 2 } as const;
  const list = Object.values(w.talks ?? {}).filter((t) => t.kind === kind).sort((a, b) => order[a.status] - order[b.status] || (b.closed ?? b.sent).localeCompare(a.closed ?? a.sent));
  if (!list.length) return '';
  const n = (st: Talk['status']) => list.filter((t) => t.status === st).length;
  return `<h2>交渉の経過と結果（${list.length}人）</h2><div class="card"><p class="small">合意 <b>${n('signed')}</b>・話し合い中 <b>${n('counter')}</b>・回答待ち <b>${n('waiting')}</b>・終わった交渉 <b>${n('over')}</b></p>
    ${list.map((t) => {
      const p = w.players.find((x) => x.id === t.playerId) ?? w.foreign?.candidates.find((x) => x.id === t.playerId);
      return `<div class="prow ng-row">${p ? faceOf(p) : ''}<div class="grow"><div>${p && p.teamId != null ? playerLink(p) : `<b>${esc(t.name)}</b>`} ${joinedTeam(w, t)}</div><div>${resultBadge(w, t)} <span class="muted small">${t.status === 'waiting' ? `${dateLabel(t.due)}ごろまでに回答` : t.closed ? dateLabel(t.closed) : ''}</span></div>
        ${t.message && t.status !== 'waiting' ? `<div class="small">${esc(t.message)}</div>` : ''}<div class="small muted">条件：${termsText(t.terms)}</div>${t.status === 'waiting' ? '' : marksHtml(t.marks)}
        ${t.status === 'counter' && target(w, t.playerId) ? `<button class="sub" data-ng-jump="${t.playerId}" style="margin-top:6px">条件を出し直す</button>` : ''}</div></div>`;
    }).join('')}</div>`;
}

export function bindTalks(el: HTMLElement, w: World): void {
  const on = (sel: string, fn: (b: HTMLElement) => void) => el.querySelectorAll<HTMLElement>(sel).forEach((b) => b.addEventListener('click', () => { fn(b); app.refresh(); }));
  bindTerms(el, w);
  on('[data-ng-open]', (b) => { openId = Number(b.dataset.ngOpen); });
  on('[data-ng-close]', () => { openId = null; });
  el.querySelectorAll<HTMLElement>('[data-ng-jump]').forEach((b) => b.addEventListener('click', () => {
    openId = Number(b.dataset.ngJump);
    app.refresh();
    document.querySelector(`[data-ng-send="${openId}"]`)?.closest('.ng-row')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }));
  on('[data-ng-back]', (b) => { if (confirm('出している条件を取り下げますか？')) withdrawOffer(w, Number(b.dataset.ngBack)); });
  on('[data-ng-send]', (b) => {
    const id = Number(b.dataset.ngSend);
    const d = draftOf(w, id);
    const x = target(w, id);
    if (x) d.bonus = d.ikusei ? 0 : autoBonus(x.kind, d.salary);
    if (!x || !confirm(`この条件を出しますか？\n${termsText(d)}${d.years > 1 ? `\n${d.years}年の間、年俸は変わりません。途中で自由契約にすると、残りの年俸を払います。` : ''}${d.incentive ? `\n出来高：達成した年度の終わりに払います。達成しなければ払いません。` : ''}${d.firstTeam ? '\n一軍確約：二軍に落とすと、違約金などの代償があります。' : ''}`)) return;
    const rng = new Rng(0);
    rng.state = w.rngState;
    const why = sendOffer(w, rng, id, { ...d, ...(d.incentive ? { incentive: { ...d.incentive } } : {}) });
    w.rngState = rng.state;
    if (why) alert(why);
    else {
      openId = null;
      clearDraft(id);
    }
  });
}

// ---------- オフの日付 ----------

const PHASE_NAME = { contracts: '契約更改', fa: 'FA交渉', active: '現役ドラフト', roster: 'ストーブリーグ', camp: 'キャンプ' } as const;

/** オフの日付と「1週間進む」 */
export function offBar(w: World): string {
  const off = w.offseason;
  if (!off?.date || off.phase === 'draft') return '';
  const end = phaseTo(off, off.phase);
  const left = Math.max(0, daysBetween(off.date, end));
  const n = waitingTalks(w).length;
  const canPass = (off.phase === 'fa' && off.fa?.phase === 'bid') || off.phase === 'roster';
  return `<div class="card off-bar"><div class="row" style="justify-content:space-between"><span><b class="big">${dateLabel(off.date)}</b>　${PHASE_NAME[off.phase]}</span><span class="small muted">${OFF_CALENDAR[off.phase].from === OFF_CALENDAR[off.phase].to ? '' : `${dateLabel(end)}まで あと${left}日`}</span></div>
    ${n ? `<div class="small">回答待ちの交渉：<b>${n}件</b></div>` : ''}
    ${canPass && left > 0 ? '<button data-off-week="1" style="width:100%;margin-top:6px">1週間進む</button>' : ''}</div>`;
}

export function bindOffBar(el: HTMLElement, w: World): void {
  el.querySelectorAll('[data-off-week]').forEach((b) => b.addEventListener('click', () => {
    const start = startSkip(w);
    const why = passWeek(w);
    if (why) return alert(why);
    const events = takeMarketEvents(w);
    const sum = endSkip(w, start);
    app.refresh();
    void runMarketShow(w, events).then(() => showSkipSummary(sum));
  }));
}

/** 助っ人の交渉とトレードの期限が近いときの知らせ */
export function deadlineNotice(w: World): string {
  const n = daysToDeadline(w);
  if (n == null || n > DEADLINE_NOTICE) return '';
  return `<div class="card small dl-note">助っ人の交渉・トレード${w.offseason ? '' : '・育成選手の支配下登録'}の期限（${w.offseason ? '1月31日' : '7月31日'}）まで、<b>${n === 0 ? '今日が最後' : `あと${n}日`}</b>です。交渉の回答には5〜9日かかります。</div>`;
}
