// 支配下の枠：今の人数に、回答を待っているオファーの分も足して、あと何人に声をかけられるかを数える
import { ROSTER_LIMIT } from '../config/league';
import type { Talk, World } from './season/types';
import { rosterOf } from './transfer';

/** 合意したら支配下が1人増えるオファーか（育成契約と、自球団からFAになった選手への残留の条件は増えない） */
const adds = (w: World, t: Pick<Talk, 'playerId' | 'kind' | 'terms'>): boolean => !t.terms.ikusei && !(t.kind === 'fa' && w.offseason?.faInfo?.[t.playerId]?.from === w.userTeamId);
/** 回答待ちのオファーのうち、支配下の枠を使う数 */
export const pendingJoins = (w: World): number => Object.values(w.talks ?? {}).filter((t) => t.status === 'waiting' && adds(w, t)).length;
/** 支配下のオファーを、あと何人に出せるか */
export const offerRoom = (w: World): number => Math.max(0, ROSTER_LIMIT - rosterOf(w, w.userTeamId).length - pendingJoins(w));
/** 枠がいっぱいのときの理由 */
export function roomProblem(w: World): string | null {
  if (offerRoom(w) > 0) return null;
  const n = pendingJoins(w);
  return `支配下は${ROSTER_LIMIT}人までです（今${rosterOf(w, w.userTeamId).length}人${n ? `・回答待ち${n}人` : ''}）`;
}
