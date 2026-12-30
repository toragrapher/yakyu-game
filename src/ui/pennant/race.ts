// 順位表に足す、残り試合とマジックの見せ方（「成績」とメインの順位表で同じものを使う）
import { raceInfo } from '../../core/season/magic';
import { standingsTable, type StandingRow } from '../../core/season/standings';
import type { LevelKey, World } from '../../core/season/types';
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

/**
 * title は、1位が決まったときの言い方（優勝・地区優勝）。
 * マジックは、地区制の年も、リーグ内の全球団の自力優勝が消えたときだけ出す（リーグ1位までの数）
 */
export function raceView(w: World, rows: StandingRow[], title: string, level: LevelKey = 'first'): RaceView {
  const info = raceInfo(w, rows);
  const league = standingsTable(w, level, w.teams.find((t) => t.id === rows[0]?.teamId)?.league ?? 0);
  const split = rows.length < league.length;
  const all = split ? raceInfo(w, league) : info;
  const won = (id: number) => info.get(id)!.magic === 0;
  const magic = (id: number) => all.get(id)!.magic;
  const name = (id: number) => esc(w.teams.find((t) => t.id === id)!.name);
  const champion = rows.find((r) => won(r.teamId))?.teamId;
  const lit = rows.find((r) => magic(r.teamId))?.teamId;
  const lines = [
    ...(champion != null ? [`<b>${name(champion)}</b>の<b>${title}</b>が決まりました`] : []),
    ...(lit != null ? [`<b>マジック${magic(lit)}</b>：${name(lit)}は、あと${magic(lit)}勝で${split ? 'リーグ1位' : title}`] : []),
  ];
  return {
    left: (id) => info.get(id)!.left,
    gap: (r, i) => {
      if (won(r.teamId)) return '<span class="magic done">優勝</span>';
      const m = magic(r.teamId);
      return m ? `<span class="magic">M${m}</span>` : i === 0 ? '-' : r.gb.toFixed(1);
    },
    won,
    note: lines.length ? `<p class="magic-note small">${lines.join('<br>')}</p>` : '',
  };
}
