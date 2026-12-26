// 試合速報の文章：試合の記録（PlayEvent）を、読める文にする。
// 打球の方向や言い回しは演出で、試合の計算には使わない
import type { PlayEvent } from './types';

const pick = <T>(list: readonly T[], seed: number): T => list[Math.abs(Math.imul(seed + 7, 2654435761) >> 8) % list.length];

const HITS = {
  S: ['レフト前ヒット', 'センター前ヒット', 'ライト前ヒット', '三遊間を破るヒット', '一・二塁間を破るヒット', '内野安打'],
  D: ['左中間を破る二塁打', '右中間を破る二塁打', 'レフト線への二塁打', 'ライト線への二塁打', 'フェンス直撃の二塁打'],
  T: ['右中間を深く破る三塁打', 'ライト線を抜ける三塁打', '左中間を深く破る三塁打'],
  HR: ['レフトスタンドへ', 'センターバックスクリーンへ', 'ライトスタンドへ', '左中間スタンドへ', '右中間スタンドへ'],
  K: ['空振り三振', '見逃し三振', '空振り三振', '変化球に空振り三振'],
  GO: ['ショートゴロ', 'セカンドゴロ', 'サードゴロ', 'ファーストゴロ', 'ピッチャーゴロ'],
  FO: ['センターフライ', 'レフトフライ', 'ライトフライ', 'ショートフライ', 'セカンドフライ', 'ファウルフライ'],
  SF: ['センターへの犠牲フライ', 'レフトへの犠牲フライ', 'ライトへの犠牲フライ'],
  E: ['ショートのエラーで出塁', 'サードのエラーで出塁', 'セカンドのエラーで出塁', 'ファーストのエラーで出塁'],
  GDP: ['ショートゴロ、併殺打', 'セカンドゴロ、併殺打', 'サードゴロ、併殺打'],
} as const;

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

/** 1つのプレーを文にする。prev は直前のスコア、last は試合の最後のプレーか */
export function playText(e: PlayEvent, index: number, prev: [number, number], last: boolean, name: (id: number) => string, teams: [string, string]): PlayText {
  if (e.kind === 'half') return { type: 'half', text: `${e.inning}回${e.half === 0 ? '表' : '裏'}　${teams[e.half]}の攻撃`, tag: null, level: 0 };
  if (e.kind === 'pitcher') return { type: 'change', text: `${teams[1 - e.half]} 投手交代：${name(e.pitcher)}`, tag: null, level: 0 };
  if (e.kind === 'ph') return { type: 'change', text: `代打 ${name(e.player)}`, tag: null, level: 0 };

  const runs = e.score[e.half] - prev[e.half];
  const tag = scoreTag(e, prev, last && e.half === 1 && e.inning >= 9 && e.score[1] > e.score[0]);
  const who = name(e.player);
  let text: string;
  let level: PlayText['level'] = 0;
  if (e.kind === 'SB') { text = `${who}が盗塁成功`; level = 1; }
  else if (e.kind === 'CS') text = `${who}が盗塁失敗、アウト`;
  else if (e.kind === 'SH') text = `${who}　送りバント成功`;
  else if (e.kind === 'BF') text = `${who}　送りバント失敗、走者がアウト`;
  else if (e.kind === 'BB') text = `${who}　${runs ? '押し出しのフォアボール' : 'フォアボール'}`;
  else if (e.kind === 'HBP') text = `${who}　${runs ? '押し出しのデッドボール' : 'デッドボール'}`;
  else if (e.kind === 'HR') {
    const what = runs === 4 ? '満塁ホームラン' : runs === 1 ? 'ソロホームラン' : `${runs}ランホームラン`;
    text = `${who}　${pick(HITS.HR, index)}${what}！`;
    level = 3;
  } else {
    text = `${who}　${pick(HITS[e.kind], index)}`;
    if (e.kind === 'S' || e.kind === 'D' || e.kind === 'T' || e.kind === 'E') level = 1;
  }
  if (runs && e.kind !== 'HR') {
    text += `　${runs}点が入る`;
    level = 2;
  }
  if (tag === '逆転' || tag === 'サヨナラ') level = 3;
  return { type: 'play', text, tag, level };
}
