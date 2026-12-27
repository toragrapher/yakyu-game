// 地区制＋ワイルドカード：地区分け、球団数から決まる枠、地区ごとの順位、進出する球団
import { DIVISION_NAMES, DIVISION_SLOTS } from '../../config/postseason';
import { PREFECTURES } from '../../config/prefectures';
import type { LeagueConfig, Team } from '../types';
import { standingsTable, type StandingRow } from './standings';
import type { LevelKey, World } from './types';

/** 球団数から決まる枠 */
export function slotsFor(teams: number): { divisions: number; wild: number; total: number } {
  const s = DIVISION_SLOTS[Math.max(4, Math.min(12, teams))];
  return { ...s, total: s.divisions + s.wild };
}
/** 地区ごとの球団数（差は1つまで） */
export const divisionSizes = (teams: number): number[] => { const d = slotsFor(teams).divisions; return Array.from({ length: d }, (_, i) => Math.floor(teams / d) + (i < teams % d ? 1 : 0)); };

/** 枠の説明（設定の画面用） */
export function slotsText(teams: number): string {
  const s = slotsFor(teams);
  const sizes = divisionSizes(teams);
  return s.divisions === 1 ? `地区は分けず、1位＋ワイルドカード${s.wild}球団の${s.total}球団が進出`
    : `${s.divisions}地区（${sizes.every((x) => x === sizes[0]) ? `${sizes[0]}球団ずつ` : `${sizes.join('・')}球団`}）。地区優勝${s.divisions}＋ワイルドカード${s.wild}の${s.total}球団が進出`;
}

const prefOrder = new Map(PREFECTURES.map((p, i) => [p.name, i]));
/** 本拠地が北・東の球団から順に、地区に分ける（地区制でなければ undefined） */
export function assignDivisions(teams: Team[], cfg: LeagueConfig): Record<number, number> | undefined {
  if (cfg.postseason.format !== 'wild') return undefined;
  const out: Record<number, number> = {};
  for (const lg of [0, 1] as const) {
    const list = teams.filter((t) => t.league === lg).sort((a, b) => (prefOrder.get(a.homePref) ?? 99) - (prefOrder.get(b.homePref) ?? 99) || a.id - b.id);
    let i = 0;
    divisionSizes(list.length).forEach((n, d) => { for (const t of list.slice(i, i + n)) out[t.id] = d; i += n; });
  }
  return out;
}

export const hasDivisions = (w: World): boolean => !!w.season.divisions;
const leagueOf = (w: World, teamId: number) => w.teams.find((t) => t.id === teamId)!.league;
const countOf = (w: World, league: 0 | 1) => new Set(w.teams.filter((t) => t.league === league).map((t) => w.season.divisions?.[t.id] ?? 0)).size;
/** 地区の名前（地区を分けないリーグは空） */
export function divisionName(w: World, league: 0 | 1, division: number): string {
  const n = countOf(w, league);
  return n > 1 ? DIVISION_NAMES[n][division] : '';
}
export const divisionNameOf = (w: World, teamId: number): string => divisionName(w, leagueOf(w, teamId), w.season.divisions?.[teamId] ?? 0);

/** リーグの順位表を、地区ごとに分ける（差は地区の首位から） */
export function divisionTables(w: World, level: LevelKey, league: 0 | 1): { division: number; name: string; rows: StandingRow[] }[] {
  const all = standingsTable(w, level, league);
  return Array.from({ length: countOf(w, league) }, (_, d) => {
    const rows = all.filter((r) => (w.season.divisions?.[r.teamId] ?? 0) === d);
    const top = rows[0];
    return { division: d, name: divisionName(w, league, d), rows: rows.map((r) => ({ ...r, gb: (top.w - r.w + (r.l - top.l)) / 2 })) };
  });
}

/** 進出する球団の順（地区優勝を勝率順、次にワイルドカードを勝率順） */
export function qualifiers(w: World, league: 0 | 1): { teamId: number; by: 'division' | 'wild'; name: string }[] {
  const all = standingsTable(w, 'first', league);
  const tops = new Set(divisionTables(w, 'first', league).map((d) => d.rows[0].teamId));
  const wild = slotsFor(all.length).wild;
  return [
    ...all.filter((r) => tops.has(r.teamId)).map((r) => ({ teamId: r.teamId, by: 'division' as const, name: `${divisionNameOf(w, r.teamId) || 'リーグ'}優勝` })),
    ...all.filter((r) => !tops.has(r.teamId)).slice(0, wild).map((r) => ({ teamId: r.teamId, by: 'wild' as const, name: 'ワイルドカード' })),
  ];
}

/** ワイルドカード争い：地区の首位を除いた順位と、進出の境目との差（プラスなら圏内のリード、マイナスなら届くまでの差） */
export function wildRace(w: World, league: 0 | 1): { row: StandingRow; lead: number; in: boolean }[] {
  const all = standingsTable(w, 'first', league);
  const tops = new Set(divisionTables(w, 'first', league).map((d) => d.rows[0].teamId));
  const list = all.filter((r) => !tops.has(r.teamId));
  const n = slotsFor(all.length).wild;
  const ahead = (a: StandingRow, b: StandingRow) => (a.w - b.w + (b.l - a.l)) / 2;
  return list.map((row, i) => ({ row, in: i < n, lead: i < n ? (list[n] ? ahead(row, list[n]) : 0) : -ahead(list[n - 1], row) }));
}

/** 画面に出す順位：地区制なら地区の順位、そうでなければリーグの順位 */
export function shownRank(w: World, teamId: number, level: LevelKey = 'first'): { rank: number; label: string; rows: StandingRow[] } {
  const league = leagueOf(w, teamId);
  // 二軍は地区に分けない
  const split = hasDivisions(w) && level === 'first';
  const rows = split ? divisionTables(w, level, league)[w.season.divisions![teamId] ?? 0].rows : standingsTable(w, level, league);
  return { rank: rows.findIndex((r) => r.teamId === teamId) + 1, label: split ? divisionNameOf(w, teamId) : '', rows };
}
