// コーチと育成：コーチの雇用、伸びの倍率、シーズン中の月ごとの伸び、強化指定選手
import type { AbilityKey } from '../config/camp';
import {
  COACH_CANDIDATES, COACH_DEFS, COACH_EFFECT_FOCUS, COACH_EFFECT_OTHER, COACH_FIRST_SKILL, COACH_SALARY, COACH_SALARY_SCALE,
  COACH_SKILL_MEAN, COACH_SKILL_SD, COACH_VACANT_SKILL, FOCUS_FULL_MONTHS, FOCUS_MONTHLY, FOCUS_PLAYERS, FOCUS_YEARLY,
  MONTHLY_GAIN_CHANCE, type CoachKind,
} from '../config/coach';
import { HEAD_CANDIDATES, STYLES } from '../config/tactics';
import { PEAK_AGES } from '../config/generate';
import { DECLINE_MONTHLY_SHARE, SEASON_MONTH_CHANGES } from '../config/growth';
import { abilitiesOf } from './abilities';
import { describeChange, reportAbilityChanges, snapshotAbilities } from './abilityNews';
import { clubOf } from './clubs';
import { declinePerYear } from './ageing';
import { facilityGrowth } from './facilities';

export { ABILITY_NAME } from './abilities';
import { NameRegistry } from './names';
import { stageGrowth } from './stage';
import { Rng } from './rng';
import type { Coach, World } from './season/types';
import type { Player } from './types';

const BAT_KEYS: AbilityKey[] = ['contact', 'power', 'speed', 'defense'];
const PITCH_KEYS: AbilityKey[] = ['velocity', 'control', 'breaking', 'stamina'];

export const coachSalary = (skill: number) => Math.round((COACH_SALARY * Math.exp((skill - 50) / COACH_SALARY_SCALE)) / 100) * 100;

/** コーチを1人作る（names が null なら名前なし。画面に出ない他球団のコーチ用） */
export function makeCoach(rng: Rng, names: NameRegistry | null, id: number, kind: CoachKind, skill: number): Coach {
  const n = names?.create(rng) ?? { familyName: '', givenName: '' };
  const s = Math.max(20, Math.min(98, Math.round(skill)));
  return { id, name: `${n.familyName} ${n.givenName}`, kind, skill: s, ...(kind === 'head' ? { style: rng.pick(STYLES) } : { focus: rng.pick(COACH_DEFS.find((d) => d.kind === kind)!.focus) }), age: rng.int(38, 64), salary: coachSalary(s) };
}

/** コーチを用意する（最初の6人と、その年の候補）。試合の乱数には影響しない */
export function initCoaches(w: World): void {
  const c = w.club;
  if (!c || c.coaches) return;
  const rng = new Rng((w.seed ^ 0xc0ac4) >>> 0);
  const names = new NameRegistry(w.usedNames);
  w.headReady = true;
  let id = 1;
  c.coaches = {};
  for (const d of COACH_DEFS) c.coaches[d.kind] = makeCoach(rng, names, id++, d.kind, rng.int(COACH_FIRST_SKILL[0], COACH_FIRST_SKILL[1]));
  c.nextCoachId = id;
  w.usedNames = names.toArray();
  refreshCoachPool(w, rng);
}

/** ヘッドコーチができる前のセーブ：全球団に1人ずつ用意する。自球団は、今の攻撃の方針が得意な人にする */
export function initHeads(w: World): void {
  const c = w.club;
  if (!c?.coaches || w.headReady) return;
  w.headReady = true;
  if (c.coaches.head) return;
  const rng = new Rng((w.seed ^ 0x4ead) >>> 0);
  const names = new NameRegistry(w.usedNames);
  const make = (n: NameRegistry | null) => makeCoach(rng, n, n ? (c.nextCoachId = (c.nextCoachId ?? 1) + 1) : 0, 'head', rng.int(COACH_FIRST_SKILL[0], COACH_FIRST_SKILL[1]));
  c.coaches.head = make(names);
  const now = w.season.settings[w.userTeamId]?.tactics.offense;
  if (now && now !== 'normal') c.coaches.head.style = now;
  if (c.coachPool) c.coachPool.push(...Array.from({ length: HEAD_CANDIDATES }, () => makeCoach(rng, names, c.nextCoachId = (c.nextCoachId ?? 1) + 1, 'head', rng.normal(COACH_SKILL_MEAN, COACH_SKILL_SD))));
  w.usedNames = names.toArray();
  for (const x of Object.values(w.clubs ?? {})) if (x.coaches && !x.coaches.head) x.coaches.head = make(null);
}

/** その年のコーチの候補を作り直す（オフシーズンに入るとき） */
export function refreshCoachPool(w: World, rng: Rng): void {
  const c = w.club;
  if (!c) return;
  const names = new NameRegistry(w.usedNames);
  c.coachPool = COACH_DEFS.flatMap((d) => Array.from({ length: d.kind === 'head' ? HEAD_CANDIDATES : COACH_CANDIDATES }, () => makeCoach(rng, names, c.nextCoachId = (c.nextCoachId ?? 1) + 1, d.kind, rng.normal(COACH_SKILL_MEAN, COACH_SKILL_SD))));
  w.usedNames = names.toArray();
}

/** コーチを替えられるか（ストーブリーグの間だけ） */
export const canChangeCoach = (w: World) => !!w.offseason;

/** 候補のコーチを雇う（今いるコーチは退任する）。afford は使える資金（万円） */
export function hireCoach(w: World, id: number, afford: number): string | null {
  const c = w.club;
  const next = c?.coachPool?.find((x) => x.id === id);
  if (!c || !next) return '候補にいないコーチです';
  if (!canChangeCoach(w)) return 'コーチを替えられるのは、ストーブリーグの間だけです';
  const more = next.salary - (c.coaches?.[next.kind]?.salary ?? 0);
  if (more > 0 && more > afford) return '使える資金が足りません（増える年俸の分が必要です）';
  (c.coaches ??= {})[next.kind] = next;
  c.coachPool = c.coachPool!.filter((x) => x.id !== id);
  return null;
}

/** 退任してもらう（枠は空く） */
export function fireCoach(w: World, kind: CoachKind): string | null {
  if (!canChangeCoach(w)) return 'コーチを替えられるのは、ストーブリーグの間だけです';
  if (w.club?.coaches) delete w.club.coaches[kind];
  return null;
}

export const coachCost = (w: World, teamId = w.userTeamId) => Object.values(clubOf(w, teamId)?.coaches ?? {}).reduce((s, x) => s + x.salary, 0);

/** その選手のその能力を教えるコーチの役割 */
function kindsFor(p: Player, key: AbilityKey): CoachKind[] {
  const out: CoachKind[] = [];
  if (p.mainPos === 'P') {
    out.push('pitching');
    if (key === 'control') out.push('battery');
  } else {
    out.push(key === 'contact' || key === 'power' ? 'batting' : 'fielding');
    if (p.mainPos === 'C' && key === 'defense') out.push('battery');
  }
  if (p.level === 'farm') out.push('farm');
  return out;
}

/** コーチによる伸びの倍率（コーチの記録がなければ1） */
export function coachFactor(w: World, p: Player, key: AbilityKey): number {
  const coaches = clubOf(w, p.teamId)?.coaches;
  if (!coaches) return 1;
  let f = 1;
  for (const k of kindsFor(p, key)) {
    const c = coaches[k];
    f += c ? (c.skill - 50) * (c.focus === key ? COACH_EFFECT_FOCUS : COACH_EFFECT_OTHER) : (COACH_VACANT_SKILL - 50) * COACH_EFFECT_OTHER;
  }
  return Math.max(0.5, f);
}

/** 年度末の伸びの倍率（施設・コーチ・強化指定） */
export function growthBoost(w: World, p: Player, key: AbilityKey): number {
  const months = clubOf(w, p.teamId)?.focusMonths?.[p.id] ?? 0;
  return stageGrowth(w, p) * facilityGrowth(w, p) * coachFactor(w, p, key) * (1 + FOCUS_YEARLY * Math.min(1, months / FOCUS_FULL_MONTHS));
}

// ---------- 強化指定選手 ----------

export const isFocus = (w: World, id: number) => !!w.club?.focus?.includes(id);

/** 強化指定に入れる・外す */
export function toggleFocus(w: World, id: number): string | null {
  const c = w.club;
  const p = w.players.find((x) => x.id === id);
  if (!c || !p || p.teamId !== w.userTeamId || p.retired) return '自球団の選手ではありません';
  const list = (c.focus ?? []).filter((x) => w.players.some((q) => q.id === x && q.teamId === w.userTeamId && !q.retired));
  if (list.includes(id)) c.focus = list.filter((x) => x !== id);
  else if (list.length >= FOCUS_PLAYERS) return `強化指定は${FOCUS_PLAYERS}人までです`;
  else c.focus = [...list, id];
  return null;
}

// ---------- 月ごとの伸び ----------

/** 月が替わったとき：ピーク前の選手の能力が少し伸び、ピークを過ぎた選手は少し衰える（全球団） */
export function monthlyTraining(w: World, rng: Rng, date: string): void {
  const month = Number(date.slice(5, 7)) - 1;
  const gains: { playerId: number; key: AbilityKey }[] = [];
  const c = w.club;
  const before = snapshotAbilities(w);
  for (const t of w.teams) {
    const x = clubOf(w, t.id);
    for (const id of x?.focus ?? []) (x!.focusMonths ??= {})[id] = (x!.focusMonths[id] ?? 0) + 1;
  }
  for (const p of w.players) {
    if (p.teamId == null || p.retired) continue;
    const [peakStart, peakEnd] = PEAK_AGES[p.growthType];
    if (p.age >= peakStart && p.age <= peakEnd) continue;
    const cur = abilitiesOf(p);
    const keys = p.pitch ? PITCH_KEYS : BAT_KEYS;
    if (p.age > peakEnd) {
      // 1か月に落ちる量の平均。1より小さい分は確率で落とす
      for (const k of keys) {
        const d = (declinePerYear(p, k) * DECLINE_MONTHLY_SHARE) / SEASON_MONTH_CHANGES;
        const drop = Math.floor(d) + (rng.chance(d % 1) ? 1 : 0);
        cur[k] = Math.max(1, cur[k] - drop);
      }
      continue;
    }
    const mine = p.teamId === w.userTeamId && !!c;
    const cap = (p.pitchCap ?? p.batCap) as unknown as Record<string, number>;
    for (const k of keys) {
      const boost = facilityGrowth(w, p) * coachFactor(w, p, k) * (clubOf(w, p.teamId)?.focus?.includes(p.id) ? FOCUS_MONTHLY : 1);
      if (!rng.chance(Math.min(0.9, MONTHLY_GAIN_CHANCE * boost)) || cur[k] >= cap[k]) continue;
      cur[k]++;
      if (mine) gains.push({ playerId: p.id, key: k });
    }
  }
  // 「先月伸びた選手」にも、総合かランクが上がった選手だけを出す
  const shown = new Set(w.players.filter((p) => { const b = before.get(p.id); return b && describeChange(p, b)?.big; }).map((p) => p.id));
  if (c) c.lastMonth = { month, gains: gains.filter((g) => shown.has(g.playerId)) };
  reportAbilityChanges(w, before, date, `${month}月`);
}

/** 新しい年：強化指定の月数を空にし、いなくなった選手を外す */
export function resetTrainingYear(w: World): void {
  const c = w.club;
  if (!c) return;
  c.focusMonths = {};
  c.lastMonth = undefined;
  c.focus = (c.focus ?? []).filter((id) => w.players.some((p) => p.id === id && p.teamId === w.userTeamId && !p.retired));
}
