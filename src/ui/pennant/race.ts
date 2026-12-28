// 順位表に足す、残り試合とマジックの見せ方（「成績」とメインの順位表で同じものを使う）
import { raceInfo, type RaceInfo } from '../../core/season/magic';
import type { StandingRow } from '../../core/season/standings';
import type { World } from '../../core/season/types';
import { esc } from '../common';

export interface RaceView {
  /** 残り試合数 */
  left: (teamId: number) => number;
  /** 「差」の欄の中身（マジックが出ている球団は、差の代わりにマジック） */
  gap: (r: StandingRow, i: number) => string;
  /** 優勝が決まった球団か */
  won: (teamId: number) => boolean;
  /** 表の下の説明（マジックが出ていなければ空） */
  note: string;
}

/** title は、1位が決まったときの言い方（優勝・地区優勝） */
export function raceView(w: World, rows: StandingRow[], title: string): RaceView {
  const info = raceInfo(w, rows);
  const at = (id: number): RaceInfo => info.get(id)!;
  const lit = rows.find((r) => at(r.teamId).magic !== null);
  const m = lit ? at(lit.teamId).magic! : 0;
  const name = lit ? esc(w.teams.find((t) => t.id === lit.teamId)!.name) : '';
  return {
    left: (id) => at(id).left,
    gap: (r, i) => {
      const x = at(r.teamId).magic;
      if (x === 0) return '<span class="magic done">優勝</span>';
      if (x !== null) return `<span class="magic">M${x}</span>`;
      return i === 0 ? '-' : r.gb.toFixed(1);
    },
    won: (id) => at(id).magic === 0,
    note: !lit ? '' : `<p class="magic-note small">${m === 0 ? `<b>${name}</b>の<b>${title}</b>が決まりました` : `<b>マジック${m}</b>：${name}は、あと${m}勝で${title}。追う球団が負けても減ります`}</p>`,
  };
}
