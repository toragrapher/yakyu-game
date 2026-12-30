// 覚醒（前ぶれ → 次の月に覚醒）と、移籍による開花・不適応
import {
  ADAPT_BASE, ADAPT_BY, ADAPT_DAYS, ADAPT_FOREVER, ADAPT_MYPACE, ADAPT_SIZE, AWAKEN_ABILITY_MAX, AWAKEN_CHANCE, AWAKEN_GAIN_ONE, AWAKEN_GAIN_TWO,
  AWAKEN_GAP_YEARS, AWAKEN_MAX, AWAKEN_TWO, OMEN_BASE, OMEN_BY_AGE, OMEN_COACH, OMEN_PERF, OMEN_PLAY, PARK_ABILITY,
} from '../config/awakening';
import type { AbilityKey } from '../config/camp';
import type { CoachKind } from '../config/coach';
import { FARM_WEIGHT, FULL_IP_RELIEVER, FULL_IP_STARTER, FULL_PA } from '../config/growth';
import { ABILITY_NAME, abilitiesOf } from './abilities';
import { describeChange } from './abilityNews';
import { noteMove } from './career';
import { clubOf } from './clubs';
import { fullName } from './labels';
import { perfFactor } from './offseason/growth';
import { overall } from './ratings';
import type { Rng } from './rng';
import { daysBetween } from './season/dates';
import { seasonScale } from './season/scale';
import type { World } from './season/types';
import { coachFactor } from './training';
import { exchangeOmen, friendsOn } from './honors';
import { stageOmen } from './stage';
import type { Player, Stadium } from './types';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const keysOf = (p: Player): AbilityKey[] => (p.pitch ? ['velocity', 'control', 'breaking', 'stamina'] : ['contact', 'power', 'speed', 'defense']);
const capOf = (p: Player) => (p.pitchCap ?? p.batCap) as unknown as Record<string, number>;
const isActive = (p: Player) => p.teamId != null && !p.retired;

/** その選手を見ているコーチ（自球団だけ名前がある） */
function coachName(w: World, p: Player): string {
  const c = clubOf(w, p.teamId)?.coaches;
  const kinds: CoachKind[] = [...(p.level === 'farm' ? ['farm' as const] : []), p.pitch ? 'pitching' : p.mainPos === 'C' ? 'battery' : 'batting'];
  const x = kinds.map((k) => c?.[k]).find((v) => v?.name);
  return x ? `${x.name.split(' ')[0]}コーチ` : 'スタッフ';
}
const say = (w: World, p: Player, text: string) => `${coachName(w, p)}「${text}」`;

/** シーズンの今までの出場の割合（0〜1。二軍は半分で数える） */
function playShare(w: World, p: Player): number {
  const s = w.season;
  const done = Math.max(0.05, s.dayIndex / Math.max(1, s.schedule.days.length));
  const [f, m] = [s.stats.first[p.id], s.stats.farm[p.id]];
  const got = p.pitch
    ? ((f?.pitch.outs ?? 0) + FARM_WEIGHT * (m?.pitch.outs ?? 0)) / 3 / (p.role === 'SP' ? FULL_IP_STARTER : FULL_IP_RELIEVER)
    : ((f?.bat.pa ?? 0) + FARM_WEIGHT * (m?.bat.pa ?? 0)) / FULL_PA;
  return clamp((got * seasonScale(w)) / done, 0, 1);
}

/** 前ぶれの出やすさ（月が替わるたびに1回） */
export function omenChance(w: World, p: Player): number {
  const year = w.season.year;
  const past = p.awakes ?? [];
  if (past.length >= AWAKEN_MAX || past.some((y) => year - y < AWAKEN_GAP_YEARS) || p.injury) return 0;
  const age = OMEN_BY_AGE.find(([a]) => p.age <= a)![1];
  const play = OMEN_PLAY[0] + (OMEN_PLAY[1] - OMEN_PLAY[0]) * playShare(w, p);
  const perf = 1 + Math.max(0, perfFactor(w, p) - 1) * OMEN_PERF;
  const ks = keysOf(p);
  const coach = Math.max(0.3, 1 + (ks.reduce((a, k) => a + coachFactor(w, p, k), 0) / ks.length - 1) * OMEN_COACH);
  return OMEN_BASE * age * play * perf * coach * stageOmen(p) * exchangeOmen(w, p);
}

/** 覚醒させる：1〜2の能力と、その上限が大きく上がる */
export function awaken(w: World, rng: Rng, p: Player, date: string): void {
  const cur = abilitiesOf(p);
  const cap = capOf(p);
  const before = { ab: { ...cur }, ovr: overall(p) };
  const pool = rng.shuffle(keysOf(p).filter((k) => cur[k] < AWAKEN_ABILITY_MAX));
  const two = rng.chance(AWAKEN_TWO);
  for (const k of pool.slice(0, two ? 2 : 1)) {
    const g = rng.int(...(two ? AWAKEN_GAIN_TWO : AWAKEN_GAIN_ONE));
    cur[k] = Math.min(99, cur[k] + g);
    cap[k] = Math.min(99, Math.max(cap[k] + g, cur[k]));
  }
  delete p.omen;
  (p.awakes ??= []).push(w.season.year);
  noteMove(w, p, p.teamId!, '覚醒');
  const c = describeChange(p, before);
  if (!c) return;
  if (p.teamId === w.userTeamId) {
    const words = say(w, p, rng.pick(['別人のようだ。完全に何かをつかんだ', '練習で見せていたものが、ついに出た', 'もう止まらない。この先が楽しみだ']));
    w.season.news.unshift({ date, text: `【覚醒】${c.text}` });
    (w.moments ??= []).push({ kind: 'awake', playerId: p.id, date, title: '覚醒！', lines: [c.text], say: words });
  } else {
    const t = w.teams.find((x) => x.id === p.teamId)!;
    w.season.news.unshift({ date, text: `【覚醒】${t.shortName}の${fullName(p)}が、見違えるような動きを見せていると話題です` });
  }
}

const OMEN_WORDS = ['動きが変わってきた。何かをつかみかけている', '最近の練習は目の色が違う。ここで経験を積ませたい', 'あと少しで、殻を破りそうな気がする'];

// ---------- 移籍 ----------

/** 球場との相性：プラスは合う、マイナスは合わない、0はどちらでもない */
export function parkFit(p: Player, s: Stadium): -1 | 0 | 1 {
  // 本塁打の出やすさ：狭い・低い・テラスありほどプラス
  const open = (s.size === 'small' ? 1 : s.size === 'large' ? -1 : 0) + (s.fence === 'low' ? 0.5 : s.fence === 'high' ? -0.5 : 0) + (s.terrace ? 1 : 0);
  if (p.pitch) return open <= -1 ? 1 : open >= 1.5 ? -1 : 0;
  if (p.bat.power >= PARK_ABILITY && open >= 1) return 1;
  if (p.bat.power >= PARK_ABILITY && open <= -1) return -1;
  if (p.bat.speed >= PARK_ABILITY && s.turf === 'artificial' && p.bat.power < PARK_ABILITY) return 1;
  return 0;
}

/** その球団に来たときの、目に見える相性（出身地と球場。性格は出さない） */
export function fitNotes(w: World, p: Player, teamId: number): { good: boolean; text: string }[] {
  const t = w.teams.find((x) => x.id === teamId)!;
  const fit = parkFit(p, t.stadium);
  const friends = friendsOn(w, p, teamId);
  return [
    ...(friends.length ? [{ good: true, text: `${fullName(friends[0])}${friends.length > 1 ? `ほか${friends.length - 1}人` : ''}と交流がある` }] : []),
    ...(p.birthPref === t.homePref ? [{ good: true, text: '地元の出身' }] : []),
    ...(fit === 1 ? [{ good: true, text: '球場が合う' }] : fit === -1 ? [{ good: false, text: '球場が合わない' }] : []),
  ];
}

/** 開花・不適応の起きやすさ */
export function adaptChances(w: World, p: Player): [number, number] {
  const t = w.teams.find((x) => x.id === p.teamId)!;
  const out: [number, number] = [...ADAPT_BASE];
  const add = (k: keyof typeof ADAPT_BY) => { out[0] += ADAPT_BY[k][0]; out[1] += ADAPT_BY[k][1]; };
  const home = p.birthPref === t.homePref;
  if (home) add('local');
  if (p.personality === 'local') add(home ? 'localLover' : 'localAway');
  if (p.personality === 'loyal') add('loyal');
  if (p.personality === 'ambitious') add('ambitious');
  if (friendsOn(w, { ...p, teamId: null }, t.id).length) add('friend');
  if (p.fresh?.farm) add('wasFarm');
  if (p.foreign) add('foreign');
  const fit = parkFit(p, t.stadium);
  if (fit) add(fit > 0 ? 'parkGood' : 'parkBad');
  const f = p.personality === 'mypace' ? ADAPT_MYPACE : 1;
  return [clamp(out[0] * f, 0, 0.6), clamp(out[1] * f, 0, 0.6)];
}

/** 移籍したとき（transferPlayers などから呼ぶ）。前の球団での一時的な変化は元に戻す */
export function noteTransfer(p: Player, date: string, wasFarm: boolean): void {
  revertAdapt(p);
  delete p.omen;
  p.fresh = { date, ...(wasFarm ? { farm: true } : {}) };
}

/** 一時的な変化を元に戻す */
export function revertAdapt(p: Player): boolean {
  if (!p.adapt) return false;
  const cur = abilitiesOf(p);
  if (!p.adapt.forever) for (const [k, d] of Object.entries(p.adapt.d)) cur[k] = clamp(cur[k] - d, 1, 100);
  const temp = !p.adapt.forever;
  delete p.adapt;
  return temp;
}

function settleTransfer(w: World, rng: Rng, p: Player, date: string): void {
  const [bloom, misfit] = adaptChances(w, p);
  delete p.fresh;
  const r = rng.next();
  const kind = r < bloom ? 'bloom' : r < bloom + misfit ? 'misfit' : null;
  if (!kind) return;
  const cur = abilitiesOf(p);
  const cap = capOf(p);
  const before = { ab: { ...cur }, ovr: overall(p) };
  const forever = rng.chance(ADAPT_FOREVER);
  const d: Record<string, number> = {};
  for (const k of rng.shuffle(keysOf(p)).slice(0, 2)) {
    const next = clamp(cur[k] + rng.int(...ADAPT_SIZE) * (kind === 'bloom' ? 1 : -1), 1, 99);
    d[k] = next - cur[k];
    cur[k] = next;
    if (forever && kind === 'bloom') cap[k] = Math.max(cap[k], next);
  }
  p.adapt = { kind, y: w.season.year, d, ...(forever ? { forever: true } : {}) };
  const c = describeChange(p, before);
  if (!c || p.teamId !== w.userTeamId) return;
  const good = kind === 'bloom';
  const words = say(w, p, good ? rng.pick(['ここの水が合ったようだ。表情が明るい', '新しい環境が、いい刺激になっている']) : rng.pick(['まだ環境になじめていない。長い目で見てやりたい', '思うように体が動いていない。気持ちの問題もありそうだ']));
  w.season.news.unshift({ date, text: `【移籍】${good ? '新天地で開花' : '環境になじめず'}　${c.text}${forever ? '' : '（今季の間）'}` });
  (w.moments ??= []).push({ kind, playerId: p.id, date, title: good ? '新天地で開花' : '環境になじめない', lines: [c.text, forever ? 'この変化は、来年からも続きます。' : 'この変化は、今シーズンの間だけです。'], say: words });
}

// ---------- 進行 ----------

/** 月が替わったとき：前ぶれの出ていた選手の結果と、移籍した選手の結果、新しい前ぶれ（全球団） */
export function monthlyAwakening(w: World, rng: Rng, date: string): void {
  for (const p of w.players) {
    if (!isActive(p)) continue;
    if (p.fresh && daysBetween(p.fresh.date, date) >= ADAPT_DAYS) settleTransfer(w, rng, p, date);
    if (p.omen) {
      const focus = !!clubOf(w, p.teamId)?.focus?.includes(p.id);
      const ok = rng.chance(p.injury ? AWAKEN_CHANCE.hurt : (p.level === 'first' ? AWAKEN_CHANCE.first : AWAKEN_CHANCE.farm) + (focus ? AWAKEN_CHANCE.focus : 0));
      if (ok) awaken(w, rng, p, date);
      else {
        delete p.omen;
        if (p.teamId === w.userTeamId) w.season.news.unshift({ date, text: `【コーチ】${say(w, p, `${fullName(p)}は、まだ殻を破れなかった。焦らず見ていこう`)}` });
      }
      continue;
    }
    if (!rng.chance(omenChance(w, p))) continue;
    p.omen = { date, say: say(w, p, rng.pick(OMEN_WORDS)) };
    if (p.teamId === w.userTeamId) w.season.news.unshift({ date, text: `【コーチ】${fullName(p)}について、${p.omen.say}` });
  }
}

/** 年度を締めるとき：今季だけの開花・不適応を元に戻す（成長と引退の判定より前に呼ぶ） */
export function closeAdapt(w: World, date: string): void {
  for (const p of w.players) {
    const kind = p.adapt?.kind;
    if (revertAdapt(p) && p.teamId === w.userTeamId) w.season.news.unshift({ date, text: `【移籍】${fullName(p)}の${kind === 'bloom' ? '移籍1年目の勢いが落ち着き' : '調子が戻り'}、能力が元に戻りました` });
  }
}

/** 自球団で、前ぶれの出ている選手 */
export const omens = (w: World): Player[] => w.players.filter((p) => p.omen && p.teamId === w.userTeamId && !p.retired);
/** 今続いている開花・不適応の説明 */
export const adaptLabel = (p: Player): string => (p.adapt ? `${p.adapt.kind === 'bloom' ? '新天地で開花中' : '環境になじめていない'}（${Object.entries(p.adapt.d).map(([k, d]) => `${ABILITY_NAME[k as AbilityKey]}${d >= 0 ? '+' : '−'}${Math.abs(Math.round(d))}`).join('・')}${p.adapt.forever ? '' : '。今季だけ'}）` : '');
