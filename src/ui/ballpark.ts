// 球場の画面：特色と図、席の入り、改修、新球場。成績の「球場」の比較もここで作る
import { NEW_PARK, SCALES, SEAT_WORK, SITES, VISION, type ScaleKey, type SiteKey } from '../config/ballpark';
import type { SeatKey } from '../config/gate';
import {
  canBuild, hrFactor, NAME_MAX, orderPark, orderWork, parkOf, parkProfile, ownRent, planCost, seatsOf, stadiumRent, totalSeats, workOptions, type ParkPlan, type ParkProfile, type WorkKey, type WorkOption,
} from '../core/ballpark';
import { availableFunds } from '../core/finance';
import { estimateParkGain } from '../core/gate';
import type { World } from '../core/season/types';
import type { Stadium, Team } from '../core/types';
import { app } from './app';
import { esc, teamChip } from './common';
import { moneyLabel } from './money';

const SIZE = { small: '狭い', normal: '標準', large: '広い' } as const;
const FENCE = { low: '低い', normal: '標準', high: '高い' } as const;
const TURF = { natural: '天然芝', artificial: '人工芝' } as const;
const hrWord = (v: number) => (v >= 1.04 ? '出やすい' : v <= 0.96 ? '出にくい' : 'ふつう');
const hrClass = (v: number) => (v >= 1.04 ? 'good' : v <= 0.96 ? 'bad' : '');

/** 上から見た球場の図（距離の違いが形に出る） */
export function parkFigure(s: Stadium, f: ParkProfile, color: string, width = 300): string {
  const k = 1.32;
  const [cx, cy] = [160, 184];
  const at = (deg: number, m: number) => { const a = (deg * Math.PI) / 180; return [cx + Math.sin(a) * m * k, cy - Math.cos(a) * m * k] as const; };
  const xy = (p: readonly [number, number]) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
  const line = (grow: number) => {
    const r = (deg: number) => { const a = Math.abs(deg); return (a <= 22 ? f.center + (f.alley - f.center) * (a / 22) : f.alley + (f.wing - f.alley) * ((a - 22) / 23)) + grow; };
    return Array.from({ length: 19 }, (_, i) => xy(at(-45 + i * 5, r(-45 + i * 5)))).join(' L');
  };
  const grass = s.turf === 'natural' ? '#2f8f46' : '#1f9d7a';
  const wall = { low: 2, normal: 3.5, high: 6 }[s.fence];
  const label = (deg: number, m: number, t: string) => { const [x, y] = at(deg, m); return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" font-size="12" font-weight="700" fill="#fff">${t}</text>`; };
  const base = (deg: number, m: number) => { const [x, y] = at(deg, m); return `<rect x="${(x - 2.5).toFixed(1)}" y="${(y - 2.5).toFixed(1)}" width="5" height="5" fill="#fff" transform="rotate(45 ${x.toFixed(1)} ${y.toFixed(1)})"/>`; };
  return `<svg viewBox="0 0 320 206" width="${width}" style="max-width:100%;height:auto;display:block;margin:0 auto" role="img" aria-label="両翼${f.wing}メートル、中堅${f.center}メートル">
    <path d="M${cx} ${cy + 14} L${line(17)} Z" fill="${esc(color)}" opacity=".55"/>
    <path d="M${cx} ${cy + 3} L${line(0)} Z" fill="${grass}" stroke="#ffc52e" stroke-width="${wall}" stroke-linejoin="round"/>
    <path d="M${xy(at(0, -4))} L${xy(at(-45, 36))} Q${xy(at(0, 62))} ${xy(at(45, 36))} Z" fill="#a8743f"/>
    <path d="M${xy(at(0, 6))} L${xy(at(-33, 24))} L${xy(at(0, 36))} L${xy(at(33, 24))} Z" fill="${grass}"/>
    <path d="M${xy(at(-45, f.wing))} L${cx} ${cy} L${xy(at(45, f.wing))}" fill="none" stroke="#fff" stroke-width="1" opacity=".8"/>
    ${base(0, 0)}${base(-45, 27.4)}${base(45, 27.4)}${base(0, 38.8)}
    ${s.terrace ? `<path d="M${xy(at(-30, f.alley - 2))} L${xy(at(-15, f.alley))} M${xy(at(15, f.alley))} L${xy(at(30, f.alley - 2))}" stroke="#ff7a7a" stroke-width="5"/>` : ''}
    ${label(-38, f.wing - 17, `${f.wing}m`)}${label(38, f.wing - 17, `${f.wing}m`)}${label(0, f.center - 14, `${f.center}m`)}
    ${s.dome ? `<path d="M${cx} ${cy + 14} L${line(17)} Z" fill="#cfe3ff" opacity=".13" stroke="#cfe3ff" stroke-width="1.5" stroke-dasharray="5 4"/>` : ''}
  </svg>`;
}

/** 球場の紹介（1球場分） */
function profileCard(w: World, t: Team, own: boolean): string {
  const s = t.stadium;
  const f = parkProfile(w, t);
  const st = w.season.parkStats?.[t.id];
  const row = (k: string, v: string) => `<tr><td class="tl muted">${k}</td><td class="tl">${v}</td></tr>`;
  return `<div class="pk-name">${esc(s.name)}</div>${parkFigure(s, f, t.colorMain)}
    <table class="box pk-table">
      ${row('広さ', `${SIZE[s.size]}（両翼${f.wing}m・中堅${f.center}m）`)}
      ${row('フェンス', `${FENCE[s.fence]}（${f.fence.toFixed(1)}m）${s.terrace ? '・ホームランテラスあり' : ''}`)}
      ${row('芝・屋根', `${TURF[s.turf]}・${s.dome ? 'ドーム' : '屋外'}${s.seaside ? '（海沿い）' : ''}`)}
      ${own ? row('座席', `${totalSeats(w, t.id).toLocaleString()}席${parkOf(w, t.id)?.vision ? `・大型ビジョン${parkOf(w, t.id)!.vision > 1 ? '（特大）' : ''}` : ''}`) : ''}
      ${row('本塁打', `<span class="fit ${hrClass(f.hr)}">${hrWord(f.hr)}</span>平均の${f.hr.toFixed(2)}倍${st ? `　今年は1試合${(st.hr / st.g).toFixed(1)}本` : ''}`)}
      ${row('風', f.wind)}
      ${row('名物', f.food)}
    </table>`;
}

/** 次の試合のカードに出す、球場の短い説明 */
export function parkShort(w: World, t: Team): string {
  const f = parkProfile(w, t);
  return `両翼${f.wing}m・中堅${f.center}m｜本塁打は${hrWord(f.hr)}`;
}

// ---------- 改修 ----------

/** 増える収入の見込み（座席とビジョンだけ） */
function gainText(w: World, o: WorkOption): string {
  if (o.key !== 'seat' && o.key !== 'vision') return '';
  const g = o.key === 'seat' ? estimateParkGain(w, w.userTeamId, { [o.to as SeatKey]: SEAT_WORK[o.to as SeatKey].add }) : estimateParkGain(w, w.userTeamId, {}, VISION.light);
  if (g < 100) return '<div class="small">今のファンの数では席が余っているので、増やしても収入は増えません。</div>';
  const net = g - o.upkeep;
  return `<div class="small">今のファンの数なら、収入は<b>年に約${moneyLabel(g)}</b>増える見込み${net <= 0 ? '<span class="lose">（維持費のほうが高くつきます）</span>' : `（維持費を引いて約${moneyLabel(net)}）`}</div>`;
}

function workCard(w: World, o: WorkOption): string {
  return `<div class="pk-work"><b>${o.name}</b><div class="small muted">${o.note}</div>${gainText(w, o)}
    <div class="small">工事費 ${moneyLabel(o.cost)}${o.upkeep ? `・維持費 年${moneyLabel(o.upkeep)}` : ''}・${o.done}年の開幕から</div>
    ${o.why ? `<div class="small muted">${o.why}</div>` : canBuild(w) ? `<button class="sub" data-work="${o.key}" data-to="${o.to ?? ''}">この工事を頼む</button>` : ''}</div>`;
}

// ---------- 新球場 ----------
let plan: ParkPlan | null = null;
/** 案を作ったセーブ（別のセーブを開いたら作り直す） */
let planSeed: number | null = null;
let planOpen = false;
let seatOpen = true;
let shapeOpen = false;

function newPlan(t: Team): ParkPlan {
  return { name: `新${t.shortName}スタジアム`.slice(0, NAME_MAX), site: 'suburb', scale: 'middle', size: t.stadium.size, fence: t.stadium.fence, turf: t.stadium.turf, terrace: t.stadium.terrace, dome: false };
}

function planCard(w: World, t: Team): string {
  const p = parkOf(w);
  const loan = p?.loan ? `<p class="small">分割払い：年${moneyLabel(p.loan.yearly)}・残り${p.loan.left}回</p>` : '';
  if (p?.build) {
    const b = p.build;
    const f = parkProfile(w, { ...t, stadium: b.stadium });
    return `<div class="card"><b>建設中：${esc(b.stadium.name)}</b><p class="small">${b.open}年の開幕から使います（両翼${f.wing}m・中堅${f.center}m）</p>${parkFigure(b.stadium, f, t.colorMain, 240)}${loan}</div>`;
  }
  if (p?.loan) return `<div class="card"><p class="small">今の球場の支払いが終わるまで、次の新球場は建てられません。</p>${loan}</div>`;
  if (!plan || planSeed !== w.seed) { plan = newPlan(t); planSeed = w.seed; }
  const x = plan;
  const c = planCost(x);
  const site = SITES.find((s) => s.key === x.site)!;
  const scale = SCALES.find((s) => s.key === x.scale)!;
  const stadium: Stadium = { ...x, seaside: site.seaside && !x.dome };
  const f = parkProfile(w, { ...t, stadium });
  const opt = (v: string, l: string, cur: string) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${l}</option>`;
  const sel = (key: string, label: string, list: [string, string][], cur: string) => `<label class="pk-field"><span>${label}</span><select data-plan="${key}">${list.map(([v, l]) => opt(v, l, cur)).join('')}</select></label>`;
  return `<details class="card" id="pk-plan" ${planOpen ? 'open' : ''}><summary><b>新しい球場を建てる</b></summary>
    <p class="small">数年がかりの大事業です。頭金を払って着工し、<b>${NEW_PARK.build}シーズン後</b>に開場します。残りは${NEW_PARK.years}年の分割で、年度の終わりに払います。</p>
    <p class="small">使用料がなくなる分、1席あたりの球場運営費が下がり、グッズ・飲食の売上が${Math.round((NEW_PARK.goods - 1) * 100)}%増えます。開場から${NEW_PARK.fresh.length}年は、話題で客足も伸びます。今の球場の増設やビジョンは引き継げません。席が埋まる人気がないと、支払いが重い負担になります。</p>
    <label class="pk-field"><span>球場名</span><input data-plan-name value="${esc(x.name)}" maxlength="${NAME_MAX}"></label>
    ${sel('site', '場所', SITES.map((s) => [s.key, `${s.name}（${moneyLabel(s.cost)}）`]), x.site)}
    <p class="muted small">${site.note}${site.light ? `（ライト層の来場 +${Math.round(site.light * 100)}%）` : ''}</p>
    ${sel('scale', '客席', SCALES.map((s) => [s.key, `${s.name}（${moneyLabel(s.cost)}）`]), x.scale)}
    <p class="muted small">約${Math.round(33000 * scale.seats).toLocaleString()}席</p>
    ${sel('size', '広さ', Object.entries(SIZE), x.size)}${sel('fence', 'フェンス', Object.entries(FENCE), x.fence)}${sel('turf', '芝', Object.entries(TURF), x.turf)}
    <div class="row" style="margin:6px 0"><label><input type="checkbox" data-plan-on="terrace" ${x.terrace ? 'checked' : ''}> ホームランテラス</label><label><input type="checkbox" data-plan-on="dome" ${x.dome ? 'checked' : ''}> ドーム（${moneyLabel(NEW_PARK.roof)}）</label></div>
    ${parkFigure(stadium, f, t.colorMain, 260)}
    <p class="small" style="text-align:center">両翼${f.wing}m・中堅${f.center}m｜本塁打は${hrWord(f.hr)}</p>
    <table class="box pk-table"><tr><td class="tl">総額</td><td>${moneyLabel(c.total)}</td></tr><tr><td class="tl">頭金（すぐに払う）</td><td><b>${moneyLabel(c.down)}</b></td></tr><tr><td class="tl">分割（${NEW_PARK.years}年間）</td><td>年${moneyLabel(c.yearly)}</td></tr><tr><td class="tl">球場運営費</td><td>年${moneyLabel(stadiumRent(w, t.id))} → ${moneyLabel(ownRent(scale.seats) + (x.dome ? NEW_PARK.roofUpkeep : 0))}</td></tr><tr><td class="tl">使える資金</td><td>${moneyLabel(availableFunds(w))}</td></tr></table>
    ${canBuild(w) ? '<button id="pk-order" style="width:100%;margin-top:8px">この球場を建てる</button>' : '<p class="muted small">頼めるのは、シーズンが終わってから開幕までの間だけです。</p>'}
  </details>`;
}

// ---------- 球場のタブ ----------

export function renderParkTab(w: World): string {
  const t = w.teams.find((x) => x.id === w.userTeamId)!;
  const g = w.season.gate?.[t.id];
  const p = parkOf(w);
  const opts = workOptions(w);
  const seats = opts.filter((o) => o.key === 'seat' || o.key === 'vision');
  const shape = opts.filter((o) => o.key !== 'seat' && o.key !== 'vision');
  return `<div class="card">${profileCard(w, t, true)}</div>
    ${g ? `<h2>席の入り（${w.season.year}年）</h2><div class="card"><table class="box"><tr><th class="tl">席種</th><th>座席数</th><th>平均の入り</th><th>満員</th></tr>
      ${seatsOf(w, t.id).map((s) => `<tr><td class="tl">${s.name}</td><td>${s.capacity.toLocaleString()}</td><td>${Math.min(100, Math.round((g.seats[s.key] / g.games / s.capacity) * 100))}%</td><td>${g.full?.[s.key] ?? 0}試合</td></tr>`).join('')}</table></div>` : ''}
    ${p?.works.length ? `<h2>工事中</h2><div class="card">${p.works.map((x) => `<div class="pk-work"><b>${x.name}</b><div class="small">${x.done}年の開幕から使えます</div></div>`).join('')}</div>` : ''}
    <h2>球場の改修</h2>
    <div class="card"><div class="row" style="justify-content:space-between"><span>使える資金</span><b class="big">${moneyLabel(availableFunds(w))}</b></div>
      <p class="muted small">${canBuild(w) ? '工事費はその場で払います。座席と屋根は大きな工事なので、終わるのは次の年です。' : '工事を頼めるのは、シーズンが終わってから開幕までの間だけです。'}広さやフェンスは打者向き・投手向きを変えるもので、相手チームにも同じように効きます。</p></div>
    <details class="card" data-pk="seat" ${seatOpen ? 'open' : ''}><summary><b>座席・ビジョン</b></summary>${seats.map((o) => workCard(w, o)).join('')}</details>
    <details class="card" data-pk="shape" ${shapeOpen ? 'open' : ''}><summary><b>フェンス・テラス・芝・屋根</b></summary>${shape.map((o) => workCard(w, o)).join('')}</details>
    <h2>新球場</h2>${planCard(w, t)}`;
}

export function bindParkTab(el: HTMLElement, w: World): void {
  el.querySelectorAll<HTMLElement>('[data-work]').forEach((b) => b.addEventListener('click', () => {
    const to = b.dataset.to || undefined;
    const o = workOptions(w).find((x) => x.key === b.dataset.work && x.to === to);
    if (!o || !confirm(`${o.name}工事を頼みますか？\n工事費 ${moneyLabel(o.cost)}${o.upkeep ? `・維持費 年${moneyLabel(o.upkeep)}` : ''}\n${o.done}年の開幕から使えます。取り消しはできません。`)) return;
    const why = orderWork(w, o.key as WorkKey, to);
    if (why) alert(why);
    app.refresh();
  }));
  el.querySelectorAll<HTMLDetailsElement>('details[data-pk]').forEach((d) => d.addEventListener('toggle', () => { if (d.dataset.pk === 'seat') seatOpen = d.open; else shapeOpen = d.open; }));
  el.querySelector<HTMLDetailsElement>('#pk-plan')?.addEventListener('toggle', (e) => { planOpen = (e.target as HTMLDetailsElement).open; });
  el.querySelector<HTMLInputElement>('[data-plan-name]')?.addEventListener('input', (e) => { if (plan) plan.name = (e.target as HTMLInputElement).value; });
  el.querySelectorAll<HTMLSelectElement>('[data-plan]').forEach((s) => s.addEventListener('change', () => {
    if (!plan) return;
    const v = s.value;
    const k = s.dataset.plan;
    if (k === 'site') plan.site = v as SiteKey;
    else if (k === 'scale') plan.scale = v as ScaleKey;
    else if (k === 'size') plan.size = v as Stadium['size'];
    else if (k === 'fence') plan.fence = v as Stadium['fence'];
    else plan.turf = v as Stadium['turf'];
    app.refresh();
  }));
  el.querySelectorAll<HTMLInputElement>('[data-plan-on]').forEach((c) => c.addEventListener('change', () => { if (plan) plan[c.dataset.planOn as 'terrace' | 'dome'] = c.checked; app.refresh(); }));
  el.querySelector('#pk-order')?.addEventListener('click', () => {
    if (!plan) return;
    const c = planCost(plan);
    if (!confirm(`「${plan.name.trim()}」を建てますか？\n頭金 ${moneyLabel(c.down)}をすぐに払い、残りは年${moneyLabel(c.yearly)}を${NEW_PARK.years}年間払います。\n取り消しはできません。`)) return;
    const why = orderPark(w, plan);
    if (why) alert(why);
    else plan = null;
    app.refresh();
  });
}

// ---------- 成績の「球場」 ----------

let picked: number | null = null;
export function parkCompare(w: World): string {
  const list = w.teams.map((t) => ({ t, v: hrFactor(w, t), s: w.season.parkStats?.[t.id] })).sort((a, b) => b.v - a.v);
  const cur = w.teams.find((t) => t.id === picked) ?? w.teams.find((t) => t.id === w.userTeamId) ?? w.teams[0];
  return `<div class="card"><p class="small">本塁打の出やすさは、広さ・フェンス・テラス・気温から出した目安です（全球場の平均が1.00）。球場名を押すと、下に特色が出ます。</p>
    <table class="box pk-list"><tr><th class="tl">球場</th><th>出やすさ</th><th>1試合の本塁打</th><th>1試合の得点</th></tr>
    ${list.map(({ t, v, s }) => `<tr class="${t.id === w.userTeamId ? 'mine' : ''}"><td class="tl">${teamChip(t)} <button class="pk-link" data-park="${t.id}">${esc(t.stadium.name)}</button></td><td><span class="fit ${hrClass(v)}" style="margin:0">${v.toFixed(2)}</span></td><td>${s ? (s.hr / s.g).toFixed(2) : '-'}</td><td>${s ? (s.r / s.g).toFixed(1) : '-'}</td></tr>`).join('')}</table>
    <p class="muted small">1試合の本塁打と得点は、今年その球場で行った一軍の試合の、両チームの合計です。</p></div>
    <h2 id="pk-picked">${esc(cur.name)}の球場</h2><div class="card">${profileCard(w, cur, cur.id === w.userTeamId)}</div>`;
}
export function bindParkCompare(el: HTMLElement): void {
  el.querySelectorAll<HTMLElement>('[data-park]').forEach((b) => b.addEventListener('click', () => {
    picked = Number(b.dataset.park);
    app.refresh();
    document.querySelector('#pk-picked')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));
}
