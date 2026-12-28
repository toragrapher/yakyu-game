// 順位が決まった後の若手起用：優勝が決まった球団と、Aクラスの見込みがなくなった球団は、
// タイトルを争っていない主力を休ませ、将来性の高い若手を一軍で試す（全球団に同じ決まり）
import { QUALIFY_IP_PER_GAME, QUALIFY_PA_PER_GAME, LEAGUE_NAMES } from '../../config/league';
import { TITLE_RACE_GAP, TITLE_RACE_TOP, YOUTH_AGE, YOUTH_MIN_OVERALL, YOUTH_MIN_RANK, YOUTH_ROOM, YOUTH_SLOTS, YOUTH_VETERAN_AGE } from '../../config/youth';
import { promised } from '../deal';
import { fullName } from '../labels';
import { isPriority } from '../priority';
import { overall, potentialOverall, rankOf } from '../ratings';
import type { Player } from '../types';
import { divisionTables, hasDivisions, slotsFor } from './divisions';
import { raceInfo, surelyAbove } from './magic';
import { bringBack, demote, moveGroup, notReady, promote, teamPlayers } from './roster';
import { standingsTable } from './standings';
import { avg, era } from './stats';
import type { PlayerSeason, World, YouthPlan } from './types';

/** 若手を試すか（自球団は、自動の入れ替えと、この設定が両方オンのとき） */
export const youthOn = (w: World, teamId: number): boolean =>
  teamId !== w.userTeamId || (w.season.settings[teamId].autoRoster && w.season.settings[teamId].youth !== false);

const RANKS = 'GFEDCBAS';
const potRank = (p: Player) => RANKS.indexOf(rankOf(potentialOverall(p)));
/** 経験を積ませたい若手 */
const isYouth = (p: Player) => p.age <= YOUTH_AGE && !p.foreign && potentialOverall(p) - overall(p) >= YOUTH_ROOM && potRank(p) >= RANKS.indexOf(YOUTH_MIN_RANK) && overall(p) >= YOUTH_MIN_OVERALL;

/** リーグのタイトルを争っている選手 */
export function titleRace(w: World, league: 0 | 1): Set<number> {
  const teams = new Map(w.teams.filter((t) => t.league === league).map((t) => { const s = w.season.standings.first[t.id]; return [t.id, s.w + s.l + s.t]; }));
  const list = w.players.flatMap((p) => { const s = p.teamId != null && teams.has(p.teamId) ? w.season.stats.first[p.id] : undefined; return s ? [{ p, s, g: teams.get(p.teamId!)! }] : []; });
  const out = new Set<number>();
  const race = (gap: number, value: (s: PlayerSeason) => number, ok: (x: (typeof list)[number]) => boolean, low = false) => {
    const sign = low ? -1 : 1;
    const top = list.filter(ok).map((x) => ({ id: x.p.id, v: value(x.s) * sign })).sort((a, b) => b.v - a.v);
    for (const x of top.slice(0, TITLE_RACE_TOP)) if (top[0].v - x.v <= gap) out.add(x.id);
  };
  const G = TITLE_RACE_GAP;
  race(G.avg, (s) => avg(s.bat), (x) => x.s.bat.pa >= x.g * QUALIFY_PA_PER_GAME);
  race(G.hr, (s) => s.bat.hr, (x) => x.s.bat.hr > 0);
  race(G.rbi, (s) => s.bat.rbi, (x) => x.s.bat.rbi > 0);
  race(G.sb, (s) => s.bat.sb, (x) => x.s.bat.sb > 0);
  race(G.w, (s) => s.pitch.w, (x) => x.s.pitch.w > 0);
  race(G.era, (s) => era(s.pitch), (x) => x.s.pitch.outs / 3 >= x.g * QUALIFY_IP_PER_GAME, true);
  race(G.sv, (s) => s.pitch.sv, (x) => x.s.pitch.sv > 0);
  race(G.k, (s) => s.pitch.k, (x) => x.s.pitch.k > 0);
  return out;
}

/** 優勝が決まった球団（リーグ、または地区ごと） */
function champions(w: World, league: 0 | 1): { key: string; teamId: number; title: string }[] {
  const split = hasDivisions(w);
  return (split ? divisionTables(w, 'first', league) : [{ division: 0, name: '', rows: standingsTable(w, 'first', league) }]).flatMap((d) => {
    const top = [...raceInfo(w, d.rows)].find(([, x]) => x.magic === 0);
    return top ? [{ key: `${league}:${d.division}`, teamId: top[0], title: `${LEAGUE_NAMES[league]}${d.name ? `の${d.name}` : ''}` }] : [];
  });
}

/** Aクラスの見込みがなくなった球団（地区制の年は、ポストシーズンに進む見込みもない球団） */
function outOfRace(w: World, league: 0 | 1): number[] {
  const rows = standingsTable(w, 'first', league);
  const above = surelyAbove(w, rows);
  const upper = Math.ceil(rows.length / 2);
  const div = (id: number) => w.season.divisions?.[id] ?? 0;
  return rows.map((r) => r.teamId).filter((id) => {
    const list = above.get(id)!;
    if (list.length < upper) return false;
    if (!hasDivisions(w)) return true;
    // 上に決まっている球団のうち、地区優勝になり得るのは、地区ごとに1つまで
    const divs = new Set(list.map(div));
    return divs.has(div(id)) && list.length - divs.size >= slotsFor(rows.length).wild;
  });
}

/** 若手と主力を入れ替える。空いている人数の分だけ上げ、入れ替えた組を返す */
function giveChance(w: World, teamId: number, plan: YouthPlan, race: Set<number>, date: string): { up: Player; down: Player }[] {
  const all = teamPlayers(w, teamId);
  const first = new Set(w.season.firstTeam[teamId]);
  const moves: { up: Player; down: Player }[] = [];
  const room = { ...YOUTH_SLOTS } as Record<'SP' | 'RP' | 'F', number>;
  for (const [id] of plan.pairs) { const p = all.find((x) => x.id === id); if (p && first.has(id)) room[moveGroup(p)]--; }
  // 将来性の高い順（画面と同じランクで比べ、同じなら若い順、今の力の順）
  const young = all.filter((p) => !first.has(p.id) && isYouth(p) && !notReady(w, p, date)).sort((a, b) => potRank(b) - potRank(a) || a.age - b.age || overall(b) - overall(a));
  for (const up of young) {
    const g = moveGroup(up);
    if (room[g] <= 0) continue;
    // 同じ守備位置（投手は同じ区分。抑えは残す）で、いちばん力のある選手の席をゆずる
    const down = all.filter((p) => first.has(p.id) && moveGroup(p) === g && p.mainPos === up.mainPos && p.role !== 'CL' && p.age >= YOUTH_VETERAN_AGE && !p.foreign && !p.injury
      && !promised(p) && !p.retiring && !isPriority(w, p) && !race.has(p.id)).sort((a, b) => overall(b) - overall(a))[0];
    if (!down) continue;
    demote(w, down, date);
    promote(w, up);
    first.delete(down.id);
    first.add(up.id);
    room[g]--;
    plan.pairs.push([up.id, down.id]);
    moves.push({ up, down });
  }
  plan.play = all.filter((p) => first.has(p.id) && (isYouth(p) || race.has(p.id))).map((p) => p.id);
  return moves;
}

/** 若手と入れ替えた主力を、一軍に戻す。force なら、二軍に落としてからの日数を問わない（ポストシーズンの登録は別のため） */
function restore(w: World, teamId: number, date: string, force: boolean): Player[] {
  const youth = w.season.race!.youth;
  const back: Player[] = [];
  youth[teamId].pairs = youth[teamId].pairs.filter(([upId, downId]) => {
    const down = w.players.find((p) => p.id === downId);
    const ids = w.season.firstTeam[teamId];
    if (!down || down.teamId !== teamId || down.retired || ids.includes(downId) || down.injury) return false;
    if (force) delete w.season.recallAfter[downId];
    else if (notReady(w, down, date)) return true;
    const up = w.players.find((p) => p.id === upId);
    if (up && ids.includes(upId)) { demote(w, up, date); promote(w, down); back.push(down); }
    else if (bringBack(w, down, date).ok) back.push(down);
    return false;
  });
  if (!youth[teamId].pairs.length) delete youth[teamId];
  return back;
}

const names = (ps: Player[]) => ps.map(fullName).join('、');

/** 1日の試合の後：優勝の決定を知らせ、順位の決まった球団は若手を試す。最後の試合の後は、主力を戻す */
export function afterRace(w: World, date: string): void {
  const s = w.season;
  const race = s.race ?? { champions: {}, youth: {} };
  // 半分も終わらないうちに決まることはない
  if (s.dayIndex * 2 < s.schedule.days.length) return;
  s.race = race;
  const news = (text: string) => s.news.unshift({ date, text });
  const me = w.userTeamId;
  for (const lg of [0, 1] as const) {
    for (const c of champions(w, lg)) {
      if (race.champions[c.key] != null) continue;
      race.champions[c.key] = c.teamId;
      news(`【優勝】${w.teams.find((t) => t.id === c.teamId)!.name}が${c.title}の優勝を決めました`);
    }
    if (s.finished) continue;
    let titles: Set<number> | null = null;
    const won = new Set(Object.values(race.champions));
    const out = new Set(outOfRace(w, lg));
    for (const t of w.teams) {
      if (t.league !== lg || !(won.has(t.id) || out.has(t.id))) continue;
      const plan = race.youth[t.id];
      if (!youthOn(w, t.id)) { if (plan) restore(w, t.id, date, false); continue; }
      // 決まった日と、その後は週に1回（ほかの入れ替えの見直しと同じ日）
      if (plan && s.lastRosterReview[t.id] !== date) continue;
      titles ??= titleRace(w, lg);
      const next = (race.youth[t.id] ??= { why: won.has(t.id) ? 'champion' : 'out', pairs: [], play: [] });
      const moves = giveChance(w, t.id, next, titles, date);
      if (t.id === me && moves.length) news(`【若手起用】${next.why === 'champion' ? '優勝が決まった' : 'Aクラスの見込みがなくなった'}ので、${names(moves.map((m) => m.up))}を一軍に登録し、${names(moves.map((m) => m.down))}を二軍に落としました`);
    }
  }
  if (s.finished) for (const id of Object.keys(race.youth).map(Number)) {
    const back = restore(w, id, date, true);
    delete race.youth[id];
    if (id === me && back.length) news(`若手と入れ替えていた${names(back)}を、一軍に戻しました`);
  }
}
