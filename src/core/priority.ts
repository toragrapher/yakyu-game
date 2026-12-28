// 優先して使う選手：二軍に落ちにくく、自動のスタメンや先発でも選ばれやすくなる
import { PRIORITY_KEEP, PRIORITY_PLAY } from '../config/priority';
import { YOUTH_PLAY } from '../config/youth';
import type { World } from './season/types';
import type { Player } from './types';

/** 自動のスタメン・先発・勝ちパターンで、評価に足すポイント（選手ID → ポイント） */
export type PlayBonus = ReadonlyMap<number, number>;
/** 優先して使う選手と、順位が決まった後の若手起用の分（今いない選手の分は無視してよい） */
export function playBonus(w: World, teamId: number): PlayBonus {
  const youth = w.season.race?.youth[teamId];
  const pri = w.season.settings?.[teamId]?.priority ?? [];
  return new Map([...pri.map((id) => [id, youth ? YOUTH_PLAY : PRIORITY_PLAY] as const), ...(youth?.play ?? []).map((id) => [id, YOUTH_PLAY] as const)]);
}
export const isPriority = (w: World, p: Player): boolean => p.teamId != null && !!w.season.settings?.[p.teamId]?.priority?.includes(p.id);
/** 入れ替えの評価への上乗せ */
export const keepBonus = (w: World, p: Player): number => (isPriority(w, p) ? PRIORITY_KEEP : 0);

/** 優先に入れる・外す。できないときは理由 */
export function togglePriority(w: World, id: number): string | null {
  const st = w.season.settings[w.userTeamId];
  const mine = new Map(w.players.filter((p) => p.teamId === w.userTeamId && !p.retired).map((p) => [p.id, p]));
  const p = mine.get(id);
  if (!p) return '自球団の選手ではありません';
  // いなくなった選手は、ここで片付ける
  const list = (st.priority ?? []).filter((x) => mine.has(x));
  if (list.includes(id)) { st.priority = list.filter((x) => x !== id); return null; }
  if (p.contract !== 'roster') return '育成選手は選べません。支配下に上げてから選んでください';
  st.priority = [...list, id];
  return null;
}
