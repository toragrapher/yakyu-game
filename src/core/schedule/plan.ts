// 試合数の計算：1カードの試合数と交流戦から、1球団あたりの試合数と、3〜9月に入るかどうかを決める
import {
  DEFAULT_GAMES, FEW_PAIR_GAMES, INTERLEAGUE_PER, MAX_GAMES_PER_CARD, MAX_SLOTS, OPENING_MONTH, PAIR_MIN, PAIR_STEP, SEASON_END, SEASON_FIRST, type InterleaguePer,
} from '../../config/league';
import { ALLSTAR_FROM } from '../../config/festival';
import { DIVISION_EXTRA } from '../../config/postseason';
import { divisionSizes } from '../season/divisions';
import type { LeagueConfig } from '../types';

/** 交流戦の、相手1球団あたりの試合数（0・3・6）。前の版の設定（1球団あたりの目安）からも読み替える */
export function interleaguePer(cfg: LeagueConfig): InterleaguePer {
  if (cfg.interleague.mode === 'none') return 0;
  if (cfg.interleague.per != null) return cfg.interleague.per;
  if (cfg.interleague.games <= 0) return 0;
  return cfg.interleague.games / ((cfg.teamCounts[0] + cfg.teamCounts[1]) / 2) >= 4.5 ? 6 : 3;
}

/** 総当たりを1回するのに要る枠の数（奇数の球団数では、毎回1球団が休む） */
const roundsOf = (n: number) => (n % 2 ? n : n - 1);
const pairSlots = (n: number, pair: number) => (roundsOf(n) * pair) / MAX_GAMES_PER_CARD;

/** どの球団も同じ数（cards カード）だけ、同じリーグの相手とのカードを足すのに要る枠の数（rounds.ts の moreSlots と同じ数え方） */
export function moreSlotCount(n: number, cards: number): number {
  const rest = cards % (n - 1);
  return Math.floor(cards / (n - 1)) * roundsOf(n) + (n % 2 ? Math.min((rest / 2) * 3, rest ? n : 0) : rest);
}

/** 地区の相手と増やすのに要る枠（3球団の地区は毎回1球団が休むので、多く要る） */
function divisionSlots(n: number): number {
  const sizes = divisionSizes(n);
  return sizes.length < 2 ? 0 : Math.max(...sizes.map((s) => pairSlots(s, DIVISION_EXTRA.pair[s])));
}

export interface SeasonPlan {
  /** 1カードの最低の試合数（両リーグ同じ） */
  pair: number;
  per: InterleaguePer;
  /** 同じ地区の相手と、DIVISION_EXTRA の分だけ増やすか（リーグごと） */
  division: [boolean, boolean];
  /** 両リーグの試合数をそろえるために、同じリーグの相手と足すカードの数（1球団あたり。1カードは3試合） */
  more: [number, number];
  /** 1球団あたりの試合数（両リーグ同じ） */
  games: number;
  /** 使う枠の数（1枠は、火〜木か金〜日の3連戦） */
  slots: number;
}

/** 最低の試合数を決めたときの、1年の形。試合の少ないリーグに、多いリーグと同じ数になるまでカードを足す */
function planWith(cfg: LeagueConfig, pair: number, per: InterleaguePer, wild: boolean): SeasonPlan {
  const n = cfg.teamCounts;
  const can = n.map((x) => wild && divisionSizes(x).length > 1);
  const extra = DIVISION_EXTRA.games;
  const base = ([0, 1] as const).map((lg) => pair * (n[lg] - 1) + per * n[1 - lg] + (can[lg] ? extra : 0));
  let games = Math.max(...base);
  const cards = (lg: 0 | 1) => (games - base[lg]) / MAX_GAMES_PER_CARD;
  // 奇数の球団数では、足すカードの数は偶数でないとそろわない
  while (([0, 1] as const).some((lg) => (n[lg] * cards(lg)) % 2)) games += MAX_GAMES_PER_CARD;
  const more: [number, number] = [cards(0), cards(1)];
  const used = ([0, 1] as const).map((lg) => pairSlots(n[lg], pair) + (can[lg] ? divisionSlots(n[lg]) : 0) + moreSlotCount(n[lg], more[lg]));
  return { pair, per, division: [can[0], can[1]], more, games, slots: Math.max(...used) + (Math.max(...n) * per) / MAX_GAMES_PER_CARD };
}

/** 1カードの最低の試合数の選択肢。18試合から6試合きざみで、期間に入るものだけ。18試合が入らないときだけ、12試合と6試合 */
export function pairOptions(cfg: LeagueConfig, per = interleaguePer(cfg)): number[] {
  const fits = (g: number) => planWith(cfg, g, per, false).slots <= MAX_SLOTS;
  const out: number[] = [];
  for (let g = PAIR_MIN; fits(g); g += PAIR_STEP) out.push(g);
  return out.length ? out : FEW_PAIR_GAMES.filter(fits);
}

/** 1カードの最低の試合数：選んだ値（入らなければ、入る中でいちばん多い値）。選んでいなければ、年間の試合数が標準に近い値 */
export function pairGames(cfg: LeagueConfig, per = interleaguePer(cfg)): number {
  const list = pairOptions(cfg, per);
  const want = cfg.pair;
  if (want != null) return list.filter((g) => g <= want).at(-1) ?? list[0];
  const off = (g: number) => Math.abs(planWith(cfg, g, per, false).games - DEFAULT_GAMES);
  return list.reduce((a, b) => (off(b) < off(a) ? b : a));
}

export function seasonPlan(cfg: LeagueConfig): SeasonPlan {
  const per = interleaguePer(cfg);
  const pair = pairGames(cfg, per);
  if (cfg.postseason.format === 'wild') {
    const p = planWith(cfg, pair, per, true);
    if (p.slots <= MAX_SLOTS) return p;
  }
  return planWith(cfg, pair, per, false);
}

export const INTERLEAGUE_CHOICES = INTERLEAGUE_PER;

// ---------- 枠と日付 ----------
export const fmtDate = (d: Date) => d.toISOString().slice(0, 10);
const plus = (d: Date, n: number) => { const x = new Date(d); x.setUTCDate(x.getUTCDate() + n); return x; };

/** その年の3月の最終金曜日 */
export function openingDay(year: number): Date {
  const d = new Date(Date.UTC(year, OPENING_MONTH, 0)); // 3月31日
  while (d.getUTCDay() !== 5) d.setUTCDate(d.getUTCDate() - 1);
  return d;
}

/** 枠の番号から最初の日付（偶数＝金曜、奇数＝翌週の火曜） */
export function slotStart(open: Date, slot: number): Date {
  return plus(open, Math.floor((slot + 1) / 2) * 7 + (slot % 2 === 1 ? -3 : 0));
}

/** 開幕の日から9月末までに、3連戦を終えられる枠の番号（オールスターの週を除く） */
function slotsFrom(open: Date, year: number): { free: number[]; star: number } {
  const free: number[] = [];
  let star = -1;
  for (let i = 0; ; i++) {
    const start = slotStart(open, i);
    if (fmtDate(plus(start, MAX_GAMES_PER_CARD - 1)) > `${year}-${SEASON_END}`) break;
    if (star < 0 && i % 2 === 1 && fmtDate(start) >= `${year}-${ALLSTAR_FROM}`) star = i;
    else free.push(i);
  }
  return { free, star };
}

/**
 * 使う枠の数から、3連戦を始める日を決める。
 * 入りきらないときは開幕を1週間ずつ早め、余るときは火〜木の枠を均等に休みにして、9月下旬に終わるようにする
 */
export function layoutSlots(year: number, need: number): { starts: Date[]; allstar: [string, string] } {
  let open = openingDay(year);
  let { free, star } = slotsFrom(open, year);
  while (free.length < need) {
    open = plus(open, -7);
    if (fmtDate(open) < `${year}-${SEASON_FIRST}`) throw new Error(`${need}枠の日程は、3〜9月に入りません`);
    ({ free, star } = slotsFrom(open, year));
  }
  /** 並びから n 個を、均等に抜き出す（最初と最後は残す） */
  const drop = (list: number[], n: number): Set<number> => new Set(Array.from({ length: n }, (_, i) => list[Math.floor(((i + 0.5) * list.length) / n)]));
  const spare = free.length - need;
  const inner = free.slice(1, -1);
  const mid = inner.filter((i) => i % 2 === 1);
  let off = drop(mid, Math.min(spare, mid.length));
  if (spare > mid.length) off = new Set([...mid, ...drop(inner.filter((i) => i % 2 === 0), spare - mid.length)]);
  const first = slotStart(open, star);
  return { starts: free.filter((i) => !off.has(i)).map((i) => slotStart(open, i)), allstar: [fmtDate(first), fmtDate(plus(first, 1))] };
}

/** 開幕と最後の試合の日の目安 */
export function seasonDates(cfg: LeagueConfig, year: number): { from: string; to: string } {
  const { starts } = layoutSlots(year, seasonPlan(cfg).slots);
  return { from: fmtDate(starts[0]), to: fmtDate(plus(starts.at(-1)!, MAX_GAMES_PER_CARD - 1)) };
}
