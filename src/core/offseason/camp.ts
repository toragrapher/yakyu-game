// キャンプ：キャンプ地の能力アップ（能力上限は超えない）
import {
  CAMP_AGE_FACTOR, CAMP_ALL_FACTOR, CAMP_BASE_GAIN, CAMP_HURT, CAMP_RANKS, CAMP_REASONS, CAMP_SITES, CAMP_SLUMP, CAMP_TIRED_RISK, type AbilityKey,
} from '../../config/camp';
import { AUTUMN_TIRED } from '../../config/autumn';
import { INJURY_AGE_FROM, INJURY_PER_AGE } from '../../config/injury';
import { AI_CAMP_SHARE } from '../../config/aiClub';
import { ABILITY_NAME } from '../abilities';
import { clubPay } from '../clubs';
import { injuryFactor } from '../facilities';
import { fullName } from '../labels';
import { availableFunds, canAfford, pay } from '../finance';
import type { Rng } from '../rng';
import type { World } from '../season/types';
import type { Player } from '../types';

/** 他球団のキャンプ地：使える資金の決めた割合で払える、いちばん上のランクから選ぶ */
export function chooseAiCamp(w: World, rng: Rng, teamId: number): string {
  const limit = Math.max(0, availableFunds(w, teamId)) * AI_CAMP_SHARE;
  const rank = (['S', 'A', 'B'] as const).find((r) => CAMP_RANKS[r].cost <= limit) ?? 'C';
  return rng.pick(CAMP_SITES.filter((s) => s.rank === rank)).id;
}

export interface CampTrouble { player: Player; days: number; text: string; }

/** キャンプ中のけがと調整の失敗：能力が下がる（なければ null） */
function campTrouble(w: World, rng: Rng, p: Player, cur: Record<string, number>, keys: AbilityKey[], tired: boolean): CampTrouble | null {
  const risk = tired ? CAMP_TIRED_RISK : 1;
  const hurtAt = CAMP_HURT.chance * risk * (1 + Math.max(0, p.age - INJURY_AGE_FROM) * INJURY_PER_AGE) * injuryFactor(w, p.teamId);
  const roll = rng.next();
  const hurt = roll < hurtAt;
  if (!hurt && roll >= hurtAt + CAMP_SLUMP.chance * risk) return null;
  const out: string[] = [];
  for (const k of rng.shuffle(keys).slice(0, hurt ? CAMP_HURT.keys : 1)) {
    const was = cur[k];
    cur[k] = Math.max(1, was - rng.int(...(hurt ? CAMP_HURT : CAMP_SLUMP).drop));
    if (cur[k] < was) out.push(`${ABILITY_NAME[k]}が${Math.round(was - cur[k])}`);
  }
  const days = hurt ? rng.int(...CAMP_HURT.days) : 0;
  const why = rng.pick(CAMP_REASONS[hurt ? 'hurt' : 'slump'][p.pitch ? 'pitch' : 'bat']);
  return { player: p, days, text: `【キャンプ】${fullName(p)}が${why}、${out.join('、')}下がりました${days ? `。開幕に約${days}日出遅れます` : ''}` };
}

/** 開幕のとき（オフのけがが治った後）：キャンプでけがをした選手は出遅れる。自球団の分は知らせる */
export function openAfterCamp(w: World, trouble: CampTrouble[], date: string): void {
  for (const x of trouble) {
    if (x.days && !x.player.injury) x.player.injury = { name: 'キャンプ中のけが', days: x.days };
    if (x.player.teamId === w.userTeamId) w.season.news.unshift({ date, text: x.text });
  }
}

/** キャンプを行う（自球団なら費用を払う） */
export function applyCamp(w: World, rng: Rng, teamId: number, siteId: string, trouble: CampTrouble[] = []): string | null {
  const tired = new Set((w.offseason?.autumn?.tired ?? []).map((x) => x.id));
  const site = CAMP_SITES.find((s) => s.id === siteId);
  if (!site) return 'キャンプ地が見つかりません';
  const { cost, mult } = CAMP_RANKS[site.rank];
  if (teamId === w.userTeamId) {
    if (site.rank !== 'C' && !canAfford(w, cost)) return 'お金が足りません';
    pay(w, `キャンプ（${site.name}）`, -cost);
  } else clubPay(w, teamId, 'camp', -cost);
  for (const p of w.players.filter((x) => x.teamId === teamId && !x.retired)) {
    const ageF = CAMP_AGE_FACTOR.find(([a]) => p.age <= a)?.[1] ?? 0.4;
    const isP = !!p.pitch;
    const keys: AbilityKey[] = isP ? ['velocity', 'control', 'breaking', 'stamina'] : ['contact', 'power', 'speed', 'defense'];
    const focus = site.focus === 'all' ? keys : keys.filter((k) => (site.focus as AbilityKey[]).includes(k));
    const f = site.focus === 'all' ? CAMP_ALL_FACTOR : 1;
    const slow = tired.has(p.id) ? AUTUMN_TIRED.camp : 1;
    const cur = (isP ? p.pitch : p.bat) as unknown as Record<string, number>;
    const cap = (isP ? p.pitchCap : p.batCap) as unknown as Record<string, number>;
    const bad = campTrouble(w, rng, p, cur, keys, tired.has(p.id));
    if (bad) trouble.push(bad);
    for (const k of focus) {
      const gain = bad ? 0 : Math.round(rng.next() * CAMP_BASE_GAIN * mult * ageF * f * slow);
      cur[k] = Math.min(Math.max(cur[k], cap[k]), cur[k] + gain);
    }
  }
  return null;
}
