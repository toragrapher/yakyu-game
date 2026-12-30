// 日を飛ばしたあとのまとめ：進む前の控えと、進んだ後を比べて作る
import { describeChange, snapshotAbilities } from './abilityNews';
import { allstarLine } from './allstar';
import { todayOf } from './draft';
import { fullName } from './labels';
import { fanRows, type FanRow } from './fanLog';
import { moveForecast } from './gate';
import { waitingTalks } from './negotiation';
import { overall } from './ratings';
import { shownRank } from './season/divisions';
import type { FanLog, MonthMoney, Talk, World } from './season/types';

export interface SkipStart {
  year: number;
  date: string;
  record: { w: number; l: number; t: number };
  rank: number;
  balance: number;
  months: MonthMoney;
  fans: [number, number];
  fansBy: FanLog['by'];
  abilities: ReturnType<typeof snapshotAbilities>;
  /** 進む前のお知らせの数（増えた分が、その間の出来事） */
  news: number;
  offers: Set<unknown>;
  /** 進む前に、回答を待っていた交渉 */
  waiting: Set<number>;
  /** 進む前の、FAの動きの数 */
  faLog: number;
  freeLog: number;
}

const sumMonths = (w: World): MonthMoney => Object.values(w.season.months ?? {}).reduce((a, m) => ({ game: a.game + m.game, salary: a.salary + m.salary, other: a.other + m.other }), { game: 0, salary: 0, other: 0 });
const fansOfUser = (w: World): [number, number] => { const f = w.fans?.[w.userTeamId]; return f ? [f.core, f.light] : [0, 0]; };
/** 画面に出す順位表（地区制の年は、自球団の地区） */
const table = (w: World) => shownRank(w, w.userTeamId).rows;

/** 進む前に呼ぶ */
export function startSkip(w: World): SkipStart {
  const { w: win, l, t } = w.season.standings.first[w.userTeamId];
  return {
    year: w.season.year, date: todayOf(w), record: { w: win, l, t }, rank: table(w).findIndex((r) => r.teamId === w.userTeamId) + 1,
    balance: w.finance?.balance ?? 0, months: sumMonths(w), fans: fansOfUser(w), fansBy: structuredClone(w.season.fanLog?.by ?? {}), abilities: snapshotAbilities(w),
    news: w.season.news.length, offers: new Set(w.trade?.offers ?? []),
    waiting: new Set(waitingTalks(w).map((t) => t.playerId)), faLog: w.offseason?.fa?.log.length ?? 0, freeLog: w.tryout?.log?.length ?? 0,
  };
}

const TURN = /^【(覚醒|コーチ|指導|移籍|相談|引退|支配下|因縁|オールスター)】/;
const FEAT = /^【(記録|月間MVP)】/;

/** この間に届いた、交渉の回答 */
const newReplies = (w: World, s: SkipStart) => Object.values(w.talks ?? {}).filter((t) => s.waiting.has(t.playerId) && t.status !== 'waiting');

export interface SkipSummary {
  from: string;
  to: string;
  record: { w: number; l: number; t: number };
  rank: [number, number];
  /** 首位とのゲーム差 */
  gb: number;
  balance: [number, number];
  money: MonthMoney;
  /** ファンの人数（進む前と後の [コア層, ライト層]）と、増減の理由 */
  fans: { from: [number, number]; to: [number, number]; rows: FanRow[]; moveSoon: number };
  /** まだ返事をしていない打診の数（この間に届いたもの） */
  offers: number;
  /** 届いた交渉の回答 */
  replies: Talk[];
  /** 能力が変わった選手（総合の変化の大きい順） */
  ups: string[];
  downs: string[];
  /** そのほかの出来事（新しい順） */
  injuries: string[];
  /** FAと自由契約の動き（オフ） */
  fa: string[];
  moves: string[];
  /** 達成した記録 */
  feats: string[];
  /** 覚醒・前ぶれ・移籍の結果 */
  turns: string[];
  /** この間にあったオールスターでの、自球団の選手の成績 */
  allstar: string[];
  others: string[];
}

/** 自球団の選手の、オールスターでの成績（1人1行） */
function allstarNews(w: World, from: string): string[] {
  const games = (w.season.allstar?.games ?? []).filter((g) => g.date >= from && g.own?.length);
  if (!games.length) return [];
  return games[0].own!.map(({ id }) => {
    const p = w.players.find((x) => x.id === id);
    const lines = games.map((g, i) => { const x = g.own!.find((y) => y.id === id); return x ? `第${i + 1}戦 ${allstarLine(x)}${g.mvp.id === id ? '（MVP）' : ''}` : ''; }).filter(Boolean);
    return `${p ? fullName(p) : '?'}　${lines.join('／')}`;
  });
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
    return b && c?.big ? [{ ...c, size: Math.abs(overall(p) - b.ovr) }] : [];
  }).sort((a, b) => b.size - a.size);
  const injury = (t: string) => t.startsWith('【故障】') || t.includes('から復帰しました') || t.includes('の離脱で、');
  const move = (t: string) => /を一軍に登録し、|、一軍に戻しました/.test(t);
  return {
    from: s.date, to: todayOf(w),
    record: { w: st.w - s.record.w, l: st.l - s.record.l, t: st.t - s.record.t },
    rank: [s.rank, at + 1], gb: rows[at].gb,
    balance: [s.balance, w.finance?.balance ?? 0],
    money: { game: m.game - s.months.game, salary: m.salary - s.months.salary, other: m.other - s.months.other },
    fans: { from: s.fans, to: fansOfUser(w), rows: fanRows(w.season.fanLog, s.year === w.season.year ? s.fansBy : undefined), moveSoon: w.offseason ? 0 : moveForecast(w) },
    offers: (w.trade?.offers ?? []).filter((o) => !s.offers.has(o)).length,
    replies: newReplies(w, s),
    ups: changed.filter((c) => c.up).map((c) => c.text), downs: changed.filter((c) => !c.up).map((c) => c.text),
    injuries: news.filter(injury), moves: news.filter(move), others: news.filter((t) => !injury(t) && !move(t) && !FEAT.test(t) && !TURN.test(t) && !t.startsWith('【交渉】') && !t.startsWith('【FA】')),
    feats: news.filter((t) => FEAT.test(t)).map((t) => t.replace('【記録】', '')),
    turns: news.filter((t) => TURN.test(t)),
    allstar: allstarNews(w, s.date),
    fa: [...(w.offseason?.fa?.log.slice(s.faLog) ?? []), ...(w.tryout?.log?.slice(s.freeLog) ?? [])],
  };
}
