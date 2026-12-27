// 秋の教育リーグ：契約更改の間に若手を送り出し、契約更改を終えると結果が出る（全球団同じ。他球団の分は画面に出さない）
import { AUTUMN_AGE, AUTUMN_ATTACHMENT, AUTUMN_BIG, AUTUMN_COST, AUTUMN_GAIN, AUTUMN_MAX, AUTUMN_TIRED } from '../config/autumn';
import { abilitiesOf } from './abilities';
import { clubPay } from './clubs';
import { availableFunds, pay } from './finance';
import { fullName } from './labels';
import { overall, potentialOverall } from './ratings';
import type { Rng } from './rng';
import type { AutumnResult, World } from './season/types';
import type { Player } from './types';

/** 今、送り出す選手を選べるか */
export const autumnOpen = (w: World): boolean => w.offseason?.phase === 'contracts' && !w.offseason.firstYear && !w.offseason.autumn;

/** 送り出せる選手（若手。まだ契約の決まっていない選手も含む。この秋に入った新人は含まない） */
export function autumnCandidates(w: World, teamId = w.userTeamId): Player[] {
  return w.players.filter((p) => p.teamId === teamId && !p.retired && !p.foreign && p.proYears > 0 && p.age <= AUTUMN_AGE && !p.injury).sort((a, b) => overall(b) - overall(a));
}
export const autumnPicks = (w: World): number[] => (w.offseason?.autumnPicks ?? []).filter((id) => autumnCandidates(w).some((p) => p.id === id));

/** 選ぶ・外す。できないときは理由 */
export function pickAutumn(w: World, id: number): string | null {
  if (!autumnOpen(w)) return '選べるのは、契約更改の間だけです';
  const now = autumnPicks(w);
  if (now.includes(id)) { w.offseason!.autumnPicks = now.filter((x) => x !== id); return null; }
  if (!autumnCandidates(w).some((p) => p.id === id)) return `送り出せるのは、${AUTUMN_AGE}歳以下でけがのない選手だけです`;
  if (now.length >= AUTUMN_MAX) return `送り出せるのは${AUTUMN_MAX}人までです`;
  if (availableFunds(w) < AUTUMN_COST * (now.length + 1)) return '使える資金が足りません';
  w.offseason!.autumnPicks = [...now, id];
  return null;
}

/** 1人分の結果 */
function play(rng: Rng, p: Player): AutumnResult {
  const before = overall(p);
  const cur = abilitiesOf(p);
  const cap = (p.pitchCap ?? p.batCap) as unknown as Record<string, number>;
  const up: Record<string, number> = {};
  const add = (k: string, n: number) => { const next = Math.min(Math.max(cur[k as keyof typeof cur], cap[k]), cur[k as keyof typeof cur] + n); if (next > cur[k as keyof typeof cur]) up[k] = (up[k] ?? 0) + next - cur[k as keyof typeof cur]; cur[k as keyof typeof cur] = next; };
  const keys = Object.keys(cap);
  const roll = rng.next();
  const kind = roll < AUTUMN_BIG.chance ? 'big' : roll < AUTUMN_BIG.chance + AUTUMN_TIRED.chance ? 'tired' : 'normal';
  if (kind === 'big') {
    const k = rng.pick(keys);
    cap[k] = Math.min(100, cap[k] + AUTUMN_BIG.cap);
    add(k, rng.int(...AUTUMN_BIG.amount));
  }
  for (const k of keys) if (rng.chance(kind === 'tired' ? AUTUMN_GAIN.chance / 2 : AUTUMN_GAIN.chance)) add(k, rng.int(...AUTUMN_GAIN.amount));
  p.attachment = Math.min(100, p.attachment + AUTUMN_ATTACHMENT);
  return { playerId: p.id, name: fullName(p), kind, up, before, after: overall(p), ...(kind === 'tired' ? { days: rng.int(...AUTUMN_TIRED.days) } : {}) };
}

/** 契約更改を終えるとき：全球団の若手が教育リーグに参加する */
export function runAutumn(w: World, rng: Rng): void {
  const off = w.offseason;
  if (!off || off.firstYear || off.autumn) return;
  const mine = autumnPicks(w);
  const results: AutumnResult[] = [];
  for (const t of w.teams) {
    const user = t.id === w.userTeamId;
    // 他球団は、伸びしろの大きい若手から送る
    const list = user ? mine.map((id) => w.players.find((p) => p.id === id)!)
      : autumnCandidates(w, t.id).sort((a, b) => potentialOverall(b) - overall(b) * 0.5 - (potentialOverall(a) - overall(a) * 0.5)).slice(0, availableFunds(w, t.id) >= AUTUMN_COST * AUTUMN_MAX ? AUTUMN_MAX : 0);
    if (!list.length) continue;
    if (user) pay(w, `秋の教育リーグ（${list.length}人）`, -AUTUMN_COST * list.length);
    else clubPay(w, t.id, 'camp', -AUTUMN_COST * list.length);
    for (const p of list) results.push({ ...play(rng, p), teamId: t.id });
  }
  off.autumn = { results: results.filter((r) => r.teamId === w.userTeamId), tired: results.filter((r) => r.days).map((r) => ({ id: r.playerId, days: r.days! })) };
}

/** 開幕のとき（オフのけがが治った後）：疲れの残った選手は出遅れる */
export function applyAutumnTired(w: World, tired: { id: number; days: number }[]): void {
  for (const x of tired) {
    const p = w.players.find((q) => q.id === x.id && !q.retired);
    if (p && !p.injury) p.injury = { name: '疲労（教育リーグの影響）', days: x.days };
  }
}
