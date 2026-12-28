// 年度別・通算の成績、記録の達成、歴代の記録、殿堂
import {
  FEATS_KEPT, FOREIGN_PAST_MAX, GAME_RECORD_MIN, HALL_CLUB_YEARS, HALL_PER_CLUB_YEAR, HALL_PER_TITLE, HALL_UNIT, MILESTONES, PAST_AVG, PAST_CLOSER_YEARS,
  PAST_ERA_RP, PAST_ERA_SP, PAST_HOLD, PAST_HR, PAST_IP_RP, PAST_IP_SP, PAST_PA, PAST_SAVE, PAST_SB, RECORD_TOP, type MilestoneDef,
} from '../config/career';
import { QUALIFY_IP_PER_GAME, QUALIFY_PA_PER_GAME } from '../config/league';
import { gapFromCap } from './generate/player';
import { honor } from './honors';
import { fullName } from './labels';
import { ensureNumbers } from './numbers';
import { overall } from './ratings';
import { Rng } from './rng';
import { avg, emptyBat, emptyPitch, era, ops } from './season/stats';
import type { Award, BatTotals, PitchTotals, PlayerSeason, RecordBook, RecordEntry, World } from './season/types';
import type { GameResult } from './sim/types';
import type { Player, YearLine } from './types';

/** 年度別成績の数字の並び順（セーブに残る。変えるときは変換が必要） */
const BAT_KEYS = ['g', 'pa', 'ab', 'h', 'd', 't', 'hr', 'rbi', 'r', 'bb', 'hbp', 'k', 'sb', 'cs', 'sh', 'sf', 'gidp'] as const satisfies readonly (keyof BatTotals)[];
const PITCH_KEYS = ['g', 'gs', 'w', 'l', 'sv', 'hld', 'rw', 'outs', 'bf', 'h', 'hr', 'bb', 'hbp', 'k', 'r', 'er', 'pitches'] as const satisfies readonly (keyof PitchTotals)[];

export const packBat = (b: BatTotals) => BAT_KEYS.map((k) => b[k]);
export const packPitch = (p: PitchTotals) => PITCH_KEYS.map((k) => p[k] ?? 0);
export const batOf = (a: number[] | undefined): BatTotals => { const o = emptyBat(); a?.forEach((v, i) => { o[BAT_KEYS[i]] = v; }); return o; };
export const pitchOf = (a: number[] | undefined): PitchTotals => { const o = emptyPitch(); a?.forEach((v, i) => { o[PITCH_KEYS[i]] = v; }); return o; };
const addTo = (to: number[], a: number[] | undefined) => { a?.forEach((v, i) => { to[i] += v; }); };

/** 今の年度の成績が、もう年度別成績に入っているか */
const closed = (w: World) => !!w.offseason && !w.offseason.firstYear && w.offseason.year === w.season.year;

/** 通算の成績（推定の分と、今シーズンの分も含む）。team を渡せば、その球団にいた年だけ（推定の分は含まない） */
export function careerOf(w: World, p: Player, team?: number): PlayerSeason {
  const b = new Array<number>(BAT_KEYS.length).fill(0);
  const q = new Array<number>(PITCH_KEYS.length).fill(0);
  if (team == null) { addTo(b, p.past?.b); addTo(q, p.past?.p); }
  for (const y of p.years ?? []) if (team == null || y.t === team) { addTo(b, y.b); addTo(q, y.p); }
  const s = closed(w) ? undefined : w.season.stats.first[p.id];
  if (s && (team == null || p.teamId === team)) { addTo(b, packBat(s.bat)); addTo(q, packPitch(s.pitch)); }
  return { bat: batOf(b), pitch: pitchOf(q) };
}

// ---- 記録を取り始める前の成績の推定 ----

const lerp = (t: readonly [number, number][], x: number): number => {
  if (x <= t[0][0]) return t[0][1] * Math.max(0, 1 - (t[0][0] - x) / 10);
  for (let i = 1; i < t.length; i++) if (x <= t[i][0]) return t[i - 1][1] + ((t[i][1] - t[i - 1][1]) * (x - t[i - 1][0])) / (t[i][0] - t[i - 1][0]);
  return t[t.length - 1][1];
};

/** これまでの通算を、今の能力と年齢の変わり方から推定する（同じ選手なら必ず同じ結果。ゲーム本体の乱数は使わない） */
export function estimatePast(w: World, p: Player, n: number): Player['past'] {
  const rng = new Rng((w.seed ^ Math.imul(p.id, 2654435761) ^ 0x6ca3) >>> 0);
  const b = emptyBat();
  const q = emptyPitch();
  const now = overall(p);
  const gap = gapFromCap(p.age, p.growthType);
  for (let k = 1; k <= n; k++) {
    // その年の力：ピークに近いほど今より高く、若いほど低い
    const d = Math.max(-40, Math.min(15, gap - gapFromCap(p.age - k, p.growthType)));
    const ovr = Math.min(86, now + d);
    const luck = 0.7 + rng.next() * 0.5;
    if (p.pitch) {
      const closer = p.role === 'CL' && rng.chance(PAST_CLOSER_YEARS);
      const sp = p.role === 'SP';
      const ip = lerp(sp ? PAST_IP_SP : PAST_IP_RP, ovr) * luck;
      if (ip < 1) continue;
      const g = Math.max(1, Math.round(sp ? ip / 6.2 : ip * 0.88));
      const er = (ip * lerp(sp ? PAST_ERA_SP : PAST_ERA_RP, ovr)) / 9;
      q.g += g; q.outs += Math.round(ip * 3);
      if (sp) q.gs += g;
      const good = (ovr - 65) / 100;
      const win = Math.round(ip * (sp ? 0.059 + good * 0.05 : 0.043));
      q.w += win; q.l += Math.round(ip * (sp ? 0.06 - good * 0.08 : 0.043));
      if (!sp) { q.rw += win; if (closer) q.sv += Math.round(g * PAST_SAVE); else q.hld += Math.round(g * lerp(PAST_HOLD, ovr)); }
      q.er += Math.round(er); q.r += Math.round(er * 1.08);
      const h = Math.round(ip * (1.02 - good * 0.8));
      const bb = Math.round(ip * (0.27 - good * 0.3));
      q.h += h; q.bb += bb; q.hr += Math.round(ip * (0.095 - good * 0.1)); q.hbp += Math.round(ip * 0.03);
      q.k += Math.round(ip * (0.84 + good));
      q.bf += Math.round(ip * 3) + h + bb; q.pitches += Math.round(ip * 16);
    } else {
      const pa = Math.round(lerp(PAST_PA, ovr) * luck);
      if (pa < 1) continue;
      const rate = (t: readonly [number, number][], v: number) => lerp(t, Math.max(40, v + d)) * (0.85 + rng.next() * 0.3);
      const bb = Math.round(pa * 0.063);
      const hbp = Math.round(pa * 0.008);
      const sf = Math.round(pa * 0.004);
      const ab = pa - bb - hbp - sf;
      const h = Math.round(ab * lerp(PAST_AVG, Math.max(45, p.bat.contact + d)) * (0.94 + rng.next() * 0.12));
      const hr = Math.min(h, Math.round(pa * rate(PAST_HR, p.bat.power)));
      b.g += Math.min(143, Math.ceil(pa / 4)); b.pa += pa; b.ab += ab; b.h += h; b.hr += hr; b.bb += bb; b.hbp += hbp; b.sf += sf;
      const left = h - hr;
      const two = Math.min(left, Math.round(pa * 0.035));
      b.d += two; b.t += Math.min(left - two, Math.round(pa * 0.0045));
      b.rbi += Math.round(pa * 0.063 + hr * 1.75); b.r += Math.round(pa * 0.075 + hr); b.k += Math.round(pa * 0.2);
      const sb = Math.round(pa * rate(PAST_SB, p.bat.speed));
      b.sb += sb; b.cs += Math.round(sb * 0.4); b.gidp += Math.round(pa * 0.018);
    }
  }
  if (!b.pa && !q.outs) return undefined;
  return { n, ...(b.pa ? { b: packBat(b) } : {}), ...(q.outs ? { p: packPitch(q) } : {}) };
}

/** まだ推定していないベテランに、これまでの通算を付ける。initial は記録を取り始めるとき（助っ人の過去も付ける） */
function fillPast(w: World, book: RecordBook, initial: boolean): void {
  // 年度を締めた後は、プロ年数に終わったばかりの年が入っているので除く
  const off = closed(w) ? 1 : 0;
  for (const p of w.players) {
    if (p.id < book.seen || p.retired) continue;
    let n = p.proYears - (initial ? off : 0);
    if (p.foreign) n = initial ? Math.min(n, Math.abs(Math.imul(p.id, 48271)) % (FOREIGN_PAST_MAX + 1)) : 0;
    if (n <= 0) continue;
    const past = estimatePast(w, p, n);
    if (past) p.past = past;
  }
  book.seen = w.nextPlayerId;
}

/** 記録を取り始める（新しい世界と、記録ができる前のセーブ）。何度呼んでもよい */
export function initCareer(w: World): void {
  if (!w.records) {
    w.records = { from: w.season.year, seen: 0, season: {}, career: {}, clubSeason: {}, clubCareer: {}, game: {}, feats: [], hall: [], pending: [] };
    fillPast(w, w.records, true);
    // 年度を締めた後のセーブなら、終わったばかりの年の成績も残す
    if (closed(w)) closeCareerYear(w, w.offseason!.awards);
  }
  ensureNumbers(w);
}

/** 途中で加わったベテラン（合同トライアウトなど）にも、これまでの通算を付ける。開幕のときに呼ぶ */
export function careerOpening(w: World): void {
  if (w.records) fillPast(w, w.records, false);
  ensureNumbers(w);
}

/** 入団・移籍を歩みに残す */
export function noteMove(w: World, p: Player, team: number, how: string): void {
  (p.moves ??= []).push({ y: w.season.year, t: team, how });
}

/** これまでに所属した球団（古い順。続けて同じ球団なら1つにまとめる）。最後が、今か直前の球団。記録がなければ空 */
export function clubsOf(p: Player): number[] {
  const first = p.moves?.[0]?.y ?? Infinity;
  const list = [p.draftTeamId, ...(p.years ?? []).filter((y) => y.y < first).map((y) => y.t), ...(p.moves ?? []).map((m) => m.t), p.noTeam];
  return list.filter((t): t is number => t != null).filter((t, i, a) => t !== a[i - 1]);
}

// ---- 試合の後：節目と1試合の記録 ----

const total = (p: Player, kind: 'bat' | 'pitch', i: number) => {
  let v = (kind === 'bat' ? p.past?.b : p.past?.p)?.[i] ?? 0;
  for (const y of p.years ?? []) v += (kind === 'bat' ? y.b : y.p)?.[i] ?? 0;
  return v;
};
const INDEX = new Map(MILESTONES.map((m) => [m, (m.kind === 'bat' ? BAT_KEYS as readonly string[] : PITCH_KEYS as readonly string[]).indexOf(m.key)]));
const BAT_MS = MILESTONES.filter((m) => m.kind === 'bat');
const PITCH_MS = MILESTONES.filter((m) => m.kind === 'pitch');
const phrase = (m: MilestoneDef, at: number) => `通算${at.toLocaleString()}${m.label}`;

/** 一軍の試合の成績を足した後に呼ぶ。自球団の選手が達成した記録の文を返す（お知らせにも出す） */
export function checkFeats(w: World, r: GameResult, date: string, players: Map<number, Player>): string[] {
  const book = w.records;
  if (!book) return [];
  const ids = [r.awayId, r.homeId];
  const short = (id: number) => w.teams.find((t) => t.id === id)!.shortName;
  const mine: string[] = [];
  /** effect は、記録の効果（能力の伸びとファン）。自球団の分だけ文に付ける */
  const say = (teamId: number, text: string, big: boolean, effect = '') => {
    const own = teamId === w.userTeamId;
    const more = own && effect ? `（${effect}）` : '';
    if (own) { mine.push(text + more); book.feats.unshift({ date, text }); }
    if (own || big) w.season.news.unshift({ date, text: `【記録】${own ? '' : `${short(teamId)}の`}${text}${more}` });
  };
  const milestone = (m: MilestoneDef, p: Player, season: number, today: number, teamId: number) => {
    if (today <= 0) return;
    const after = total(p, m.kind, INDEX.get(m)!) + season;
    for (const at of m.at) if (after >= at && after - today < at) say(teamId, `${fullName(p)}が${phrase(m, at)}を達成しました`, at >= m.big, honor(w, at >= m.big ? 'big' : 'milestone', p, teamId, m.key, `${m.key}${at}`));
  };
  for (const s of [0, 1] as const) {
    const team = ids[s];
    for (const l of r.batting[s]) {
      const p = players.get(l.playerId);
      const st = w.season.stats.first[l.playerId];
      if (!p || !st) continue;
      for (const m of BAT_MS) milestone(m, p, st.bat[m.key as keyof BatTotals], m.key === 'g' ? 1 : l[m.key as 'h'], team);
      if (l.d > 0 && l.t > 0 && l.hr > 0 && l.h - l.d - l.t - l.hr > 0) say(team, `${fullName(p)}がサイクル安打を達成しました`, true, honor(w, 'feat', p, team, 'cycle', date));
    }
    for (const l of r.pitching[s]) {
      const p = players.get(l.playerId);
      const st = w.season.stats.first[l.playerId];
      if (!p || !st) continue;
      const today: Record<string, number> = { g: 1, w: l.decision === 'W' ? 1 : 0, sv: l.decision === 'S' ? 1 : 0, hld: l.decision === 'H' ? 1 : 0, k: l.k };
      for (const m of PITCH_MS) milestone(m, p, st.pitch[m.key as keyof PitchTotals], today[m.key], team);
    }
    // 無安打の試合（9回以上を抑えたときだけ）
    if (r.hits[1 - s] === 0 && r.pitching[s].reduce((a, l) => a + l.outs, 0) >= 27) {
      const [a] = r.pitching[s];
      const p = players.get(a.playerId);
      if (r.pitching[s].length > 1) say(team, `投手陣が、継投で無安打に抑えました`, true, honor(w, 'feat', null, team, 'nohit'));
      else if (p) say(team, `${fullName(p)}が${r.score[1 - s] > 0 ? '無安打の完投' : a.bf === a.outs ? '完全試合' : 'ノーヒットノーラン'}を達成しました`, true, honor(w, 'feat', p, team, 'nohit', date));
    }
    if (team === w.userTeamId) gameRecords(w, book, r, s, date, players, say);
  }
  book.feats.length = Math.min(book.feats.length, FEATS_KEPT);
  return mine;
}

export const GAME_RECORDS: readonly [key: keyof typeof GAME_RECORD_MIN, label: string, unit: string][] = [
  ['runs', 'チームの1試合得点', '点'], ['hits', 'チームの1試合安打', '本'], ['h', '個人の1試合安打', '本'],
  ['hr', '個人の1試合本塁打', '本'], ['rbi', '個人の1試合打点', '打点'], ['k', '投手の1試合奪三振', '個'],
];

function gameRecords(w: World, book: RecordBook, r: GameResult, s: 0 | 1, date: string, players: Map<number, Player>, say: (t: number, text: string, big: boolean, effect?: string) => void): void {
  const nm = (id: number) => { const p = players.get(id); return p ? fullName(p) : ''; };
  const top = <T extends { playerId: number }>(xs: T[], f: (x: T) => number) => xs.reduce((a, x) => (f(x) > a.v ? { v: f(x), name: nm(x.playerId) } : a), { v: 0, name: '' });
  const got = {
    runs: { v: r.score[s], name: '' }, hits: { v: r.hits[s], name: '' }, h: top(r.batting[s], (x) => x.h), hr: top(r.batting[s], (x) => x.hr),
    rbi: top(r.batting[s], (x) => x.rbi), k: top(r.pitching[s], (x) => x.k),
  };
  for (const [key, label, unit] of GAME_RECORDS) {
    const old = book.game[key];
    const g = got[key];
    if (g.v <= Math.max(GAME_RECORD_MIN[key], old?.v ?? 0)) continue;
    book.game[key] = { v: g.v, name: g.name, date, opp: s === 0 ? r.homeId : r.awayId };
    // 最初の1回は、比べる記録がまだないので知らせない
    if (old) say(w.userTeamId, `${g.name ? `${g.name}が` : ''}${label}の球団新記録（${g.v}${unit}）を作りました`, false, honor(w, 'club', null, w.userTeamId, key));
  }
}

/** もうすぐ節目を迎える自球団の選手（残りの少ない順） */
export function nearMilestones(w: World): { player: Player; text: string }[] {
  if (w.season.finished) return [];
  const out: { player: Player; text: string; r: number }[] = [];
  for (const p of w.players) {
    if (p.teamId !== w.userTeamId || p.retired) continue;
    const c = careerOf(w, p);
    for (const m of p.pitch ? PITCH_MS : BAT_MS) {
      const v = m.kind === 'bat' ? c.bat[m.key as keyof BatTotals] : c.pitch[m.key as keyof PitchTotals];
      const at = m.at.find((x) => x > v);
      if (at != null && at - v <= m.near) out.push({ player: p, text: `${phrase(m, at)}まで あと${at - v}`, r: (at - v) / m.near - at / m.big });
    }
  }
  return out.sort((a, b) => a.r - b.r);
}

// ---- 年度を締める ----

/** 記録の一覧に出す部門。rate は規定に届いた人だけ、low は低いほどよい */
export interface RecordKind { key: string; label: string; kind: 'bat' | 'pitch'; rate?: boolean; low?: boolean; value: (s: PlayerSeason) => number }
export const RECORD_KINDS: readonly RecordKind[] = [
  { key: 'avg', label: '打率', kind: 'bat', rate: true, value: (s) => avg(s.bat) },
  { key: 'h', label: '安打', kind: 'bat', value: (s) => s.bat.h },
  { key: 'hr', label: '本塁打', kind: 'bat', value: (s) => s.bat.hr },
  { key: 'rbi', label: '打点', kind: 'bat', value: (s) => s.bat.rbi },
  { key: 'sb', label: '盗塁', kind: 'bat', value: (s) => s.bat.sb },
  { key: 'ops', label: 'OPS', kind: 'bat', rate: true, value: (s) => ops(s.bat) },
  { key: 'era', label: '防御率', kind: 'pitch', rate: true, low: true, value: (s) => era(s.pitch) },
  { key: 'w', label: '勝利', kind: 'pitch', value: (s) => s.pitch.w },
  { key: 'sv', label: 'セーブ', kind: 'pitch', value: (s) => s.pitch.sv },
  { key: 'hld', label: 'ホールド', kind: 'pitch', value: (s) => s.pitch.hld },
  { key: 'k', label: '奪三振', kind: 'pitch', value: (s) => s.pitch.k },
];
/** 通算の率の記録に必要な打席・投球回 */
const CAREER_PA = 3000;
const CAREER_IP = 1000;

const better = (k: RecordKind) => (a: RecordEntry, b: RecordEntry) => (k.low ? a.v - b.v : b.v - a.v);
function put(list: Record<string, RecordEntry[]>, k: RecordKind, add: RecordEntry[], once: boolean): void {
  const ids = new Set(once ? add.map((x) => x.id) : []);
  const top = [...(list[k.key] ?? []).filter((x) => !ids.has(x.id)), ...add].sort(better(k)).slice(0, RECORD_TOP);
  if (top.length) list[k.key] = top;
}

/** 通算の一覧に載せる値（率は、通算の打席・投球回が足りなければ載せない） */
function careerEntries(w: World, k: RecordKind, team?: number): RecordEntry[] {
  return w.players.flatMap((p) => {
    if (team != null && !(p.years ?? []).some((y) => y.t === team) && p.teamId !== team) return [];
    const s = careerOf(w, p, team);
    if (k.rate && (k.kind === 'bat' ? s.bat.pa < CAREER_PA : s.pitch.outs / 3 < CAREER_IP)) return [];
    const v = k.value(s);
    return v > 0 ? [{ id: p.id, name: fullName(p), t: p.teamId ?? p.years?.at(-1)?.t ?? null, v }] : [];
  });
}

/** 今の時点の通算記録（シーズン中の分も入れて並べ直す） */
export function careerRanking(w: World, k: RecordKind, club: boolean): RecordEntry[] {
  const tmp = { [k.key]: (club ? w.records?.clubCareer : w.records?.career)?.[k.key] ?? [] };
  put(tmp, k, careerEntries(w, k, club ? w.userTeamId : undefined), true);
  return tmp[k.key] ?? [];
}

/** 年度の成績を選手に残し、歴代の記録を更新する */
export function closeCareerYear(w: World, awards: Award[]): void {
  const book = w.records;
  if (!book) return;
  const year = w.season.year;
  const games = w.season.schedule.games;
  const titles = new Map<number, string[]>();
  for (const a of awards) titles.set(a.playerId, [...(titles.get(a.playerId) ?? []), a.title]);
  const lines: { p: Player; s: PlayerSeason }[] = [];
  for (const p of w.players) {
    const s = w.season.stats.first[p.id];
    if (!s || p.years?.at(-1)?.y === year) continue;
    const line: YearLine = { y: year, t: p.teamId };
    if (s.bat.pa > 0 || (!p.pitch && s.bat.g > 0)) line.b = packBat(s.bat);
    if (s.pitch.g > 0) line.p = packPitch(s.pitch);
    const a = titles.get(p.id);
    if (a) line.a = a;
    if (!line.b && !line.p) continue;
    (p.years ??= []).push(line);
    lines.push({ p, s });
  }
  for (const k of RECORD_KINDS) {
    const list = lines.filter(({ s }) => !k.rate || (k.kind === 'bat' ? s.bat.pa >= games * QUALIFY_PA_PER_GAME : s.pitch.outs / 3 >= games * QUALIFY_IP_PER_GAME))
      .map(({ p, s }) => ({ id: p.id, name: fullName(p), t: p.teamId, v: k.value(s), y: year })).filter((x) => x.v > 0);
    const old = book.season[k.key]?.[0];
    put(book.season, k, list, false);
    put(book.clubSeason, k, list.filter((x) => x.t === w.userTeamId), false);
    const best = book.season[k.key]?.[0];
    if (old && best && best.y === year && best.v !== old.v) w.season.news.unshift({ date: w.season.postseason?.date ?? `${year}-10-31`, text: `【記録】${best.name}の${k.label}が、シーズンの歴代最高記録になりました` });
  }
}

/** 引退や退団で消える選手も残るように、通算の一覧を更新する（引退を決めた後、選手を消す前に呼ぶ） */
export function updateCareerRecords(w: World): void {
  const book = w.records;
  if (!book) return;
  for (const k of RECORD_KINDS) {
    put(book.career, k, careerEntries(w, k), true);
    put(book.clubCareer, k, careerEntries(w, k, w.userTeamId), true);
  }
}

// ---- 名選手の殿堂 ----

/** 殿堂の点数（1以上で候補） */
export function hallScore(w: World, p: Player): number {
  const c = careerOf(w, p);
  const club = (p.years ?? []).filter((y) => y.t === w.userTeamId).length;
  const titles = (p.years ?? []).reduce((a, y) => a + (y.a?.length ?? 0), 0);
  const U = HALL_UNIT;
  return c.bat.h / U.h + c.bat.hr / U.hr + c.bat.sb / U.sb + c.pitch.w / U.w + c.pitch.sv / U.sv + c.pitch.hld / U.hld + titles * HALL_PER_TITLE + club * HALL_PER_CLUB_YEAR;
}

/** 引退した自球団の選手が基準を満たしていれば、殿堂の候補にする */
export function nominateHall(w: World, p: Player): boolean {
  const book = w.records;
  if (!book) return false;
  const club = (p.years ?? []).filter((y) => y.t === w.userTeamId).length;
  if (club < HALL_CLUB_YEARS || hallScore(w, p) < 1) return false;
  book.pending.push({ year: w.season.year, player: structuredClone(p), ...(p.no != null ? { no: p.no } : {}) });
  return true;
}

/** 殿堂に入れるかを決める。retireNo なら、背番号も永久欠番にする */
export function decideHall(w: World, playerId: number, admit: boolean, retireNo: boolean): void {
  const book = w.records!;
  const i = book.pending.findIndex((x) => x.player.id === playerId);
  if (i < 0) return;
  const [x] = book.pending.splice(i, 1);
  if (!admit) return;
  book.hall.unshift({ ...x, ...(retireNo && x.no != null ? { retiredNo: true } : {}) });
  const date = w.offseason?.date ?? w.season.postseason?.date ?? `${w.season.year}-11-01`;
  const text = `${fullName(x.player)}が名選手の殿堂に入りました${retireNo && x.no != null ? `。背番号${x.no}は永久欠番になります` : ''}`;
  w.season.news.unshift({ date, text: `【殿堂】${text}` });
  book.feats.unshift({ date, text });
  ensureNumbers(w);
}
