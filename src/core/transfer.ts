// 選手の移籍（トレード・FA・現役ドラフト）：所属の変更、年俸を払い始める月の記録、一軍の穴埋め
import { FOREIGN_FIRST_TEAM_LIMIT, ROSTER_LIMIT } from '../config/league';
import { TRANSFER_ATTACHMENT } from '../config/trade';
import { FAME } from '../config/revenue';
import { refreshFame } from './fame';
import { rivalFa } from './rivalry';
import { noteTransfer } from './awakening';
import { noteMove } from './career';
import { registerJoin } from './finance';
import { ensureNumbers } from './numbers';
import { promised } from './deal';
import { overall } from './ratings';
import { foreignOnFirst, rosterValue } from './season/roster';
import type { World } from './season/types';
import type { Player } from './types';

export const rosterOf = (w: World, teamId: number) => w.players.filter((p) => p.teamId === teamId && !p.retired && p.contract === 'roster');

const groupOf = (p: Player) => (p.mainPos === 'P' ? (p.role === 'SP' ? 'SP' : 'RP') : p.mainPos === 'C' ? 'C' : 'F');

/** 一軍を外れる選手の代わりに、二軍から上げる選手（いなければ undefined） */
export function pickReplacement(w: World, teamId: number, down: Player, date: string): Player | undefined {
  const ids = w.season.firstTeam[teamId] ?? [];
  const free = rosterOf(w, teamId).filter((p) => p !== down && !ids.includes(p.id) && !p.injury && (p.mainPos === 'P') === (down.mainPos === 'P')
    && (!p.foreign || down.foreign || foreignOnFirst(w, teamId) < FOREIGN_FIRST_TEAM_LIMIT));
  // 野手は、同じ守備位置の選手をいちばん優先する
  const samePos = down.mainPos === 'P' ? [] : free.filter((p) => p.mainPos === down.mainPos);
  const same = samePos.length ? samePos : free.filter((p) => groupOf(p) === groupOf(down));
  // 捕手の代わりは捕手だけ。ほかは同じ役割を優先し、いなければ近い役割から選ぶ
  const cands = same.length ? same : down.mainPos === 'C' ? [] : free;
  // 二軍に落としてから日の浅い選手は、ほかにいないときだけ上げる
  const ready = cands.filter((p) => !(w.season.recallAfter[p.id] && date < w.season.recallAfter[p.id]));
  return (ready.length ? ready : cands).sort((a, b) => Number(promised(b)) - Number(promised(a)) || rosterValue(w, b) - rosterValue(w, a))[0];
}

/** 選手を移籍させる（複数をまとめて。シーズン中は一軍の穴も埋める） */
export function transferPlayers(w: World, moves: { player: Player; to: number }[], date: string, how = 'トレード'): void {
  const left: { player: Player; from: number }[] = [];
  for (const { player: p, to } of moves) {
    const from = p.teamId;
    if (how === 'FA' && from != null) rivalFa(w, p, from, to, p.fame ?? 0, date);
    if (from != null && w.season.firstTeam[from]?.includes(p.id)) left.push({ player: p, from });
    noteTransfer(p, date, p.level === 'farm');
    p.teamId = to;
    p.level = 'farm';
    p.attachment = TRANSFER_ATTACHMENT;
    if (p.fame != null) p.fame = Math.round(p.fame * FAME.transfer);
    delete w.season.recallAfter[p.id];
    delete p.retiring;
    noteMove(w, p, to, how);
    if (!w.offseason || w.offseason.firstYear) registerJoin(w, p.id, to);
  }
  ensureNumbers(w);
  refreshFame(w);
  for (const { player, from } of left) {
    const ids = w.season.firstTeam[from];
    const up = pickReplacement(w, from, player, date);
    ids.splice(ids.indexOf(player.id), 1, ...(up ? [up.id] : []));
    if (up) up.level = 'first';
  }
}

/** AI球団の支配下が上限を超えていたら、総合の低い順に外す（一軍と捕手、keep の選手は残す） */
export function aiTrimRoster(w: World, teamId: number, keep: Player[] = []): void {
  // 戦力の整理の前は、70人を超えていてもよい
  if (w.offseason && ['contracts', 'fa', 'active'].includes(w.offseason.phase)) return;
  const over = rosterOf(w, teamId).length - ROSTER_LIMIT;
  if (over <= 0) return;
  const out = rosterOf(w, teamId).filter((p) => p.level !== 'first' && p.mainPos !== 'C' && !p.foreign && !p.deal && !keep.includes(p)).sort((a, b) => overall(a) - overall(b)).slice(0, over);
  for (const p of out) {
    p.teamId = null;
    p.retired = true;
  }
}
