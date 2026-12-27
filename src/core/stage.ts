// ポストシーズンの経験：出場した選手の愛着が上がり、年度末の伸びと覚醒のしやすさが増える（全球団同じ）
import { STAGE_ATTACHMENT, STAGE_CHAMPION, STAGE_GROWTH, STAGE_KEEP, STAGE_MAX, STAGE_OMEN, STAGE_POINTS } from '../config/stage';
import type { World } from './season/types';
import type { GameResult } from './sim/types';
import type { Player } from './types';

const love = (p: Player, d: number) => { p.attachment = Math.min(100, p.attachment + d); };

function gain(p: Player, year: number, pt: number): void {
  const s = p.stage?.y === year ? p.stage : (p.stage = { exp: p.stage?.exp ?? 0, y: year, g: 0, pt: 0, love: 0 });
  s.exp = Math.min(STAGE_MAX, s.exp + pt);
  s.pt += pt;
}

/** ポストシーズンの1試合が終わったとき */
export function noteStageGame(w: World, r: GameResult, players: Map<number, Player>): void {
  const got = new Map<number, number>();
  for (const s of [0, 1] as const) {
    for (const pl of r.pitching[s]) got.set(pl.playerId, pl.starter ? STAGE_POINTS.starter : STAGE_POINTS.reliever);
    for (const b of r.batting[s]) if (!got.has(b.playerId)) got.set(b.playerId, b.pa >= 2 ? STAGE_POINTS.fielder : STAGE_POINTS.bench);
  }
  for (const [id, pt] of got) {
    const p = players.get(id);
    if (!p) continue;
    gain(p, w.season.year, pt);
    p.stage!.g++;
    const d = Math.min(STAGE_ATTACHMENT.perGame, STAGE_ATTACHMENT.max - p.stage!.love);
    p.stage!.love += d;
    love(p, d);
  }
}

/** その年のポストシーズンに出た選手（出場の多い順） */
export const stagePlayers = (w: World, teamId: number): Player[] =>
  w.players.filter((p) => p.teamId === teamId && !p.retired && p.stage?.y === w.season.year && p.stage.g > 0).sort((a, b) => b.stage!.pt - a.stage!.pt);

/** 日本一が決まったとき */
export function noteStageChampion(w: World, teamId: number, date: string): void {
  for (const p of stagePlayers(w, teamId)) {
    gain(p, w.season.year, STAGE_CHAMPION);
    p.stage!.love += STAGE_ATTACHMENT.champion;
    love(p, STAGE_ATTACHMENT.champion);
  }
  const n = stagePlayers(w, w.userTeamId).length;
  if (n) w.season.news.unshift({ date, text: `【経験】ポストシーズンに出た${n}人が、大舞台の経験を積みました。愛着も上がっています` });
}

/** 年度末の伸びの倍率（その年の経験） */
export const stageGrowth = (w: World, p: Player): number => (p.stage?.y === w.season.year ? 1 + STAGE_GROWTH.max * Math.min(1, p.stage.pt / STAGE_GROWTH.full) : 1);
/** 覚醒の前ぶれの出やすさの倍率（たまっている経験） */
export const stageOmen = (p: Player): number => 1 + (STAGE_OMEN * (p.stage?.exp ?? 0)) / STAGE_MAX;
/** 年度を締めるとき：経験は少しずつ薄れる */
export function fadeStage(p: Player, year: number): void {
  if (!p.stage) return;
  p.stage.exp = Math.round(p.stage.exp * STAGE_KEEP);
  // 今年出た選手は、オフの間も一覧に出すので残す
  if (p.stage.exp < 3 && p.stage.y < year) delete p.stage;
}
/** 画面に出す、たまっている経験の段階 */
export const stageWord = (p: Player): string => { const e = p.stage?.exp ?? 0; return e >= 60 ? '豊富' : e >= 25 ? 'あり' : e > 0 ? '少し' : ''; };
