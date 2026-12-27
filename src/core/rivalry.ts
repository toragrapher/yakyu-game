// 因縁の対戦：優勝争い・逆転・FAの移籍・ポストシーズンから、特別な相手が生まれる（全球団同じ計算）
import { RIVAL_EFFECT, RIVAL_HEAT as H, RIVAL_KEEP, RIVAL_LEVELS, RIVAL_NAMES } from '../config/festival';
import { fullName } from './labels';
import { divisionTables, hasDivisions } from './season/divisions';
import { standingsTable } from './season/standings';
import type { Rival, World } from './season/types';
import type { GameResult } from './sim/types';
import type { Player } from './types';

const keyOf = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
const short = (w: World, id: number) => w.teams.find((t) => t.id === id)?.shortName ?? '';
export const rivalOf = (w: World, a: number, b: number): Rival | undefined => w.rivals?.[keyOf(a, b)];
/** 因縁の段階（0＝なし、1＝因縁、2＝宿敵） */
export const rivalLevel = (w: World, a: number, b: number): 0 | 1 | 2 => { const h = rivalOf(w, a, b)?.heat ?? 0; return h >= RIVAL_LEVELS[1] ? 2 : h >= RIVAL_LEVELS[0] ? 1 : 0; };

/** 因縁を強める。自球団の相手が段階を上がったら知らせる */
export function addHeat(w: World, a: number, b: number, heat: number, text: string, date: string): void {
  const before = rivalLevel(w, a, b);
  const r = ((w.rivals ??= {})[keyOf(a, b)] ??= { heat: 0, causes: [] });
  r.heat = Math.min(100, r.heat + heat);
  r.causes = [{ date, text }, ...r.causes].slice(0, 4);
  const now = rivalLevel(w, a, b);
  if (now > before && (a === w.userTeamId || b === w.userTeamId)) {
    const other = a === w.userTeamId ? b : a;
    w.season.news.unshift({ date, text: `【因縁】${w.teams.find((t) => t.id === other)!.name}との試合が「${RIVAL_NAMES[now]}」になりました（${text}）` });
  }
}

/** 1試合の後：大逆転とサヨナラ */
export function rivalGame(w: World, r: GameResult, date: string): void {
  if (r.tie) return;
  const win = r.score[1] > r.score[0] ? 1 : 0;
  const sum = (s: 0 | 1, inn: number) => r.line[s].slice(0, inn).reduce<number>((a, x) => a + (x ?? 0), 0);
  const [wId, lId] = win ? [r.homeId, r.awayId] : [r.awayId, r.homeId];
  const behind = sum((1 - win) as 0 | 1, 6) - sum(win, 6);
  const innings = r.line[0].length;
  if (behind >= H.comebackRuns) addHeat(w, wId, lId, H.comeback, `${short(w, wId)}が${behind}点差をひっくり返した`, date);
  // ホームが最後の回の裏に勝ち越した
  else if (win === 1 && innings >= 9 && r.line[1].length === innings && r.line[1][innings - 1] != null && sum(1, innings - 1) <= sum(0, innings)) addHeat(w, wId, lId, H.walkoff, `${short(w, wId)}がサヨナラ勝ち`, date);
}

/** 月が替わったとき：優勝争い */
export function rivalMonth(w: World, date: string): void {
  if (Number(date.slice(5, 7)) < H.raceFrom) return;
  // 地区制の年は、地区ごとの首位争い
  const races = ([0, 1] as const).flatMap((lg) => (hasDivisions(w) ? divisionTables(w, 'first', lg).map((d) => d.rows) : [standingsTable(w, 'first', lg)]));
  for (const [a, b] of races) {
    if (a && b && b.gb <= H.raceGap) addHeat(w, a.teamId, b.teamId, H.race, `${short(w, a.teamId)}と${short(w, b.teamId)}が首位を争った`, date);
  }
}
/** 人気選手がFAで移ったとき（人気は、移る前の値） */
export function rivalFa(w: World, p: Player, from: number, to: number, fame: number, date: string): void {
  if (from !== to && fame >= H.faFame) addHeat(w, from, to, H.fa, `${fullName(p)}が${short(w, from)}から${short(w, to)}へFAで移った`, date);
}
export function rivalSeries(w: World, a: number, b: number, winner: number, final: boolean, name: string, date: string): void {
  addHeat(w, a, b, final ? H.championship : H.postseason, `${name}で${short(w, winner)}が勝った`, date);
}
/** 開幕のとき：前の年までの因縁は薄れる。同じ都道府県の球団は、毎年少し強まる */
export function openRivals(w: World): void {
  for (const r of Object.values(w.rivals ?? {})) r.heat = Math.round(r.heat * RIVAL_KEEP);
  if (w.rivals) w.rivals = Object.fromEntries(Object.entries(w.rivals).filter(([, r]) => r.heat >= 3));
  const date = w.season.schedule.days[0].date;
  for (let i = 0; i < w.teams.length; i++) for (let j = i + 1; j < w.teams.length; j++) if (w.teams[i].homePref === w.teams[j].homePref) addHeat(w, w.teams[i].id, w.teams[j].id, H.neighbor, `同じ${w.teams[i].homePref}の球団`, date);
}

export const rivalCrowd = (w: World, a: number, b: number) => RIVAL_EFFECT.crowd[rivalLevel(w, a, b)];
export const rivalVisitors = (w: World, a: number, b: number) => RIVAL_EFFECT.visitors[rivalLevel(w, a, b)];
export const rivalFans = (w: World, a: number, b: number) => RIVAL_EFFECT.fans[rivalLevel(w, a, b)];
/** 自球団の相手を、因縁の強い順に */
export const myRivals = (w: World): { id: number; r: Rival }[] => w.teams.filter((t) => t.id !== w.userTeamId).flatMap((t) => { const r = rivalOf(w, w.userTeamId, t.id); return r && r.heat >= 15 ? [{ id: t.id, r }] : []; }).sort((a, b) => b.r.heat - a.r.heat);
