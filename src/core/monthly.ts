// 月間MVP：月が替わるたびに、その月だけの成績でリーグごとに投手・野手を1人ずつ選ぶ
import { MONTHLY_ATTACHMENT, MONTHLY_MIN } from '../config/owner';
import { batOf, packBat, packPitch, pitchOf } from './career';
import { honor } from './honors';
import { fullName } from './labels';
import { valueScore } from './offseason/awards';
import { avg, era, ipLabel, rate3 } from './season/stats';
import type { MonthlyAward, PlayerSeason, World } from './season/types';
import type { Player } from './types';

type Pack = { b: number[]; p: number[] };
const pack = (s: PlayerSeason): Pack => ({ b: packBat(s.bat), p: packPitch(s.pitch) });
const minus = (a: number[], b: number[] | undefined) => a.map((v, i) => v - (b?.[i] ?? 0));

/** 月の成績を1行にする */
function lineOf(p: Player, s: PlayerSeason): string {
  if (p.pitch) return `${s.pitch.w}勝${s.pitch.l}敗${s.pitch.sv ? ` ${s.pitch.sv}S` : ''}${s.pitch.hld ? ` ${s.pitch.hld}H` : ''} 防御率${era(s.pitch).toFixed(2)}（${ipLabel(s.pitch.outs)}回）`;
  return `打率${rate3(avg(s.bat))} ${s.bat.hr}本 ${s.bat.rbi}打点${s.bat.sb ? ` ${s.bat.sb}盗塁` : ''}`;
}

/** 月が替わったとき（date は新しい月の最初の試合の日）。3月の数試合は4月に含める */
export function monthlyMvp(w: World, date: string): void {
  const month = Number(date.slice(5, 7)) - 1;
  if (month < 4) return;
  const base = w.season.monthBase ?? {};
  const byId = new Map(w.players.map((p) => [p.id, p]));
  const league = new Map(w.teams.map((t) => [t.id, t.league]));
  const best = new Map<string, { p: Player; s: PlayerSeason; v: number }>();
  const next: NonNullable<World['season']['monthBase']> = {};
  for (const [key, s] of Object.entries(w.season.stats.first)) {
    const id = Number(key);
    const now = pack(s);
    next[id] = now;
    const p = byId.get(id);
    if (!p || p.teamId == null || p.retired) continue;
    const m: PlayerSeason = { bat: batOf(minus(now.b, base[id]?.b)), pitch: pitchOf(minus(now.p, base[id]?.p)) };
    if (p.pitch ? m.pitch.outs / 3 < MONTHLY_MIN.ip : m.bat.pa < MONTHLY_MIN.pa) continue;
    const k = `${league.get(p.teamId)}:${p.pitch ? 'P' : 'B'}`;
    const v = valueScore(p, m);
    if (!best.has(k) || v > best.get(k)!.v) best.set(k, { p, s: m, v });
  }
  w.season.monthBase = next;
  const list: MonthlyAward[] = [];
  for (const lg of [0, 1] as const) for (const kind of ['B', 'P'] as const) {
    const x = best.get(`${lg}:${kind}`);
    if (!x) continue;
    const a: MonthlyAward = { month, league: lg, kind, playerId: x.p.id, name: fullName(x.p), teamId: x.p.teamId!, line: lineOf(x.p, x.s) };
    list.push(a);
    (x.p.mvps ??= []).push({ y: w.season.year, m: month });
    x.p.attachment = Math.min(100, x.p.attachment + MONTHLY_ATTACHMENT);
    const effect = honor(w, 'monthly', x.p, a.teamId, '月間MVP', `m${month}`);
    if (a.teamId !== w.userTeamId) continue;
    w.season.news.unshift({ date, text: `【月間MVP】${a.name}が${month}月の月間MVPに選ばれました（${a.line}）。${effect}` });
    (w.moments ??= []).push({ kind: 'mvp', playerId: a.playerId, date, title: `${month}月の月間MVP`, lines: [a.name, a.line, effect] });
  }
  (w.season.monthly ??= []).push(...list);
}
