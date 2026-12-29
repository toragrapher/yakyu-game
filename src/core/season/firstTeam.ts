// 一軍メンバーの選び方と、投手の登板間隔（AIと検証ツール用）
import { FIRST_TEAM_MIN, FIRST_TEAM_PITCHERS, FIRST_TEAM_SIZE, FOREIGN_FIRST_TEAM_LIMIT, ROTATION_SIZE } from '../../config/league';
import { PRIORITY_KEEP } from '../../config/priority';
import { promised } from '../deal';
import { batterOverall, pitcherOverall } from '../ratings';
import { roleDrop } from '../sim/lineup';
import type { FieldPos, Player } from '../types';

export interface FirstTeam {
  rotation: Player[];
  relievers: Player[];
  fielders: Player[];
}

/** 支配下選手から一軍を選ぶ（投手13人：先発6＋中継ぎ7、野手16人：守備位置ごとの最低人数を守る） */
export function selectFirstTeam(players: Player[], prefer?: readonly number[]): FirstTeam {
  /** 一軍確約のある選手は、必ず選ばれるように先に並べる。優先して使う選手は、選ばれやすくする */
  const first = (p: Player) => (promised(p) ? 1000 : prefer?.includes(p.id) ? PRIORITY_KEEP : 0);
  const pOv = (p: Player) => (p.pitch ? pitcherOverall(p.pitch, p.role ?? 'RP') : 0) + first(p);
  const fOv = (p: Player) => batterOverall(p.bat, p.mainPos as FieldPos) + first(p);
  const all = players.filter((p) => p.contract === 'roster' && !p.retired);
  // 故障中の選手は後回し（元気な選手だけで一軍が組めないときは入れる）
  const fit = all.filter((p) => !p.injury);
  const ok = fit.length >= FIRST_TEAM_SIZE && fit.filter((p) => p.mainPos === 'P').length >= FIRST_TEAM_PITCHERS && fit.filter((p) => p.mainPos === 'C').length >= 2;
  // 助っ人外国人は、総合の高い順に決まった人数まで
  const value = (p: Player) => (p.pitch ? pOv(p) : fOv(p));
  const over = new Set((ok ? fit : all).filter((p) => p.foreign).sort((a, b) => value(b) - value(a)).slice(FOREIGN_FIRST_TEAM_LIMIT));
  const roster = (ok ? fit : all).filter((p) => !over.has(p));
  const pitchers = roster.filter((p) => p.mainPos === 'P');
  const sps = pitchers.filter((p) => p.role === 'SP').sort((a, b) => pOv(b) - pOv(a));
  const rotation = sps.slice(0, ROTATION_SIZE);
  // 中継ぎは、向き不向きも見て選ぶ（余った先発は、中継ぎに向くときだけ上に来る）
  const penValue = (p: Player) => first(p) + pitcherOverall(p.pitch!, 'RP') - roleDrop(p, 'RP');
  const rest = pitchers.filter((p) => !rotation.includes(p)).sort((a, b) => penValue(b) - penValue(a));
  const relievers = rest.slice(0, FIRST_TEAM_PITCHERS - rotation.length);

  const fieldersAll = roster.filter((p) => p.mainPos !== 'P').sort((a, b) => fOv(b) - fOv(a));
  // まず守備位置ごとに必要な人数を入れ、残りを総合の高い順に埋める
  const fielders: Player[] = [];
  for (const [pos, n] of Object.entries(FIRST_TEAM_MIN)) fielders.push(...fieldersAll.filter((p) => p.mainPos === pos).slice(0, n));
  for (const p of fieldersAll) {
    if (fielders.length >= FIRST_TEAM_SIZE - FIRST_TEAM_PITCHERS) break;
    if (!fielders.includes(p)) fielders.push(p);
  }
  return { rotation, relievers, fielders };
}

/** 中継ぎが今日投げられるか（直近の登板記録から判断） */
export function relieverAvailable(recent: number[]): boolean {
  // recent[0]＝前日の球数、recent[1]＝2日前の球数（登板なしは0）
  const [d1 = 0, d2 = 0] = recent;
  if (d1 >= 30) return false; // 前日に30球以上
  if (d1 > 0 && d2 > 0) return false; // 2連投の翌日は休み
  return true;
}
