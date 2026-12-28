// 記録の達成・表彰の効果（能力が少し伸び、ファンと人気が増える）と、オールスターでの交流
import {
  EXCHANGE_CHANCE, EXCHANGE_GAIN, EXCHANGE_OMEN, FRIEND_MAX, FRIEND_SCORE, FRIEND_YEARS, HONOR_ABILITY_MAX, HONOR_KEYS, HONOR_YEAR_MAX, HONORS, type HonorKind,
} from '../config/honors';
import type { AbilityKey } from '../config/camp';
import { ABILITY_NAME, abilitiesOf } from './abilities';
import { noteFans } from './fanLog';
import { fullName } from './labels';
import { Rng } from './rng';
import type { Award, World } from './season/types';
import type { Player } from './types';

/** ほかの出来事の乱数に影響しないように、選手と出来事ごとの乱数を使う */
function ownRng(w: World, p: Player, salt: string): Rng {
  let h = w.seed ^ Math.imul(p.id, 2654435761) ^ Math.imul(w.season.year, 40503);
  for (const c of salt) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return new Rng(h >>> 0);
}

/** 能力を伸ばす。上限に届いている選手は、上限も一緒に上がる。伸びた内容を返す */
function grow(w: World, rng: Rng, p: Player, keys: readonly AbilityKey[], count: number, gain: [number, number]): string[] {
  const cur = abilitiesOf(p) as Record<string, number>;
  const cap = (p.pitchCap ?? p.batCap) as unknown as Record<string, number>;
  const year = p.honor?.y === w.season.year ? p.honor : (p.honor = { y: w.season.year, n: 0 });
  // 関係の深い能力から選び、足りなければほかの能力も使う
  const mine = rng.shuffle(keys.filter((k) => k in cap));
  const pool = [...mine, ...rng.shuffle(Object.keys(cap) as AbilityKey[]).filter((k) => !mine.includes(k))].filter((k) => cur[k] < HONOR_ABILITY_MAX);
  const out: string[] = [];
  for (const k of pool.slice(0, count)) {
    const g = Math.min(rng.int(...gain), HONOR_YEAR_MAX - year.n);
    if (g <= 0) break;
    year.n += g;
    cur[k] += g;
    cap[k] = Math.max(cap[k], cur[k]);
    out.push(`${ABILITY_NAME[k]}+${g}`);
  }
  return out;
}

/** 記録や表彰の効果を与える。画面に出す短い説明を返す（p がなければ、チームの記録） */
export function honor(w: World, kind: HonorKind, p: Player | null, teamId: number, about: string, salt = about): string {
  const e = HONORS[kind];
  const parts: string[] = [];
  if (p) {
    const rng = ownRng(w, p, `${kind}:${salt}`);
    if (rng.chance(e.chance)) parts.push(...grow(w, rng, p, HONOR_KEYS[about] ?? [], e.keys, e.gain));
    if (e.fame) p.fame = Math.min(100, (p.fame ?? 0) + e.fame);
  }
  const f = w.fans?.[teamId];
  if (f) {
    f.light += e.light;
    f.core += e.core;
    noteFans(w, teamId, 'honor', e.core, e.light);
    parts.push(`ファン+${(e.light + e.core).toLocaleString()}人`);
  }
  return parts.join('・');
}

/** 年度を締めるとき：タイトルと表彰の効果 */
export function honorAwards(w: World, awards: Award[], date: string): void {
  const byId = new Map(w.players.map((p) => [p.id, p]));
  for (const a of awards) {
    const p = byId.get(a.playerId);
    if (!p) continue;
    const text = honor(w, a.title === 'MVP' ? 'mvp' : a.title === '新人王' ? 'rookie' : 'title', p, a.teamId, a.title);
    if (a.teamId === w.userTeamId) w.season.news.unshift({ date, text: `【表彰】${a.playerName}が${a.title}に輝きました（${text}）` });
  }
}

// ---------- オールスターでの交流 ----------

/** ファン投票か成績で選ばれた選手（球団推薦は含めない）が、2試合を終えたとき */
export function allstarExchange(w: World, ids: number[], date: string): void {
  const year = w.season.year;
  const got: string[] = [];
  for (const id of new Set(ids)) {
    const p = w.players.find((x) => x.id === id);
    if (!p || p.teamId == null || p.retired) continue;
    p.mates = [...(p.mates ?? []).filter((y) => y !== year && year - y < FRIEND_YEARS), year];
    const rng = ownRng(w, p, 'exchange');
    if (!rng.chance(EXCHANGE_CHANCE.find(([a]) => p.age <= a)![1])) continue;
    const up = grow(w, rng, p, [], 1, EXCHANGE_GAIN);
    if (up.length && p.teamId === w.userTeamId) got.push(`${fullName(p)}（${up.join('・')}）`);
  }
  if (got.length) w.season.news.unshift({ date, text: `【オールスター】他球団の選手との交流で、${got.join('、')}が成長のきっかけをつかみました` });
}
/** 交流のあった年の間、覚醒の前ぶれが出やすくなる倍率 */
export const exchangeOmen = (w: World, p: Player): number => (p.mates?.includes(w.season.year) ? EXCHANGE_OMEN : 1);

/** その球団にいる、オールスターで一緒だった選手（同じ年に選ばれ、まだ交流の続いている選手） */
export function friendsOn(w: World, p: Player, teamId: number): Player[] {
  const years = (p.mates ?? []).filter((y) => w.season.year - y < FRIEND_YEARS);
  if (!years.length || p.teamId === teamId) return [];
  return w.players.filter((x) => x.teamId === teamId && x.id !== p.id && !x.retired && x.mates?.some((y) => years.includes(y)));
}
/** 移籍の交渉での点数：交流のある選手がいる球団は、選ばれやすい（全球団同じ） */
export const friendScore = (w: World, p: Player, teamId: number): number => FRIEND_SCORE * Math.min(FRIEND_MAX, friendsOn(w, p, teamId).length);
