// オールスター：ファン投票・成績の推薦・各球団の推薦で選び、7月下旬に2試合行う。成績には数えない
import { ALLSTAR_FATIGUE, ALLSTAR_NEED, ALLSTAR_PICKED, ALLSTAR_PITCHES, ALLSTAR_REWARD, ALLSTAR_VOTED, VOTE } from '../config/festival';
import { LEAGUE_NAMES } from '../config/league';
import { PITCHING } from '../config/balance';
import { FATIGUE } from '../config/season';
import { fameOf } from './fame';
import { fansOf } from './gate';
import { allstarExchange } from './honors';
import { fullName } from './labels';
import { perfFactor } from './offseason/growth';
import { overall } from './ratings';
import { Rng } from './rng';
import { ipLabel } from './season/stats';
import type { AllstarLeague, AllstarLine, AllstarState, World } from './season/types';
import { simulateGame } from './sim/game';
import { buildGameTeam } from './sim/lineup';
import type { BatLine, GameResult, GameTeam, PitchLine } from './sim/types';
import type { Player, Team } from './types';

export interface AllstarGame { result: GameResult; away: GameTeam; home: GameTeam; label: string; }
const slotOf = (p: Player): string => (p.mainPos === 'P' ? p.role! : p.mainPos);
const groupOf = (p: Player): keyof typeof ALLSTAR_PICKED => (p.mainPos === 'P' ? (p.role === 'SP' ? 'SP' : 'RP') : p.mainPos === 'C' ? 'C' : p.mainPos === 'OF' ? 'OF' : 'IF');
const pById = (w: World, id: number) => w.players.find((p) => p.id === id);
const seedRng = (w: World, salt: number) => new Rng((w.seed ^ (w.season.year * 9973) ^ salt) >>> 0);

/** 選ばれる資格：一軍にいて、試合に出ていて、けがをしていない */
const eligible = (w: World, p: Player) => p.teamId != null && !p.retired && p.level === 'first' && !p.injury && !!w.season.stats.first[p.id];
const merit = (w: World, p: Player) => overall(p) + (perfFactor(w, p) - 1) * VOTE.perf;

/** 出場選手を決める（ファン投票の結果の発表） */
export function selectAllstars(w: World, date: string): void {
  if (!w.season.schedule.allstar || w.season.allstar) return;
  const rng = seedRng(w, 0xa115);
  const fans = w.teams.map((t) => { const f = fansOf(w, t.id); return f.core + f.light; });
  const mean = fans.reduce((a, b) => a + b, 0) / fans.length;
  const leagues = [0, 1].map((lg): AllstarLeague => {
    const teams = w.teams.filter((t) => t.league === lg);
    const pool = w.players.filter((p) => teams.some((t) => t.id === p.teamId) && eligible(w, p));
    const votes = new Map(pool.map((p) => {
      const f = fansOf(w, p.teamId!);
      const v = Math.max(5, fameOf(p) * VOTE.fame + (perfFactor(w, p) - 1) * VOTE.perf) * (1 + VOTE.fans * ((f.core + f.light) / mean - 1)) * (0.92 + rng.next() * 0.16);
      return [p.id, Math.round(v * v * VOTE.scale)];
    }));
    const used = new Set<number>();
    const byVotes = pool.slice().sort((a, b) => votes.get(b.id)! - votes.get(a.id)!);
    const voted: AllstarLeague['voted'] = [];
    const vote = (p: Player | undefined) => { if (p) { used.add(p.id); voted.push({ id: p.id, votes: votes.get(p.id)! }); } };
    for (const [slot, n] of Object.entries(ALLSTAR_VOTED)) for (const p of byVotes.filter((x) => slotOf(x) === slot).slice(0, n)) vote(p);
    vote(byVotes.find((p) => p.mainPos !== 'P' && !used.has(p.id)));
    const byMerit = pool.slice().sort((a, b) => merit(w, b) - merit(w, a));
    const picked: number[] = [];
    for (const [g, n] of Object.entries(ALLSTAR_PICKED)) for (const p of byMerit.filter((x) => groupOf(x) === g && !used.has(x.id)).slice(0, n)) { used.add(p.id); picked.push(p.id); }
    const club: Record<number, number> = {};
    for (const t of teams) { const p = byMerit.find((x) => x.teamId === t.id && !used.has(x.id)); if (p) { used.add(p.id); club[t.id] = p.id; } }
    return { voted, picked, club };
  }) as AllstarState['leagues'];
  w.season.allstar = { leagues };
  const mine = allstarsOf(w, w.userTeamId);
  if (mine.length) w.season.news.unshift({ date, text: `【オールスター】自球団からは${mine.map((x) => fullName(x.p)).join('、')}が選ばれました` });
}

export type AllstarHow = '投票' | '推薦' | '球団推薦';
const members = (l: AllstarLeague): { id: number; how: AllstarHow; votes?: number }[] => [
  ...l.voted.map((x) => ({ id: x.id, how: '投票' as const, votes: x.votes })), ...l.picked.map((id) => ({ id, how: '推薦' as const })), ...Object.values(l.club).map((id) => ({ id, how: '球団推薦' as const }))];
/** その球団から選ばれた選手 */
export function allstarsOf(w: World, teamId: number): { p: Player; how: AllstarHow; votes?: number }[] {
  const t = w.teams.find((x) => x.id === teamId);
  const a = w.season.allstar;
  if (!t || !a) return [];
  return members(a.leagues[t.league]).flatMap((m) => { const p = pById(w, m.id); return p && p.teamId === teamId ? [{ ...m, p }] : []; });
}
/** 球団推薦に選べる、自球団の選手（まだ選ばれていない一軍の選手。人気と成績の順） */
export function nominees(w: World): Player[] {
  const t = w.teams.find((x) => x.id === w.userTeamId);
  const a = w.season.allstar;
  if (!t || !a || a.games) return [];
  const l = a.leagues[t.league];
  const taken = new Set([...l.voted.map((x) => x.id), ...l.picked]);
  return w.players.filter((p) => p.teamId === t.id && !taken.has(p.id) && eligible(w, p)).sort((a2, b) => merit(w, b) - merit(w, a2));
}
export function nominate(w: World, id: number): string | null {
  if (!nominees(w).some((p) => p.id === id)) return 'この選手は推薦できません';
  w.season.allstar!.leagues[w.teams.find((x) => x.id === w.userTeamId)!.league].club[w.userTeamId] = id;
  return null;
}

/** 選抜チーム（球場は、その年の開催球団のもの） */
function selection(lg: 0 | 1, host: Team): Team {
  const name = `${LEAGUE_NAMES[lg].replace('リーグ', '')}選抜`;
  const [main, sub] = lg === 0 ? ['#1565c0', '#e3f2fd'] : ['#2e7d32', '#e8f5e9'];
  return { ...host, id: -1 - lg, name, shortName: LEAGUE_NAMES[lg].replace('リーグ', ''), colorMain: main, colorSub: sub, isUser: false, league: lg, logo: { shape: 'circle', motif: 'star', text: '', main, sub } };
}
/** 今年の開催球場（2試合。毎年、違う球団に回る） */
export const allstarHosts = (w: World): [Team, Team] => { const n = w.teams.length; const i = (w.season.year * 2 + (w.seed % n)) % n; return [w.teams[i], w.teams[(i + 1) % n]]; };

/** 出場選手の、この試合だけの写し（疲れと調子は普通、投手は短い回で代わる） */
const fresh = (p: Player, starter = false): Player => {
  // 体力の値を、決めた球数で代わるように置き換える（球の力には影響しない）
  const stamina = starter ? (ALLSTAR_PITCHES.starter - PITCHING.starterLimitBase) / PITCHING.starterLimitPerStamina : (ALLSTAR_PITCHES.relief - PITCHING.relieverLimitBase) / PITCHING.relieverLimitPerStamina;
  return { ...p, fatigue: 0, condition: 4, ...(p.pitch ? { pitch: { ...p.pitch, stamina } } : {}) };
};

/** played は、1日目に出た選手（2日目は、出ていない選手を先に使う） */
function teamFor(w: World, lg: 0 | 1, host: Team, day: 0 | 1, played: Set<number>): GameTeam {
  const l = w.season.allstar!.leagues[lg];
  const chosen = members(l).map((m) => pById(w, m.id)).filter((p): p is Player => !!p);
  const all = chosen.filter((p) => p.teamId != null && !p.retired && !p.injury);
  // けが人が多くて9人のオーダーや継投が組めないときは、補充の選手を加える（出られない選手と同じ守備位置から、力と成績の順に）
  const teams = new Set(w.teams.filter((t) => t.league === lg).map((t) => t.id));
  const lost = new Set(chosen.filter((p) => !all.includes(p)).map(slotOf));
  const spare = (pitcher: boolean, need: number) => {
    const short = need - all.filter((p) => (p.mainPos === 'P') === pitcher).length;
    if (short <= 0) return;
    const ok = (p: Player) => p.teamId != null && teams.has(p.teamId) && !p.retired && !p.injury && (p.mainPos === 'P') === pitcher && !chosen.includes(p);
    all.push(...w.players.filter((p) => ok(p) && p.level === 'first').sort((x, y) => Number(lost.has(slotOf(y))) - Number(lost.has(slotOf(x))) || merit(w, y) - merit(w, x)).slice(0, short));
  };
  spare(false, ALLSTAR_NEED.fielders);
  spare(true, ALLSTAR_NEED.pitchers);
  const voted = new Set(l.voted.map((x) => x.id));
  const pitchers = all.filter((p) => p.mainPos === 'P');
  const sps = pitchers.filter((p) => p.role === 'SP');
  // 1日目は投票1位の先発、2日目は次の先発。残りの先発は半分ずつ投げる
  const starter = sps[day] ?? sps[0] ?? pitchers[0];
  const rest = pitchers.filter((p) => p !== starter && (day === 1 || p !== sps[1]));
  const waiting = rest.filter((p) => !played.has(p.id));
  // 2日目：1日目に投げた投手は、残りだけでは足りないときに加える
  const pen = day === 0 ? rest : [...waiting, ...rest.filter((p) => played.has(p.id)).slice(0, Math.max(0, ALLSTAR_NEED.pitchers + 2 - waiting.length))];
  const bats = all.filter((p) => p.mainPos !== 'P');
  // 1日目は投票で選ばれた野手、2日目は同じ守備位置に代わりがいれば推薦の選手が先発する
  const later = (p: Player) => !voted.has(p.id) || !played.has(p.id);
  let first = day === 0 ? bats.filter((p) => voted.has(p.id)) : bats.filter((p) => later(p) || !bats.some((q) => later(q) && q.mainPos === p.mainPos));
  if (first.length < 9 || !first.some((p) => p.mainPos === 'C')) first = bats;
  const st = fresh(starter, true);
  const gt = buildGameTeam(selection(lg, host), [...first.map((p) => fresh(p)), st, ...pen.map((p) => fresh(p))], { dh: true, starter: st });
  // 控えの野手は、まだ出ていない選手を先に並べる
  gt.bench.push(...bats.filter((p) => !first.includes(p)).sort((a, b) => Number(played.has(a.id)) - Number(played.has(b.id))).map((p) => fresh(p)));
  // 顔見せなので、控えを多く使う。1日目に投げなかった抑えは、点差に関係なく先に投げる
  gt.tactics = { ...gt.tactics, ops: { ph: 4, pr: 4, def: 4 } };
  if (day === 1 && gt.closer && !played.has(gt.closer.id)) { gt.bullpen.unshift(gt.closer); gt.closer = null; }
  return gt;
}

const batPoint = (b: BatLine) => b.h + b.d + b.t * 2 + b.hr * 3 + b.rbi * 1.2 + b.sb;
const pitchPoint = (p: PitchLine) => p.outs / 3 + p.k * 0.5 - p.r * 2.5;

/** 自球団から選ばれた選手の、その試合の成績（出なかった選手も入れる） */
function ownLines(w: World, r: GameResult): AllstarLine[] {
  const [bats, pits] = [r.batting.flat(), r.pitching.flat()];
  return allstarsOf(w, w.userTeamId).map(({ p }) => {
    const b = p.pitch ? undefined : bats.find((x) => x.playerId === p.id);
    const t = p.pitch ? pits.find((x) => x.playerId === p.id) : undefined;
    return {
      id: p.id,
      ...(p.injury ? { hurt: true as const } : {}),
      ...(b ? { bat: [b.ab, b.h, b.hr, b.rbi, b.bb + b.hbp, b.sb] } : {}),
      ...(t ? { pitch: [t.outs, t.h, t.k, t.r, t.decision === 'H' ? null : t.decision] } : {}),
    } as AllstarLine;
  });
}
/** 成績を1行の文にする（出なかった試合は「出場なし」） */
export function allstarLine(x: AllstarLine): string {
  if (x.bat) {
    const [ab, h, hr, rbi, walk, sb] = x.bat;
    return `${ab}打数${h}安打${hr ? ` ${hr}本塁打` : ''}${rbi ? ` ${rbi}打点` : ''}${walk ? ` ${walk}四死球` : ''}${sb ? ` ${sb}盗塁` : ''}`;
  }
  if (x.pitch) {
    const [outs, h, k, runs, dec] = x.pitch;
    return `${ipLabel(outs)}回 被安打${h} 奪三振${k} ${runs ? `${runs}失点` : '無失点'}${dec ? `（${{ W: '勝ち', L: '負け', S: 'セーブ' }[dec]}）` : ''}`;
  }
  return x.hurt ? 'けがで欠場' : '出場なし';
}

/** 2試合を行う（結果は保存し、速報用の記録は返すだけ） */
export function playAllstar(w: World): AllstarGame[] {
  const a = w.season.allstar;
  const dates = w.season.schedule.allstar;
  if (!a || a.games || !dates) return [];
  const rng = seedRng(w, 0x57a5);
  const hosts = allstarHosts(w);
  const out: AllstarGame[] = [];
  const played = new Set<number>();
  a.games = [];
  for (const day of [0, 1] as const) {
    const host = hosts[day];
    const homeLg = (1 - host.league) as 0 | 1;
    const [away, home] = [teamFor(w, homeLg, host, day, played), teamFor(w, host.league, host, day, played)];
    const r = simulateGame(rng, away, home, { dh: true, month: 7, night: true, record: true, level: w.season.level });
    for (const x of [...r.batting.flat(), ...r.pitching.flat()]) played.add(x.playerId);
    const win = r.score[1] > r.score[0] ? 1 : r.score[0] > r.score[1] ? 0 : null;
    const sides = win == null ? [0, 1] as const : [win] as const;
    const best = sides.flatMap((s) => [...r.batting[s].map((b) => ({ id: b.playerId, v: batPoint(b), line: `${b.ab}打数${b.h}安打${b.hr ? `${b.hr}本塁打` : ''}${b.rbi ? `${b.rbi}打点` : ''}` })), ...r.pitching[s].map((p) => ({ id: p.playerId, v: pitchPoint(p), line: `${Math.floor(p.outs / 3)}回${p.r}失点${p.k}奪三振` }))]).sort((x, y) => y.v - x.v)[0];
    const mvp = pById(w, best.id)!;
    mvp.fame = Math.min(100, fameOf(mvp) + ALLSTAR_REWARD.mvpFame);
    a.games.push({ date: dates[day], park: host.stadium.name, teams: [away.team.shortName, home.team.shortName], score: r.score, line: r.line, hits: r.hits, errors: r.errors, mvp: { id: mvp.id, name: fullName(mvp), teamId: mvp.teamId!, line: best.line }, own: ownLines(w, r) });
    w.season.news.unshift({ date: dates[day], text: `【オールスター】第${day + 1}戦は${win == null ? `${r.score[0]}対${r.score[1]}の引き分け` : `${win ? home.team.shortName : away.team.shortName}が${Math.max(...r.score)}対${Math.min(...r.score)}で勝利`}。MVPは${w.teams.find((t) => t.id === mvp.teamId)!.shortName}の${fullName(mvp)}（${best.line}）` });
    if (mvp.teamId === w.userTeamId) (w.moments ??= []).push({ kind: 'mvp', playerId: mvp.id, date: dates[day], title: 'オールスターMVP', lines: [fullName(mvp), `第${day + 1}戦　${best.line}`] });
    for (const s of [0, 1] as const) {
      for (const b of r.batting[s]) { const p = pById(w, b.playerId); if (p && p.mainPos !== 'P' && b.pa > 0) p.fatigue = Math.min(FATIGUE.max, p.fatigue + ALLSTAR_FATIGUE.fielder); }
      for (const x of r.pitching[s]) { const p = pById(w, x.playerId); if (p) p.fatigue = Math.min(FATIGUE.max, p.fatigue + x.pitches * ALLSTAR_FATIGUE.perPitch); }
    }
    out.push({ result: r, away, home, label: `オールスター第${day + 1}戦` });
  }
  for (const l of a.leagues) for (const m of members(l)) {
    const p = pById(w, m.id);
    if (!p) continue;
    p.fame = Math.min(100, fameOf(p) + ALLSTAR_REWARD.fame);
    p.attachment = Math.min(100, p.attachment + ALLSTAR_REWARD.attachment);
    (p.stars ??= []).push(w.season.year);
  }
  allstarExchange(w, a.leagues.flatMap((l) => members(l).filter((m) => m.how !== '球団推薦').map((m) => m.id)), dates[1]);
  return out;
}
