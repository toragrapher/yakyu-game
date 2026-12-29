// 試合速報の文章：試合の記録（PlayEvent）を、読める文にする。
// 打球の方向や言い回しは演出で、試合の計算には使わない
import type { PlayEvent } from './types';

const pick = <T>(list: readonly T[], seed: number): T => list[Math.abs(Math.imul(seed + 7, 2654435761) >> 8) % list.length];

/** 打球の飛び方（転がる・ライナー・フライ） */
export type BallPath = 'ground' | 'line' | 'fly';
/** 言い回しと、その打球が飛んだ所（グラウンドの図の座標。src/ui/field.ts の 360×262 の図に合わせる） */
type Phrase = readonly [text: string, x: number, y: number, path: BallPath];
const HITS: Record<'S' | 'D' | 'T' | 'HR' | 'GO' | 'FO' | 'SF' | 'E' | 'GDP', readonly Phrase[]> = {
  S: [['レフト前ヒット', 92, 116, 'line'], ['センター前ヒット', 180, 104, 'line'], ['ライト前ヒット', 268, 116, 'line'], ['三遊間を破るヒット', 104, 134, 'ground'], ['一・二塁間を破るヒット', 256, 134, 'ground'], ['内野安打', 136, 172, 'ground']],
  D: [['左中間を破る二塁打', 112, 68, 'line'], ['右中間を破る二塁打', 248, 68, 'line'], ['レフト線への二塁打', 46, 118, 'line'], ['ライト線への二塁打', 314, 118, 'line'], ['フェンス直撃の二塁打', 176, 46, 'fly']],
  T: [['右中間を深く破る三塁打', 258, 62, 'line'], ['ライト線を抜ける三塁打', 322, 114, 'line'], ['左中間を深く破る三塁打', 102, 62, 'line']],
  HR: [['レフトスタンドへ', 64, 58, 'fly'], ['センターバックスクリーンへ', 180, 22, 'fly'], ['ライトスタンドへ', 296, 58, 'fly'], ['左中間スタンドへ', 116, 32, 'fly'], ['右中間スタンドへ', 244, 32, 'fly']],
  GO: [['ショートゴロ', 142, 160, 'ground'], ['セカンドゴロ', 218, 160, 'ground'], ['サードゴロ', 114, 178, 'ground'], ['ファーストゴロ', 246, 178, 'ground'], ['ピッチャーゴロ', 180, 196, 'ground']],
  FO: [['センターフライ', 180, 84, 'fly'], ['レフトフライ', 92, 104, 'fly'], ['ライトフライ', 268, 104, 'fly'], ['ショートフライ', 142, 146, 'fly'], ['セカンドフライ', 218, 146, 'fly'], ['ファウルフライ', 82, 206, 'fly']],
  SF: [['センターへの犠牲フライ', 180, 72, 'fly'], ['レフトへの犠牲フライ', 84, 96, 'fly'], ['ライトへの犠牲フライ', 276, 96, 'fly']],
  E: [['ショートのエラーで出塁', 142, 160, 'ground'], ['サードのエラーで出塁', 114, 178, 'ground'], ['セカンドのエラーで出塁', 218, 160, 'ground'], ['ファーストのエラーで出塁', 246, 178, 'ground']],
  GDP: [['ショートゴロ、併殺打', 142, 160, 'ground'], ['セカンドゴロ、併殺打', 218, 160, 'ground'], ['サードゴロ、併殺打', 114, 178, 'ground']],
};
const STRIKEOUTS = ['空振り三振', '見逃し三振', '空振り三振', '変化球に空振り三振'] as const;
const BUNTS: readonly Phrase[] = [['', 158, 220, 'ground'], ['', 202, 220, 'ground']];

/** グラウンドの図に出す打球 */
export interface Ball {
  x: number;
  y: number;
  path: BallPath;
  /** ヒット・本塁打・アウト・失策で、色と印を変える */
  result: 'hit' | 'hr' | 'out' | 'error';
}

/** その打席の言い回し（打球のないプレーは null）。文と図で同じものを使う */
const phraseOf = (e: PlayEvent, index: number): Phrase | null =>
  e.kind === 'SH' || e.kind === 'BF' ? pick(BUNTS, index) : e.kind in HITS ? pick(HITS[e.kind as keyof typeof HITS], index) : null;

/** その打席の打球（三振・四死球・盗塁などは null） */
export function ballOf(e: PlayEvent, index: number): Ball | null {
  const f = phraseOf(e, index);
  if (!f) return null;
  const result = e.kind === 'HR' ? 'hr' : e.kind === 'S' || e.kind === 'D' || e.kind === 'T' ? 'hit' : e.kind === 'E' ? 'error' : 'out';
  return { x: f[1], y: f[2], path: f[3], result };
}

/** 回ごとの得点。i 番目のプレーまでの、その時点のもの（まだ攻撃していない回は null）。
 * 攻撃の途中（3アウトの前）で、まだ点が入っていない回も null。0は、その回の攻撃が終わってから付ける */
export function lineScore(plays: readonly PlayEvent[], i: number): (number | null)[][] {
  const now = plays[i];
  const innings = Math.max(9, now.inning);
  const line: (number | null)[][] = [Array(innings).fill(null), Array(innings).fill(null)];
  let prev: readonly number[] = [0, 0];
  for (const x of plays.slice(0, i + 1)) {
    line[x.half][x.inning - 1] = (line[x.half][x.inning - 1] ?? 0) + x.score[x.half] - prev[x.half];
    prev = x.score;
  }
  if (now.outs < 3 && i < plays.length - 1 && line[now.half][now.inning - 1] === 0) line[now.half][now.inning - 1] = null;
  return line;
}

export interface PlayText {
  /** 見出し（回の始まり）、普通の1行、選手の交代 */
  type: 'half' | 'play' | 'change';
  text: string;
  /** 得点に関わる印（先制・同点・逆転・勝ち越し・サヨナラ・追加点） */
  tag: string | null;
  /** 目立たせる度合い（0＝普通、1＝安打など、2＝得点、3＝本塁打・逆転・サヨナラ） */
  level: 0 | 1 | 2 | 3;
}

/** 得点の意味。prev は直前のスコア */
function scoreTag(e: PlayEvent, prev: [number, number], walkoff: boolean): string | null {
  const off = e.half;
  if (e.score[off] === prev[off]) return null;
  if (walkoff) return 'サヨナラ';
  const before = prev[off] - prev[1 - off];
  const after = e.score[off] - e.score[1 - off];
  if (before < 0 && after > 0) return '逆転';
  if (before < 0 && after === 0) return '同点';
  if (before === 0 && after > 0) return prev[0] + prev[1] === 0 ? '先制' : '勝ち越し';
  return before > 0 ? '追加点' : null;
}

const POS_NAME: Partial<Record<string, string>> = { C: '捕手', '1B': '一塁', '2B': '二塁', '3B': '三塁', SS: '遊撃', OF: '外野' };

/** 1つのプレーを文にする。prev は直前のスコア、last は試合の最後のプレーか */
export function playText(e: PlayEvent, index: number, prev: [number, number], last: boolean, name: (id: number) => string, teams: [string, string]): PlayText {
  if (e.kind === 'half') return { type: 'half', text: `${e.inning}回${e.half === 0 ? '表' : '裏'}　${teams[e.half]}の攻撃`, tag: null, level: 0 };
  if (e.kind === 'pitcher') return { type: 'change', text: `${teams[1 - e.half]} 投手交代：${name(e.pitcher)}`, tag: null, level: 0 };
  const from = e.out != null ? `（${name(e.out)}に代えて）` : '';
  if (e.kind === 'ph') return { type: 'change', text: `代打 ${name(e.player)}${from}`, tag: null, level: 0 };
  if (e.kind === 'pr') return { type: 'change', text: `代走 ${name(e.player)}${from}`, tag: null, level: 0 };
  if (e.kind === 'def') return { type: 'change', text: `${teams[1 - e.half]} 守備交代：${name(e.player)}が${e.pos && POS_NAME[e.pos] ? POS_NAME[e.pos] : '守備'}に入る${from}`, tag: null, level: 0 };

  const runs = e.score[e.half] - prev[e.half];
  const tag = scoreTag(e, prev, last && e.half === 1 && e.inning >= 9 && e.score[1] > e.score[0]);
  const who = name(e.player);
  let text: string;
  let level: PlayText['level'] = 0;
  if (e.kind === 'SB') { text = `${who}が盗塁成功`; level = 1; }
  else if (e.kind === 'CS') text = `${who}が盗塁失敗、アウト`;
  else if (e.kind === 'SH') text = `${who}　送りバント成功`;
  else if (e.kind === 'BF') text = `${who}　送りバント失敗、走者がアウト`;
  else if (e.kind === 'BB') text = `${who}　${e.ibb ? '申告敬遠' : runs ? '押し出しのフォアボール' : 'フォアボール'}`;
  else if (e.kind === 'HBP') text = `${who}　${runs ? '押し出しのデッドボール' : 'デッドボール'}`;
  else if (e.kind === 'HR') {
    const what = runs === 4 ? '満塁ホームラン' : runs === 1 ? 'ソロホームラン' : `${runs}ランホームラン`;
    text = `${who}　${phraseOf(e, index)![0]}${what}！`;
    level = 3;
  } else {
    text = `${who}　${e.kind === 'K' ? pick(STRIKEOUTS, index) : phraseOf(e, index)![0]}`;
    if (e.kind === 'S' || e.kind === 'D' || e.kind === 'T' || e.kind === 'E') level = 1;
  }
  if (e.hnr) text = text.replace('　', '　エンドラン、');
  if (runs && e.kind !== 'HR') {
    text += `　${runs}点が入る`;
    level = 2;
  }
  if (tag === '逆転' || tag === 'サヨナラ') level = 3;
  return { type: 'play', text, tag, level };
}
