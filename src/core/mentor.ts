// ベテランの指導：月が替わったとき、ベテランが同じポジションの若手に、得意な能力を教えることがある（全球団）
import type { AbilityKey } from '../config/camp';
import { MENTOR, MENTOR_COACH } from '../config/mentor';
import { ABILITY_NAME, abilitiesOf } from './abilities';
import { describeChange } from './abilityNews';
import { fullName } from './labels';
import { overall } from './ratings';
import type { Rng } from './rng';
import type { World } from './season/types';
import type { Player } from './types';

const groupOf = (p: Player) => (p.mainPos === 'P' || p.mainPos === 'C' || p.mainPos === 'OF' ? p.mainPos : 'IF');
const keysOf = (p: Player): AbilityKey[] => (p.pitch ? ['velocity', 'control', 'breaking', 'stamina'] : ['contact', 'power', 'speed', 'defense']);
const capOf = (p: Player) => (p.pitchCap ?? p.batCap) as unknown as Record<string, number>;

export interface Lesson { vet: Player; young: Player; key: AbilityKey }
/** その球団で起こりうる指導の組み合わせ。若手が教わるのは、1年に1回まで */
export function lessonsOf(w: World, teamId: number): Lesson[] {
  const team = w.players.filter((p) => p.teamId === teamId && !p.retired && !p.foreign && !p.injury);
  const youngs = team.filter((p) => p.age <= MENTOR.young && p.lesson !== w.season.year);
  return team.filter((p) => p.age >= MENTOR.age).flatMap((vet) => {
    const v = abilitiesOf(vet);
    const keys = keysOf(vet).filter((k) => v[k] >= MENTOR.ability).sort((a, b) => v[b] - v[a]).slice(0, MENTOR.keys);
    return keys.flatMap((key) => youngs.filter((y) => groupOf(y) === groupOf(vet) && v[key] - abilitiesOf(y)[key] >= MENTOR.gap && abilitiesOf(y)[key] < capOf(y)[key]).map((young) => ({ vet, young, key })));
  });
}

const WORDS: Record<AbilityKey, string[]> = {
  velocity: ['腕を振る前に、まず下半身だ。それだけで球は変わる', '力むな。力を抜いた方が、球は走る'],
  control: ['的は小さく見ろ。捕手のミットの、さらに真ん中だ', '困ったら、いつでもここに投げられる球を1つ持て'],
  breaking: ['握りより、腕の振りだ。真っすぐと同じ顔で投げろ', '曲げようとするな。抜けば、勝手に曲がる'],
  stamina: ['全部を全力で投げるな。9回から逆算して考えろ', '走った分だけ、最後の1球が違ってくるぞ'],
  contact: ['来た球を追うな。自分の間合いで待て', '詰まってもいい。最後まで球を見ろ'],
  power: ['腕で振るな。軸で回れば、打球は伸びる', '迷って振るくらいなら、思い切って振ってこい'],
  speed: ['足の速さより、最初の一歩だ', '投手の癖を見ろ。走る前に勝負は決まっている'],
  defense: ['打つ前から動け。打球は待ってくれないぞ', '捕ることより、次に投げることを考えろ'],
};

/** 指導を行う。身に付いたら true */
export function teach(w: World, rng: Rng, { vet, young, key }: Lesson, date: string): boolean {
  const cur = abilitiesOf(young);
  const before = { ab: { ...cur }, ovr: overall(young) };
  const mine = young.teamId === w.userTeamId;
  const head = `【指導】${fullName(vet)}（${vet.age}歳）が、${fullName(young)}に${ABILITY_NAME[key]}を教えました`;
  young.lesson = w.season.year;
  if (!rng.chance(MENTOR.success)) {
    if (mine) w.season.news.unshift({ date, text: `${head}。まだ身に付いていないようです` });
    return false;
  }
  // ベテランより上にはならず、能力上限も超えない
  cur[key] = Math.max(cur[key], Math.min(cur[key] + rng.int(...MENTOR.gain), abilitiesOf(vet)[key], capOf(young)[key]));
  vet.taught = (vet.taught ?? 0) + 1;
  if (mine) {
    const words = rng.pick(WORDS[key]);
    const text = describeChange(young, before)?.text;
    w.season.news.unshift({ date, text: text ? `${head}。${text}` : head });
    (w.moments ??= []).push({ kind: 'mentor', playerId: young.id, date, title: 'ベテランの指導', lines: [text ?? fullName(young), `${fullName(vet)}（${vet.age}歳）から${ABILITY_NAME[key]}を教わりました`], say: `${fullName(vet)}「${words}」` });
  }
  return true;
}

/** 月が替わったとき（月ごとの成長の後に呼ぶ） */
export function monthlyMentor(w: World, rng: Rng, date: string): void {
  for (const t of w.teams) {
    if (!rng.chance(MENTOR.chance)) continue;
    const list = lessonsOf(w, t.id);
    if (list.length) teach(w, rng, rng.pick(list), date);
  }
}

/** 教えるのがうまかった選手：コーチの候補になるのに必要な実績が下がる量と、育成力の上乗せ */
export const mentorScore = (p: Player): number => (p.taught ?? 0) * MENTOR_COACH.score;
export const mentorSkill = (p: Player): number => Math.min(MENTOR_COACH.skillMax, (p.taught ?? 0) * MENTOR_COACH.skill);
