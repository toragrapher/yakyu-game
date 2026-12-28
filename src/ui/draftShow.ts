// ドラフトの演出：指名ボード（1位の入札、2位以降の指名が1球団ずつ埋まる）、くじ（封筒を選ぶ・開ける）
// 画面全体に重ねて表示する。描き直しで消えないよう、#app の外（body）に置く
import { faceOf } from './face';
import { currentTeam, lotteryOdds, priorityLeague } from '../core/draft';
import { LEAGUE_NAMES } from '../config/league';
import { fullName } from '../core/labels';
import type { DraftEvent, DraftLottery, World } from '../core/season/types';
import { esc, teamChip } from './common';
import { boardHtml, boardTeams, cellBody, resultCells, type BoardCell, type BoardRound } from './draftBoard';

let showing = false;
/** くじを選ぶ窓を出している間 */
let picking = false;
/** 演出の途中か（途中なら、たまった出来事をまだ取り出さない） */
export const draftShowing = (): boolean => showing || picking;

function overlay(): HTMLElement {
  const el = document.createElement('div');
  el.className = 'ds-overlay';
  document.body.appendChild(el);
  return el;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const SPEED_KEY = 'yakyu-draft-speed';
let quick = ((): boolean => { try { return localStorage.getItem(SPEED_KEY) === 'fast'; } catch { return false; } })();

/** 指名ボードの画面。枠を1つずつ埋めていく */
class Stage {
  el = overlay();
  skipped = false;
  private wake: (() => void) | null = null;
  constructor(private w: World) {
    this.el.classList.add('db-over');
    this.el.innerHTML = `<div class="db-stage"><div class="db-main"></div><div class="db-ctl"><button class="sub" data-quick></button><button class="sub" data-skip>とばす</button><button data-next style="display:none">次へ</button></div></div>`;
    const q = this.el.querySelector<HTMLElement>('[data-quick]')!;
    const label = () => { q.textContent = quick ? '速さ：はやい' : '速さ：ふつう'; };
    label();
    q.addEventListener('click', () => { quick = !quick; try { localStorage.setItem(SPEED_KEY, quick ? 'fast' : 'normal'); } catch { /* 覚えられなくても遊べる */ } label(); this.wake?.(); });
    this.el.querySelector('[data-skip]')!.addEventListener('click', () => { this.skipped = true; this.wake?.(); });
  }
  board(r: BoardRound, cells: Map<number, BoardCell>, title?: string): void {
    this.el.querySelector('.db-main')!.innerHTML = boardHtml(this.w, r, cells, title);
  }
  set(teamId: number, c: BoardCell): void {
    const x = this.el.querySelector<HTMLElement>(`[data-db="${teamId}"]`);
    if (!x) return;
    x.classList.remove('db-empty', 'db-now', 'db-done', 'db-end');
    x.classList.add(`db-${c.state}`);
    x.querySelector('.db-body')!.innerHTML = cellBody(this.w, c);
    x.querySelector('.db-team em')!.textContent = c.note ?? '';
    // 球団が多くて画面に入りきらないときは、今の枠まで動かす
    if (!this.skipped) x.scrollIntoView({ block: 'nearest' });
  }
  /** 球団名の横の印だけを変える */
  note(teamId: number, text: string): void {
    const x = this.el.querySelector(`[data-db="${teamId}"] .db-team em`);
    if (x) x.textContent = text;
  }
  /** 待つ（とばすを押したら、すぐ進む） */
  async pause(ms: number): Promise<void> {
    if (this.skipped) return;
    await new Promise<void>((r) => { const t = setTimeout(done, quick ? ms * 0.35 : ms); function done() { clearTimeout(t); r(); } this.wake = done; });
    this.wake = null;
  }
  async finish(label: string): Promise<void> {
    const next = this.el.querySelector<HTMLButtonElement>('[data-next]')!;
    this.el.querySelectorAll<HTMLElement>('[data-skip], [data-quick]').forEach((x) => { x.style.display = 'none'; });
    next.textContent = label;
    next.style.display = '';
    await new Promise<void>((r) => next.addEventListener('click', () => r(), { once: true }));
    this.el.remove();
  }
}

/** 1位入札の発表（confirmed は、もう交渉権が決まった球団 → 選手） */
async function showBids(w: World, ev: Extract<DraftEvent, { kind: 'bids' }>, confirmed: Map<number, number>): Promise<void> {
  const count = new Map<number, number>();
  for (const b of ev.bids) count.set(b.playerId, (count.get(b.playerId) ?? 0) + 1);
  const bidding = new Set(ev.bids.map((b) => b.teamId));
  const first: BoardRound = { round: 1, ikusei: false };
  const order = boardTeams(w, w.draft!, first);
  const cells = new Map<number, BoardCell>(order.map((id) => [id, confirmed.has(id) ? { state: 'done', playerId: confirmed.get(id) } : bidding.has(id) ? { state: 'empty' } : { state: 'end', word: '見送り' }]));
  const st = new Stage(w);
  st.board(first, cells, confirmed.size ? '1位（再入札）' : '1位');
  await st.pause(500);
  // ボードの並びの順（2位の指名順）に発表する
  const shown = new Map<number, number[]>();
  for (const b of ev.bids.slice().sort((x, y) => order.indexOf(x.teamId) - order.indexOf(y.teamId))) {
    st.set(b.teamId, { state: 'now' });
    await st.pause(b.teamId === w.userTeamId ? 900 : 300);
    st.set(b.teamId, { state: 'done', playerId: b.playerId });
    // 競合の数は、発表が重なるたびに増やす（まだ発表していない球団の入札は、先に見せない）
    const same = [...(shown.get(b.playerId) ?? []), b.teamId];
    shown.set(b.playerId, same);
    if (same.length > 1) for (const id of same) st.note(id, `競合 ${same.length}球団`);
    await st.pause(350);
  }
  await st.finish([...count.values()].some((n) => n > 1) ? '抽選へ' : '次へ');
}

type PickEvent = Extract<DraftEvent, { kind: 'pick' }>;
/** 2位以降と育成：順番に、どの球団が誰を指名したかを見せる */
async function showPicks(w: World, evs: PickEvent[]): Promise<void> {
  const d = w.draft!;
  const same = (a: { round: number; ikusei: boolean }, b: { round: number; ikusei: boolean }) => a.round === b.round && a.ikusei === b.ikusei;
  const rounds = evs.filter((e, i) => i === 0 || !same(e, evs[i - 1]));
  const st = new Stage(w);
  // 残りをまとめて見せるときは、少し速くする
  const beat = evs.length > 30 ? 320 : 620;
  for (const [i, r] of rounds.entries()) {
    const list = evs.filter((e) => same(e, r));
    // とばしたら、最後の巡だけを出す
    if (st.skipped && i < rounds.length - 1) continue;
    const cells = resultCells(w, r);
    for (const e of list) cells.set(e.teamId, { state: 'empty' });
    st.board(r, cells);
    await st.pause(500);
    for (const e of list) {
      if (!st.skipped) st.set(e.teamId, { state: 'now' });
      await st.pause(beat);
      st.set(e.teamId, e.playerId == null ? { state: 'end' } : { state: 'done', playerId: e.playerId });
      await st.pause(e.playerId == null ? beat / 4 : e.teamId === w.userTeamId ? beat * 1.5 : beat / 2);
    }
    if (i < rounds.length - 1) await st.pause(1100);
  }
  const mine = (d.phase === 'regular' || d.phase === 'ikusei') && currentTeam(d) === w.userTeamId;
  const last = rounds.at(-1)!;
  if (mine && last.round === d.round && last.ikusei === (d.phase === 'ikusei')) st.set(w.userTeamId, { state: 'now', word: 'あなたの番です' });
  await st.finish(mine ? '自球団の指名へ' : '閉じる');
}

function envelopeHtml(w: World, idx: number, owner: number | undefined, opened: boolean, winning: boolean, clickable: boolean): string {
  const t = owner != null ? w.teams.find((x) => x.id === owner) : undefined;
  return `<div class="ds-env-wrap">
    <div class="ds-env ${opened ? 'ds-open' : ''} ${opened && winning ? 'ds-win' : ''} ${clickable ? 'ds-pick' : ''} ${owner === w.userTeamId ? 'ds-mine' : ''}" data-env="${idx}">
      <div class="ds-env-front">くじ</div>
      <div class="ds-env-back">${winning ? '交渉権<br>確定' : '✕'}</div>
    </div>
    <div class="ds-env-owner">${t ? teamChip(t) : '<span class="muted small">まだ</span>'}</div>
  </div>`;
}

/** くじの結果（封筒を開ける） */
async function showLottery(w: World, ev: Extract<DraftEvent, { kind: 'lottery' }>): Promise<void> {
  const el = overlay();
  const p = w.draft!.candidates.find((x) => x.id === ev.playerId) ?? w.players.find((x) => x.id === ev.playerId);
  const owners = (i: number) => Number(Object.entries(ev.choices).find(([, e]) => e === i)?.[0]);
  const n = ev.teams.length;
  const team = (id: number) => w.teams.find((t) => t.id === id);
  const render = (opened: boolean) => `<div class="ds-panel"><div class="ds-title">抽選：${esc(p ? fullName(p) : '?')}（${n}球団）</div>${p ? `<div class="ds-face">${faceOf(p, 96, opened ? team(ev.winnerId) : null)}</div>` : ''}
    <div class="ds-envs">${Array.from({ length: n }, (_, i) => envelopeHtml(w, i, owners(i), opened, i === ev.winning, false)).join('')}</div>
    <div class="ds-result">${opened ? (ev.user ? (ev.winnerId === w.userTeamId ? '<span class="win">交渉権を獲得しました！</span>' : '<span class="lose">残念…外れました</span>') : `${esc(w.teams.find((t) => t.id === ev.winnerId)!.name)}が交渉権を獲得`) : '開封します…'}</div>
    <div class="row" style="justify-content:flex-end;margin-top:8px"><button data-next ${opened ? '' : 'style="display:none"'}>次へ</button></div></div>`;
  el.innerHTML = render(false);
  await wait(ev.user ? 900 : 500);
  el.innerHTML = render(true);
  await new Promise<void>((r) => el.querySelector('[data-next]')!.addEventListener('click', () => r()));
  el.remove();
}

/** 自球団がくじを選ぶ */
function pickLottery(w: World, lot: DraftLottery, onPick: (i: number) => void): void {
  picking = true;
  const el = overlay();
  const p = w.draft!.candidates.find((x) => x.id === lot.playerId);
  // 前の版の途中のくじには、確率の差がない
  const odds = lot.winnerId != null ? lotteryOdds(lot.teams.length) : null;
  const owners = (i: number) => {
    const e = Object.entries(lot.choices).find(([, v]) => v === i);
    return e ? Number(e[0]) : undefined;
  };
  el.innerHTML = `<div class="ds-panel"><div class="ds-title">抽選：${esc(p ? fullName(p) : '?')}（${lot.teams.length}球団）</div>${p ? `<div class="ds-face">${faceOf(p, 96, null)}</div>` : ''}
    <p class="small">くじを1つ選んでください。当たりは1枚です。</p>
    <div class="ds-envs">${Array.from({ length: lot.teams.length }, (_, i) => envelopeHtml(w, i, owners(i), false, false, owners(i) == null)).join('')}</div>
    <p class="muted small">くじを選ぶ順${w.draft!.firstYear ? '' : `（下位の球団から。今年は${LEAGUE_NAMES[priorityLeague(w.draft!)]}が先）`}：${lot.teams.map((t, i) => { const name = `${esc(w.teams.find((x) => x.id === t)!.shortName)}${odds ? ` ${Math.round(odds[i] * 100)}%` : ''}`; return t === w.userTeamId ? `<b class="ds-me">${name}</b>` : name; }).join(' → ')}</p>
    ${odds ? '<p class="muted small">選ぶ順が早いほど、少し当たりやすくなっています（弱い球団の救済）。</p>' : ''}</div>`;
  el.querySelectorAll<HTMLElement>('.ds-pick').forEach((env) => env.addEventListener('click', async () => {
    // 続けて押しても、最初の1枚だけを受け付ける
    if (!picking || el.querySelector('.ds-chosen')) return;
    env.classList.add('ds-chosen');
    await wait(400);
    el.remove();
    picking = false;
    onPick(Number(env.dataset.env));
  }));
}

/**
 * たまった出来事を順に見せ、自球団のくじがあれば選ばせる。
 * drawLottery を呼んだら refresh で再び呼ばれ、結果の演出に進む
 */
export async function runDraftShow(w: World, events: DraftEvent[], lottery: DraftLottery | null | undefined, onPick: (i: number) => void, onDone: () => void): Promise<void> {
  if (showing || picking) return;
  showing = true;
  try {
    // これから見せる分を除いた、もう決まっている1位
    const coming = new Set(events.flatMap((e) => (e.kind === 'bids' ? e.bids.map((b) => b.playerId) : e.kind === 'lottery' ? [e.playerId] : [])));
    const confirmed = new Map(w.draft!.picks.filter((x) => x.round === 1 && !x.ikusei && !coming.has(x.playerId)).map((x) => [x.teamId, x.playerId]));
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.kind === 'bids') {
        await showBids(w, ev, confirmed);
        for (const b of ev.bids) if (ev.bids.filter((x) => x.playerId === b.playerId).length === 1) confirmed.set(b.teamId, b.playerId);
      } else if (ev.kind === 'lottery') {
        await showLottery(w, ev);
        confirmed.set(ev.winnerId, ev.playerId);
      } else {
        let n = i;
        while (n < events.length && events[n].kind === 'pick') n++;
        await showPicks(w, events.slice(i, n) as PickEvent[]);
        i = n - 1;
      }
    }
  } finally {
    showing = false;
  }
  if (lottery) pickLottery(w, lottery, onPick);
  else if (events.length) onDone();
}
