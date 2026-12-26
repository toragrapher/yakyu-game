// FA・自由契約・助っ人の回答の発表（ドラフトのくじと同じ見せ方で、1人ずつ）
import { dateLabel } from '../core/season/dates';
import type { MarketEvent, World } from '../core/season/types';
import { esc, posShort, teamChip } from './common';
import { faceOf } from './face';
import { marksHtml, resultOf } from './talkResult';
import { termsText } from './terms';

const TITLE = { fa: 'FA交渉', free: '自由契約交渉', foreign: '助っ人の交渉' } as const;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** まだ発表していない結果を取り出す */
export function takeMarketEvents(w: World): MarketEvent[] {
  const box = w.offseason ?? w.season;
  const e = [...(w.offseason ? w.season.events ?? [] : []), ...(box.events ?? [])];
  if (w.offseason) w.offseason.events = [];
  delete w.season.events;
  return e;
}

/** 1人分の発表：顔 → 条件を出した球団 → 決まった球団。「とばす」を押したら true */
async function showOne(w: World, e: MarketEvent, rest: number): Promise<boolean> {
  const p = w.players.find((x) => x.id === e.playerId) ?? w.foreign?.candidates.find((x) => x.id === e.playerId);
  const team = (id: number | null) => w.teams.find((t) => t.id === id);
  const el = document.createElement('div');
  el.className = 'ds-overlay';
  const mineWon = e.to === w.userTeamId;
  const rivals = e.bidders.length > 1;
  const st = e.status ? resultOf(w, { status: e.status, tries: e.tries ?? 1, to: e.to }) : null;
  const result = st ? `<span class="tk-big ${st.cls}">${esc(st.big)}</span>` : mineWon ? '<span class="win">入団が決まりました！</span>' : e.to != null ? `<span class="${e.mine ? 'lose' : ''}">${esc(team(e.to)!.name)}に決まりました</span>` : '<span class="lose">まとまりませんでした</span>';
  const html = (step: number) => `<div class="ds-panel" role="dialog" aria-label="${TITLE[e.kind]}の発表"><div class="ds-title">${TITLE[e.kind]}の回答<span class="muted small">　${dateLabel(e.date)}</span></div>
    ${p ? `<div class="ds-face">${faceOf(p, 96, step >= 2 && e.to != null ? team(e.to) : null).replace(/ data-player="\d+"/, '')}</div>` : ''}
    <div class="mk-name">${esc(e.name)}${p ? `<span class="muted small">　${posShort(p)}・${p.age}歳</span>` : ''}</div>
    <div class="mk-bids">${step >= 1 ? `<span class="small">条件を出した球団</span>${e.bidders.map((id) => teamChip(team(id))).join('')}${rivals ? '<span class="ds-conflict">競合！</span>' : ''}` : ''}</div>
    <div class="ds-result">${step >= 2 ? result : ''}</div>${step >= 2 && e.message && !mineWon ? `<p class="small" style="text-align:center">${esc(e.message)}</p>` : ''}
    ${step >= 2 && e.terms ? `<div class="tk-terms small"><div class="muted">出した条件</div><div>${termsText(e.terms)}</div>${e.marks?.length ? `<div class="muted" style="margin-top:4px">相手の反応</div>${marksHtml(e.marks)}` : ''}${mineWon && !w.offseason ? '<div style="margin-top:6px">まず二軍に入ります。「ロッカー」で一軍に上げられます。</div>' : ''}</div>` : ''}
    <div class="row" style="justify-content:space-between;margin-top:8px">${rest ? `<button class="sub" data-skip>とばす（残り${rest}件）</button>` : '<span></span>'}<button data-next ${step >= 2 ? '' : 'style="visibility:hidden"'}>${rest ? '次へ' : '閉じる'}</button></div></div>`;
  document.body.append(el);
  let skip = false;
  let next: () => void = () => {};
  const pressed = new Promise<void>((r) => { next = r; });
  el.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    if (t.closest('[data-skip]')) { skip = true; next(); } else if (t.closest('[data-next]')) next();
  });
  for (const [step, ms] of [[0, 500], [1, rivals ? 1000 : 600]] as const) {
    el.innerHTML = html(step);
    await Promise.race([wait(ms), pressed]);
  }
  if (!skip) {
    el.innerHTML = html(2);
    await pressed;
  }
  el.remove();
  return skip;
}

/** 自球団に関係のある結果を1人ずつ、そのほかは最後に一覧で発表する */
export async function runMarketShow(w: World, events: MarketEvent[]): Promise<void> {
  const mine = events.filter((e) => e.mine);
  const others = events.filter((e) => !e.mine);
  for (let i = 0; i < mine.length; i++) if (await showOne(w, mine[i], mine.length - 1 - i)) break;
  if (!others.length) return;
  const el = document.createElement('div');
  el.className = 'ds-overlay';
  const chip = (id: number | null) => teamChip(w.teams.find((t) => t.id === id));
  el.innerHTML = `<div class="ds-panel" role="dialog" aria-label="ほかの選手の行き先"><div class="ds-title">ほかの選手の行き先（${others.length}人）</div>
    <div class="ds-list">${others.map((e) => `<div class="ds-bid" style="animation:none">${e.to == null ? '<span class="muted small">未定</span>' : chip(e.to)}<span class="ds-flip"><b>${esc(e.name)}</b> <span class="muted small">${e.kind === 'fa' ? 'FA' : '自由契約'}${e.message === '残留しました' ? '・残留' : e.bidders.length > 1 ? `・${e.bidders.length}球団が競合` : ''}</span></span></div>`).join('')}</div>
    <div class="row" style="justify-content:flex-end;margin-top:8px"><button data-next>閉じる</button></div></div>`;
  document.body.append(el);
  await new Promise<void>((r) => el.querySelector('[data-next]')!.addEventListener('click', () => r()));
  el.remove();
}
