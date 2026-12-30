// 引退の表明と引退試合、引退した選手のコーチ転身
import { mentorScore, mentorSkill } from './mentor';
import { COACH_DEFS, type CoachKind } from '../config/coach';
import type { AbilityKey } from '../config/camp';
import {
  ALUMNI_HOME_DISCOUNT, ALUMNI_KEEP, ALUMNI_PER_YEAR, ALUMNI_SCORE, ALUMNI_SKILL, ALUMNI_YEARS, FAREWELL, FAREWELL_AGE, FAREWELL_YEARS,
} from '../config/relations';
import { abilitiesOf } from './abilities';
import { declinePerYear } from './ageing';
import { careerOf, hallScore } from './career';
import { noteFans } from './fanLog';
import { fullName } from './labels';
import { shouldRetire } from './offseason/retire';
import { overall } from './ratings';
import type { Rng } from './rng';
import { teamSchedule } from './schedule/schedule';
import { DECLINE_MONTHLY_SHARE } from '../config/growth';
import type { World } from './season/types';
import { coachSalary } from './training';
import type { Player } from './types';

/** 通算の実績を1行にする */
export function careerLine(w: World, p: Player): string {
  const c = careerOf(w, p);
  return p.pitch ? `通算${c.pitch.w}勝${c.pitch.l}敗${c.pitch.sv ? `・${c.pitch.sv}セーブ` : ''}${c.pitch.hld ? `・${c.pitch.hld}ホールド` : ''}` : `通算${c.bat.h.toLocaleString()}安打・${c.bat.hr}本塁打・${c.bat.rbi}打点`;
}

/** 自球団で一軍に出た年の数（今年も含む） */
const clubSeasons = (w: World, p: Player) => (p.years ?? []).filter((y) => y.t === w.userTeamId).length + (w.season.stats.first[p.id] ? 1 : 0);

/** 9月に入ったとき：年度末に引退の基準に届きそうな功労者が、引退を表明する */
export function announceRetirements(w: World, date: string): void {
  if (date.slice(5, 7) !== '09') return;
  for (const p of w.players) {
    if (p.teamId !== w.userTeamId || p.retired || p.retiring || p.foreign || p.age < FAREWELL_AGE || clubSeasons(w, p) < FAREWELL_YEARS) continue;
    const keys = Object.keys(abilitiesOf(p));
    const drop = (keys.reduce((s, k) => s + declinePerYear(p, k), 0) / keys.length) * (1 - DECLINE_MONTHLY_SHARE);
    const now = overall(p);
    // 年度を締めるときと同じ基準（年齢は1つ上がる）
    if (!shouldRetire({ ...p, age: p.age + 1 }, Math.max(now, p.prevOverall ?? now), now - drop)) continue;
    p.retiring = { date };
    w.season.news.unshift({ date, text: `【引退】${fullName(p)}（${p.age}歳）が、今季限りでの引退を表明しました（${careerLine(w, p)}）` });
  }
}

/** 今年の、最後のホームゲームの日 */
export const lastHomeDate = (w: World): string | undefined => teamSchedule(w.season.schedule, w.userTeamId).filter((g) => g.home).at(-1)?.date;
/** 引退試合を行う選手（断っていなければ行う） */
export const farewellPlayers = (w: World): Player[] => w.players.filter((p) => p.retiring && p.retiring.game !== false && !p.retiring.held && p.teamId === w.userTeamId && !p.retired);
/** その日のホームゲームが引退試合なら、観客の倍率 */
export const farewellCrowd = (w: World, homeId: number, date: string): number => (homeId === w.userTeamId && w.players.some((p) => p.retiring) && farewellPlayers(w).length && date === lastHomeDate(w) ? FAREWELL.crowd : 1);

/** 最後のホームゲームの後：セレモニーを行う */
export function holdFarewell(w: World, date: string): void {
  if (!w.players.some((p) => p.retiring) || date !== lastHomeDate(w)) return;
  const list = farewellPlayers(w);
  if (!list.length) return;
  const f = w.fans?.[w.userTeamId];
  for (const p of list) {
    p.retiring!.held = true;
    const more = f ? Math.round(f.light * FAREWELL.light) : 0;
    if (f) f.light += more;
    noteFans(w, w.userTeamId, 'farewell', 0, more);
    for (const x of w.players) if (x.teamId === w.userTeamId && !x.retired && x.id !== p.id) x.attachment = Math.min(100, x.attachment + FAREWELL.attachment);
    w.season.news.unshift({ date, text: `【引退】${fullName(p)}の引退試合を行いました。ファンが${more.toLocaleString()}人増え、選手たちの愛着も上がりました` });
    (w.moments ??= []).push({ kind: 'farewell', playerId: p.id, date, title: '引退試合', lines: [`${fullName(p)}${p.no != null ? `　背番号${p.no}` : ''}`, careerLine(w, p), `プロ${p.proYears + 1}年間、おつかれさまでした`], say: `${fullName(p)}「最高のファンの前でプレーできて、幸せでした」` });
  }
}

// ---------- コーチ ----------

/**
 * 引退した選手の中から、その冬からコーチの候補になる人を選ぶ（自球団の功労者と、実績のある選手）。
 * advised は、こちらから引退を勧めた選手（実績に関係なく候補になる）
 */
export function addAlumni(w: World, rng: Rng, retired: { player: Player; team: number }[], advised = false): void {
  const c = w.club;
  if (!c) return;
  const pick = retired.filter(({ player: p }) => (advised || p.proYears >= ALUMNI_YEARS) && !p.foreign)
    .map((x) => ({ ...x, own: x.team === w.userTeamId, s: hallScore(w, x.player) }))
    .filter((x) => advised || x.s >= ALUMNI_SCORE[x.own ? 0 : 1] - mentorScore(x.player))
    .sort((a, b) => Number(b.own) - Number(a.own) || b.s - a.s).slice(0, ALUMNI_PER_YEAR);
  for (const { player: p, team, own, s } of pick) {
    const ab = abilitiesOf(p);
    const best = (keys: readonly AbilityKey[]) => keys.slice().sort((x, y) => (ab[y] ?? 0) - (ab[x] ?? 0))[0];
    const kind: CoachKind = p.pitch ? 'pitching' : p.mainPos === 'C' ? 'battery' : Math.max(ab.contact, ab.power) >= Math.max(ab.speed, ab.defense) ? 'batting' : 'fielding';
    const focus = best(COACH_DEFS.find((d) => d.kind === kind)!.focus);
    const skill = Math.max(30, Math.min(95, Math.round(ALUMNI_SKILL.base + s * ALUMNI_SKILL.perScore + mentorSkill(p) + rng.normal(0, ALUMNI_SKILL.sd))));
    c.nextCoachId = (c.nextCoachId ?? 1) + 1;
    (w.alumni ??= []).push({
      from: w.season.year,
      coach: { id: c.nextCoachId, name: `${p.familyName} ${p.givenName}`, kind, skill, focus, age: p.age, salary: Math.round((coachSalary(skill) * (own ? ALUMNI_HOME_DISCOUNT : 1)) / 100) * 100, ex: { playerId: p.id, team, line: careerLine(w, p) } },
    });
  }
}

/** 今年のコーチの候補に、元選手を加える（雇われた人と、時期の過ぎた人は外す） */
export function joinAlumni(w: World): void {
  const c = w.club;
  if (!c || !w.alumni?.length) return;
  const hired = new Set([c, ...Object.values(w.clubs ?? {})].flatMap((x) => Object.values(x.coaches ?? {}).map((y) => y.ex?.playerId)));
  w.alumni = w.alumni.filter((a) => !hired.has(a.coach.ex!.playerId) && w.season.year - a.from < ALUMNI_KEEP);
  for (const a of w.alumni) if (a.from <= w.season.year) { a.coach.age += w.season.year > a.from ? 1 : 0; (c.coachPool ??= []).push(a.coach); }
}
