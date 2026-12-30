// 総当たりの表から、3連戦の並び（枠）を組む。どの球団数でも、決まった数の枠に必ず収まる
import { DIVISION_EXTRA } from '../../config/postseason';
import { INTERLEAGUE_START_RATIO, MAX_GAMES_PER_CARD } from '../../config/league';
import type { Rng } from '../rng';
import type { SeasonPlan } from './plan';

export interface Card {
  a: number; // 球団ID（小さいほう）
  b: number;
  homeId: number;
  games: number;
  interleague: boolean;
}
export type Slot = Card[];

const card = (home: number, away: number, interleague: boolean): Card => ({ a: Math.min(home, away), b: Math.max(home, away), homeId: home, games: MAX_GAMES_PER_CARD, interleague });
const keyOf = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);

/** 総当たり1回分の組み合わせ（1枠に1球団1カード。奇数なら、毎回1球団が休む） */
function roundRobin(ids: readonly number[]): [number, number][][] {
  const list: (number | null)[] = ids.length % 2 ? [...ids, null] : [...ids];
  const out: [number, number][][] = [];
  for (let r = 0; r < list.length - 1; r++) {
    const round: [number, number][] = [];
    for (let i = 0; i < list.length / 2; i++) {
      const [x, y] = [list[i], list[list.length - 1 - i]];
      if (x != null && y != null) round.push([x, y]);
    }
    out.push(round);
    list.splice(1, 0, list.pop()!);
  }
  return out;
}

/** b を a の並びの中に、均等にはさむ */
function weave<T>(a: T[], b: T[]): T[] {
  const out = [...a.map((x, i) => ({ x, at: (i + 0.5) / a.length })), ...b.map((x, i) => ({ x, at: (i + 0.5) / b.length }))];
  return out.sort((p, q) => p.at - q.at).map((o) => o.x);
}

/** 同じ相手とのカードが続くことの重さ（遠征が長いことより、ずっと重い） */
const REPEAT = 50;

/** 並びの悪さ：同じ相手とのカードが続く所と、ホームかビジターが4カード以上続く所 */
function badness(slots: Slot[]): number {
  const last = new Map<number, number>();
  const run = new Map<number, number>();
  let bad = 0;
  for (const s of slots) for (const c of s) {
    if (last.get(c.a) === c.b) bad += REPEAT;
    if (last.get(c.b) === c.a) bad += REPEAT;
    last.set(c.a, c.b);
    last.set(c.b, c.a);
    for (const t of [c.a, c.b]) {
      const r = run.get(t) ?? 0;
      const next = c.homeId === t ? Math.max(1, r + 1) : Math.min(-1, r - 1);
      if (Math.abs(next) >= 4) bad++;
      run.set(t, next);
    }
  }
  return bad;
}

/** 近くの枠どうしを入れ替えて、並びをよくする */
function smooth(rng: Rng, slots: Slot[]): Slot[] {
  let now = badness(slots);
  // 同じ相手が続く所が残っている間は、長く探す
  for (let t = 0; (t < 1500 && now > 0) || (t < 20000 && now >= REPEAT); t++) {
    const i = rng.int(0, slots.length - 1);
    const j = t % 5 === 4 ? rng.int(0, slots.length - 1) : Math.max(0, Math.min(slots.length - 1, i + rng.int(-6, 6)));
    if (i === j) continue;
    [slots[i], slots[j]] = [slots[j], slots[i]];
    const next = badness(slots);
    if (next <= now) now = next;
    else [slots[i], slots[j]] = [slots[j], slots[i]];
  }
  return slots;
}

/** どの球団も同じ数だけ、同じリーグの相手とのカードを足す。ホームとビジターの数もそろえる */
export function moreSlots(rng: Rng, ids: number[], cards: number, start: Map<number, number>): Slot[] {
  const n = ids.length;
  const list = rng.shuffle(ids);
  const rounds: [number, number][][] = [];
  for (let c = 0; c < Math.floor(cards / (n - 1)); c++) rounds.push(...rng.shuffle(roundRobin(rng.shuffle(ids))));
  const rest = cards % (n - 1);
  if (rest && n % 2 === 0) rounds.push(...rng.shuffle(roundRobin(list)).slice(0, rest));
  else if (rest) {
    // 奇数の球団数：輪に並べて「s個先の相手」と当たると、どの球団も2カードずつになる
    const steps = rng.shuffle(Array.from({ length: (n - 1) / 2 }, (_, i) => i + 1)).slice(0, rest / 2);
    if (steps.length * 3 <= n) for (const s of steps) rounds.push(...threeRounds(list, s));
    else {
      const want = new Set(steps.flatMap((s) => list.map((x, i) => keyOf(x, list[(i + s) % n]))));
      rounds.push(...roundRobin(list).map((r) => r.filter(([x, y]) => want.has(keyOf(x, y)))));
    }
  }
  const slots = rounds.map((r) => r.map(([x, y]) => (rng.chance(0.5) ? card(x, y, false) : card(y, x, false))));
  evenHomes(slots.flat(), start);
  return slots;
}

/** 輪の「s個先の相手」との全部のカードを、3枠に分ける（1枠に1球団1カード） */
function threeRounds(list: number[], s: number): [number, number][][] {
  const n = list.length;
  const out: [number, number][][] = [[], [], []];
  const seen = new Set<number>();
  for (let from = 0; from < n; from++) {
    if (seen.has(from)) continue;
    const loop: number[] = [];
    for (let i = from; !seen.has(i); i = (i + s) % n) { seen.add(i); loop.push(i); }
    // 交互に2枠へ入れ、奇数の輪の最後の1つだけ3枠目へ
    loop.forEach((i, k) => out[loop.length % 2 && k === loop.length - 1 ? 2 : k % 2].push([list[i], list[(i + s) % n]]));
  }
  return out;
}

/** 球団ごとの「ホームのカード − ビジターのカード」 */
function homeSurplus(cards: Card[]): Map<number, number> {
  const out = new Map<number, number>();
  for (const c of cards) for (const t of [c.a, c.b]) out.set(t, (out.get(t) ?? 0) + (c.homeId === t ? 1 : -1));
  return out;
}

/** 足したカードのホームの数を、球団どうしでそろえる：ホームの多い球団から少ない球団へ、カードをたどって向きを裏返す。start は、交流戦での片寄り */
function evenHomes(cards: Card[], start: Map<number, number>): void {
  const plus = homeSurplus(cards);
  for (const [t, v] of start) if (plus.has(t)) plus.set(t, plus.get(t)! + v);
  for (let guard = 0; guard < 500; guard++) {
    const from = [...plus].sort(([, v], [, u]) => Math.abs(u) - Math.abs(v))[0]?.[0];
    if (from == null || Math.abs(plus.get(from)!) < 2) return;
    // 多すぎる球団は自分がホームのカードを、少なすぎる球団は相手がホームのカードをたどる
    const many = plus.get(from)! > 0;
    const via = new Map<number, { c: Card; t: number }>();
    const queue = [from];
    let goal: number | null = null;
    while (queue.length && goal == null) {
      const t = queue.shift()!;
      for (const c of cards) {
        if ((c.a !== t && c.b !== t) || (c.homeId === t) !== many) continue;
        const o = c.a === t ? c.b : c.a;
        if (via.has(o) || o === from) continue;
        via.set(o, { c, t });
        if ((plus.get(from)! - plus.get(o)!) * (many ? 1 : -1) > 2) { goal = o; break; }
        queue.push(o);
      }
    }
    if (goal == null) return;
    for (let o = goal; o !== from;) { const { c, t } = via.get(o)!; c.homeId = many ? o : t; o = t; }
    plus.set(from, plus.get(from)! + (many ? -2 : 2));
    plus.set(goal, plus.get(goal)! + (many ? 2 : -2));
  }
}

/** 1つのリーグの分。最低の分は6試合きざみなので、どの相手ともホームとビジターが同じ数になる。start は、交流戦でのホームの片寄り */
export function leagueSlots(rng: Rng, ids: number[], plan: SeasonPlan, league: 0 | 1, year: number, start: Map<number, number>, divisions?: Record<number, number>): Slot[] {
  const first = new Map<string, number>();
  const base: Slot[] = [];
  for (let c = 0; c < plan.pair / MAX_GAMES_PER_CARD; c++) {
    for (const round of rng.shuffle(roundRobin(rng.shuffle(ids)))) base.push(round.map(([x, y]) => {
      const k = keyOf(x, y);
      if (!first.has(k)) first.set(k, rng.chance(0.5) ? x : y);
      const h = c % 2 === 0 ? first.get(k)! : first.get(k)! === x ? y : x;
      return card(h, h === x ? y : x, false);
    }));
  }
  const more = moreSlots(rng, ids, plan.more[league], start);
  if (plan.division[league] && divisions) more.push(...divisionRounds(rng, ids, year, divisions));
  return smooth(rng, more.length ? weave(base, rng.shuffle(more)) : base);
}

/** 地区制の年：同じ地区の相手とのカードを足す */
function divisionRounds(rng: Rng, ids: number[], year: number, divisions: Record<number, number>): Slot[] {
  const more: Slot[] = [];
  for (const d of new Set(ids.map((t) => divisions[t]))) {
    const mine = ids.filter((t) => divisions[t] === d);
    const cards = DIVISION_EXTRA.pair[mine.length] / MAX_GAMES_PER_CARD;
    const rounds: Slot[] = [];
    // 奇数回のときは、a→b→c→a と回して、ホームの数をそろえる（向きは毎年入れ替える）
    const odd = (x: number, y: number) => {
      const [i, j] = [mine.indexOf(x), mine.indexOf(y)];
      const step = ((j - i + mine.length) % mine.length) * 2;
      return (step === mine.length ? i < j : step < mine.length) === (year % 2 === 0);
    };
    for (let c = 0; c < cards; c++) for (const round of rng.shuffle(roundRobin(rng.shuffle(mine)))) rounds.push(round.map(([x, y]) => {
      const h = odd(x, y) === (c % 2 === 0) ? x : y;
      return card(h, h === x ? y : x, false);
    }));
    rng.shuffle(rounds).forEach((r, i) => (more[i] ??= []).push(...r));
  }
  return more;
}

/** 交流戦：全部の相手と1カードずつ。片方の球場だけのときは、ホームとビジターを毎年入れ替える */
export function interleagueSlots(rng: Rng, league0: number[], league1: number[], per: number, year: number): Slot[] {
  const flip = league0.length < league1.length;
  const [big, small] = flip ? [league1, league0] : [league0, league1];
  const n = big.length;
  const out: Slot[] = [];
  for (let c = 0; c < per / MAX_GAMES_PER_CARD; c++) {
    const rounds = Array.from({ length: n }, (_, s) => small.map((v, j) => {
      const u = big[(j + s) % n];
      return (((j + s) % n) + j + year + c) % 2 === 0 ? card(u, v, true) : card(v, u, true);
    }));
    out.push(...rng.shuffle(rounds));
  }
  return smooth(rng, out);
}

/** 両リーグと交流戦を、1つの並びにまとめる */
export function seasonSlots(rng: Rng, leagues: [number[], number[]], plan: SeasonPlan, mode: 'period' | 'spread' | 'none', year: number, divisions?: Record<number, number>): Slot[] {
  const inter = plan.per ? interleagueSlots(rng, leagues[0], leagues[1], plan.per, year) : [];
  const start = homeSurplus(inter.flat());
  const each = ([0, 1] as const).map((lg) => leagueSlots(rng, leagues[lg], plan, lg, year, start, divisions));
  const len = Math.max(each[0].length, each[1].length);
  const intra: Slot[] = Array.from({ length: len }, () => []);
  // 枠の少ないリーグは、休みを均等にはさむ
  for (const list of each) list.forEach((s, i) => intra[Math.floor(((i + 0.5) * len) / list.length)].push(...s));
  if (mode !== 'spread') {
    const at = Math.round(len * INTERLEAGUE_START_RATIO);
    return [...intra.slice(0, at), ...inter, ...intra.slice(at)];
  }
  return weave(intra, inter);
}
