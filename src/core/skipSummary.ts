// 日を飛ばしたあとのまとめ：進む前の控えと、進んだ後を比べて作る
import { describeChange, snapshotAbilities } from './abilityNews';
import { todayOf } from './draft';
import { overall } from './ratings';
import { standingsTable } from './season/standings';
import type { MonthMoney, World } from './season/types';

export interface SkipStart {
  year: number;
  date: string;
  record: { w: number; l: number; t: number };
  rank: number;
  balance: number;
  months: MonthMoney;
  fans: number;
  abilities: ReturnType<typeof snapshotAbilities>;
  /** 進む前のお知らせの数（増えた分が、その間の出来事） */
  news: number;
  offers: Set<unknown>;
}

const sumMonths = (w: World): MonthMoney => Object.values(w.season.months ?? {}).reduce((a, m) => ({ game: a.game + m.game, salary: a.salary + m.salary, other: a.other + m.other }), { game: 0, salary: 0, other: 0 });
const fansOfUser = (w: World) => { const f = w.fans?.[w.userTeamId]; return f ? f.core + f.light : 0; };
const table = (w: World) => standingsTable(w, 'first', w.teams.find((t) => t.id === w.userTeamId)!.league);

/** 進む前に呼ぶ */
export function startSkip(w: World): SkipStart {
  const { w: win, l, t } = w.season.standings.first[w.userTeamId];
  return {
    year: w.season.year, date: todayOf(w), record: { w: win, l, t }, rank: table(w).findIndex((r) => r.teamId === w.userTeamId) + 1,
    balance: w.finance?.balance ?? 0, months: sumMonths(w), fans: fansOfUser(w), abilities: snapshotAbilities(w),
    news: w.season.news.length, offers: new Set(w.trade?.offers ?? []),
  };
}

/** 進む前にはなかった、返事が必要な出来事があるか */
export function needsAnswer(w: World, s: SkipStart): boolean {
  return (w.trade?.offers ?? []).some((o) => !s.offers.has(o));
}

export interface SkipSummary {
  from: string;
  to: string;
  record: { w: number; l: number; t: number };
  rank: [number, number];
  /** 首位とのゲーム差 */
  gb: number;
  balance: [number, number];
  money: MonthMoney;
  fans: number;
  /** まだ返事をしていない打診の数（この間に届いたもの） */
  offers: number;
  /** 能力が変わった選手（総合の変化の大きい順） */
  ups: string[];
  downs: string[];
  /** そのほかの出来事（新しい順） */
  injuries: string[];
  moves: string[];
  others: string[];
}

/** 進んだ後に呼ぶ */
export function endSkip(w: World, s: SkipStart): SkipSummary {
  const st = w.season.standings.first[w.userTeamId];
  const rows = table(w);
  const at = rows.findIndex((r) => r.teamId === w.userTeamId);
  const m = sumMonths(w);
  const news = w.season.news.slice(0, Math.max(0, w.season.news.length - s.news)).filter((n) => !n.kind).map((n) => n.text);
  const changed = w.players.flatMap((p) => {
    const b = p.teamId === w.userTeamId ? s.abilities.get(p.id) : undefined;
    const c = b && describeChange(p, b);
    return c ? [{ ...c, size: Math.abs(overall(p) - b.ovr) }] : [];
  }).sort((a, b) => b.size - a.size);
  const injury = (t: string) => t.startsWith('【故障】') || t.includes('から復帰しました') || t.includes('の離脱で、');
  const move = (t: string) => /を一軍に登録し、/.test(t);
  return {
    from: s.date, to: todayOf(w),
    record: { w: st.w - s.record.w, l: st.l - s.record.l, t: st.t - s.record.t },
    rank: [s.rank, at + 1], gb: rows[at].gb,
    balance: [s.balance, w.finance?.balance ?? 0],
    money: { game: m.game - s.months.game, salary: m.salary - s.months.salary, other: m.other - s.months.other },
    fans: fansOfUser(w) - s.fans,
    offers: (w.trade?.offers ?? []).filter((o) => !s.offers.has(o)).length,
    ups: changed.filter((c) => c.up).map((c) => c.text), downs: changed.filter((c) => !c.up).map((c) => c.text),
    injuries: news.filter(injury), moves: news.filter(move), others: news.filter((t) => !injury(t) && !move(t)),
  };
}
