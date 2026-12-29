// 指名ボード：球団ごとの枠に、指名した選手の名前・経歴・ポジションが入る（テレビ中継の一覧のような見た目）
import { sequence } from '../core/draft';
import { fullName } from '../core/labels';
import type { DraftState, World } from '../core/season/types';
import type { Player } from '../core/types';
import { esc } from './common';
import { logoSvg } from './logo';

export type CellState = 'empty' | 'now' | 'done' | 'end';
export interface BoardCell { state: CellState; playerId?: number | null; /** 競合した球団の数など */ note?: string; /** 空の枠に出す言葉 */ word?: string; }
export interface BoardRound { round: number; ikusei: boolean; }

const CAREER = { highSchool: '高校生', college: '大学生', industrial: '社会人' } as const;
const POS: Record<'P' | 'C' | 'OF' | 'IF', [string, string]> = { P: ['投手', 'db-p'], C: ['捕手', 'db-c'], IF: ['内野手', 'db-if'], OF: ['外野手', 'db-of'] };
const posOf = (p: Player) => POS[p.mainPos === 'P' || p.mainPos === 'C' || p.mainPos === 'OF' ? p.mainPos : 'IF'];

export const draftPlayer = (w: World, id: number): Player | undefined => w.draft?.candidates.find((p) => p.id === id) ?? w.players.find((p) => p.id === id);
export const roundName = (r: BoardRound) => `${r.ikusei ? '育成' : ''}${r.round}位`;

/** 枠の中身（演出の途中で、ここだけを入れ替える） */
export function cellBody(w: World, c: BoardCell): string {
  const p = c.playerId != null ? draftPlayer(w, c.playerId) : undefined;
  if (!p) return `<div class="db-wait">${c.word ?? (c.state === 'end' ? '選択終了' : c.state === 'now' ? '選択中…' : '')}</div>`;
  const [label, cls] = posOf(p);
  return `<div class="db-name">${esc(fullName(p))}</div><div class="db-sub"><span>${esc(p.birthPref)} ${CAREER[p.career]}</span><b class="${cls}">${label}</b></div>`;
}

/** 枠の並び：その巡で指名する順（左上から右へ）。同時に入札する1位は、2位の指名順 */
export function boardTeams(w: World, d: DraftState, r: BoardRound): number[] {
  if (!d.order.length) return w.teams.map((t) => t.id);
  return !r.ikusei && r.round === 1 ? d.order : sequence({ phase: r.ikusei ? 'ikusei' : 'regular', round: r.round, order: d.order });
}

/** その巡の指名の順番（1位は同時に入札するので、なし） */
export function turnOf(w: World, d: DraftState, r: BoardRound): Map<number, number> {
  if (!r.ikusei && r.round === 1) return new Map();
  return new Map(boardTeams(w, d, r).map((id, i) => [id, i + 1]));
}

export function boardHtml(w: World, r: BoardRound, cells: Map<number, BoardCell>, title = roundName(r)): string {
  const d = w.draft!;
  const ids = boardTeams(w, d, r);
  const turn = turnOf(w, d, r);
  return `<div class="db" data-cols="${ids.length > 16 ? 3 : 2}"><div class="db-title"><span>${d.year}</span> ドラフト会議 <b>${title}</b></div>
    <div class="db-grid">${ids.map((id) => {
      const t = w.teams.find((x) => x.id === id)!;
      const c = cells.get(id) ?? { state: 'empty' as const };
      return `<div class="db-cell db-${c.state} ${id === w.userTeamId ? 'db-mine' : ''}" data-db="${id}"><div class="db-team">${logoSvg(t.logo, 20)}<b>${esc(ids.length > 16 ? t.shortName : t.name)}</b><em>${c.note ?? ''}</em>${turn.has(id) ? `<i>${turn.get(id)}</i>` : ''}</div><div class="db-body">${cellBody(w, c)}</div></div>`;
    }).join('')}</div></div>`;
}

/** 今までの結果から、その巡の枠を作る（画面に置いておくボード用） */
export function resultCells(w: World, r: BoardRound): Map<number, BoardCell> {
  const d = w.draft!;
  const over = (r.ikusei ? 'ikusei' : 'regular') !== d.phase;
  return new Map(boardTeams(w, d, r).map((id): [number, BoardCell] => {
    const x = d.picks.find((k) => k.teamId === id && k.ikusei === r.ikusei && k.round === r.round);
    if (x) return [id, { state: 'done', playerId: x.playerId, ...(x.refused ? { note: '入団拒否' } : {}) }];
    if (!r.ikusei && r.round === 1) return [id, d.round1Pending.includes(id) && d.phase === 'round1' ? { state: 'empty' } : { state: 'end', word: '見送り' }];
    return [id, over || d.passed.includes(id) ? { state: 'end' } : { state: 'empty' }];
  }));
}

/** 指名のあった巡の一覧（今の巡も含む） */
export function boardRounds(d: DraftState): BoardRound[] {
  const max = (ik: boolean) => Math.max(0, ...d.picks.filter((x) => x.ikusei === ik).map((x) => x.round), (ik ? 'ikusei' : 'regular') === d.phase ? d.round : 0);
  return [...Array.from({ length: Math.max(1, max(false)) }, (_, i) => ({ round: i + 1, ikusei: false })), ...Array.from({ length: max(true) }, (_, i) => ({ round: i + 1, ikusei: true }))];
}
