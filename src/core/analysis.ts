// チーム分析：能力の多角形（自球団とリーグ平均）と、ドラフト前の補強ポイント
import {
  BRIEFING_CANDIDATES, BRIEFING_POINTS, IDEAL_COUNT, NEED_WEIGHTS, NOW_NEED_GAP, OLD_AGE, YOUNG_AGE,
} from '../config/briefing';
import { available, scoutReport, widthFactor } from './draft';
import { hasFaRight } from './fa';
import { overall } from './ratings';
import type { DraftState, World } from './season/types';
import { strength, TOP, TRADE_GROUP_LABEL, tradeGroup, type TradeGroup } from './trade';
import { rosterOf } from './transfer';
import type { Player } from './types';

export type AxisKey = 'contact' | 'power' | 'speed' | 'defense' | 'starter' | 'relief';
export const AXES: readonly { key: AxisKey; label: string }[] = [
  { key: 'contact', label: '巧打' }, { key: 'power', label: '長打' }, { key: 'speed', label: '走塁' },
  { key: 'defense', label: '守備' }, { key: 'starter', label: '先発' }, { key: 'relief', label: '救援' },
];

/** 多角形で見る野手の人数（総合の高い順。スタメンの人数） */
const FIELDERS = 9;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** 球団の6項目の力（野手は総合の高い9人、先発・救援は上位の投手の平均） */
export function teamAxes(w: World, teamId: number): Record<AxisKey, number> {
  const bats = rosterOf(w, teamId).filter((p) => p.mainPos !== 'P').sort((a, b) => overall(b) - overall(a)).slice(0, FIELDERS);
  return {
    contact: mean(bats.map((p) => p.bat.contact)),
    power: mean(bats.map((p) => p.bat.power)),
    speed: mean(bats.map((p) => p.bat.speed)),
    defense: mean(bats.map((p) => p.bat.defense)),
    starter: strength(w, teamId, 'SP'),
    relief: strength(w, teamId, 'RP'),
  };
}

export interface AxisCompare {
  key: AxisKey;
  label: string;
  mine: number;
  /** 同じリーグの平均（自球団も含む） */
  average: number;
  rank: number;
  teams: number;
}

/** 自球団と、同じリーグの平均を比べる */
export function compareLeague(w: World): AxisCompare[] {
  const league = w.teams.find((t) => t.id === w.userTeamId)!.league;
  const teams = w.teams.filter((t) => t.league === league).map((t) => ({ id: t.id, axes: teamAxes(w, t.id) }));
  const me = teams.find((t) => t.id === w.userTeamId)!.axes;
  return AXES.map(({ key, label }) => ({
    key, label, mine: me[key], average: mean(teams.map((t) => t.axes[key])),
    rank: 1 + teams.filter((t) => t.axes[key] > me[key]).length, teams: teams.length,
  }));
}

export interface BriefingPoint {
  group: TradeGroup;
  label: string;
  /** 補強したい度合い（大きいほど急ぐ） */
  score: number;
  /** リーグ内の順位（今の力） */
  rank: number;
  teams: number;
  count: number;
  reasons: string[];
  /** 今すぐ使える選手がほしい（そうでなければ将来性） */
  now: boolean;
  /** すすめる候補（スカウト報告の幅だけで選ぶ） */
  candidates: Player[];
}

/** ドラフト前の補強ポイント（優先順位の高い順） */
export function draftBriefing(w: World, d: DraftState): BriefingPoint[] {
  const me = w.teams.find((t) => t.id === w.userTeamId)!;
  const league = w.teams.filter((t) => t.league === me.league);
  const rookies = new Set(d.picks.filter((x) => x.teamId === me.id).map((x) => x.playerId));
  const mine = w.players.filter((p) => p.teamId === me.id && !p.retired && !rookies.has(p.id));
  const mid = (r: [number, number]) => (r[0] + r[1]) / 2;
  const points = (['SP', 'RP', 'C', 'IF', 'OF'] as const).map((g): BriefingPoint => {
    const all = mine.filter((p) => tradeGroup(p) === g);
    const roster = all.filter((p) => p.contract === 'roster').sort((a, b) => overall(b) - overall(a));
    const main = roster.slice(0, TOP[g]);
    const powers = league.map((t) => ({ id: t.id, v: strength(w, t.id, g) }));
    const my = powers.find((x) => x.id === me.id)!.v;
    const gap = mean(powers.map((x) => x.v)) - my;
    const rank = 1 + powers.filter((x) => x.v > my).length;
    const short = Math.max(0, IDEAL_COUNT[g] - all.length);
    const old = main.filter((p) => p.age >= OLD_AGE);
    const young = all.filter((p) => p.age <= YOUNG_AGE).length;
    const leaving = main.filter(hasFaRight);
    const score = gap * NEED_WEIGHTS.strength + (short / IDEAL_COUNT[g]) * NEED_WEIGHTS.shortage
      + (main.length ? old.length / main.length : 0) * NEED_WEIGHTS.old + (young === 0 ? NEED_WEIGHTS.noYoung : 0) + leaving.length * NEED_WEIGHTS.fa;
    const reasons: string[] = [];
    if (rank > league.length / 2) reasons.push(`今の力はリーグ${rank}位（${league.length}球団中）です`);
    if (short > 0) reasons.push(`${all.length}人しかいません（目安は${IDEAL_COUNT[g]}人）`);
    if (old.length) reasons.push(`主力${main.length}人のうち${old.length}人が${OLD_AGE}歳以上です`);
    if (young === 0) reasons.push(`${YOUNG_AGE}歳以下の若手がいません`);
    if (leaving.length) reasons.push(`主力${leaving.length}人がFA権を持ち、抜けるかもしれません`);
    if (!reasons.length) reasons.push(`今の力はリーグ${rank}位。大きな穴はなく、将来に備える段階です`);
    const now = gap >= NOW_NEED_GAP;
    const candidates = (d.phase === 'done' ? [] : available(d)).filter((p) => tradeGroup(p) === g)
      .map((p) => { const r = scoutReport(d, p, widthFactor(w, p)); return { p, v: now ? mid(r.now) : mid(r.pot) }; })
      .sort((a, b) => b.v - a.v).slice(0, BRIEFING_CANDIDATES).map((x) => x.p);
    return { group: g, label: TRADE_GROUP_LABEL[g], score, rank, teams: league.length, count: all.length, reasons, now, candidates };
  });
  return points.sort((a, b) => b.score - a.score).slice(0, BRIEFING_POINTS);
}
