// その日の試合に出る編成を作る（一軍・二軍）
import { ROTATION_SIZE } from '../../config/league';
import { FATIGUE, PEN_MISFIT } from '../../config/season';
import { pitcherOverall } from '../ratings';
import { fitOf, headOf } from '../tactics';
import { buildGameTeam, roleDrop } from '../sim/lineup';
import type { GameTeam } from '../sim/types';
import type { Player, Team } from '../types';
import { playBonus } from '../priority';
import { relieverAvailable } from './firstTeam';
import { pitchingPlan } from './pitchingPlan';
import { lineupPlan } from './lineupPlan';
import type { LevelKey, World } from './types';

const spValue = (p: Player) => (p.pitch ? pitcherOverall(p.pitch, 'SP') : 0);

/** その球団・その軍の選手 */
export function levelPlayers(w: World, teamId: number, level: LevelKey): Player[] {
  const reg = new Set(w.season.firstTeam[teamId] ?? []);
  return w.players.filter((p) => p.teamId === teamId && !p.retired && (level === 'first' ? reg.has(p.id) : !reg.has(p.id)));
}

/** 先発ローテーション（一軍は設定を守り、空いた枠は自動で埋める。二軍は先発投手の上位） */
export function rotationOf(w: World, teamId: number, level: LevelKey, players: Player[]): Player[] {
  if (level === 'first') return pitchingPlan(w, teamId, players, w.season.settings[teamId]).rotation;
  const pitchers = players.filter((p) => p.mainPos === 'P');
  const sps = pitchers.filter((p) => p.role === 'SP').sort((a, b) => spValue(b) - spValue(a));
  const rot = sps.slice(0, ROTATION_SIZE);
  if (rot.length < ROTATION_SIZE) {
    // 先発が足りなければ、体力のある投手で埋める
    const extra = pitchers.filter((p) => !rot.includes(p)).sort((a, b) => (b.pitch?.stamina ?? 0) - (a.pitch?.stamina ?? 0));
    rot.push(...extra.slice(0, ROTATION_SIZE - rot.length));
  }
  return rot;
}

export function makeGameTeam(w: World, team: Team, level: LevelKey, dh: boolean): GameTeam | null {
  const all = levelPlayers(w, team.id, level);
  // 故障中の選手は出さない（人数が足りなくなるときだけ、故障者も数える）
  const fit = all.filter((p) => !p.injury);
  const enough = fit.filter((p) => p.mainPos === 'P').length >= 5 && fit.filter((p) => p.mainPos !== 'P').length >= 9;
  const players = enough ? fit : all;
  const pitchers = players.filter((p) => p.mainPos === 'P');
  const fielders = players.filter((p) => p.mainPos !== 'P');
  if (pitchers.length === 0 || fielders.length < 9) return null;
  const settings = w.season.settings[team.id];

  // 先発：ローテーションの順番で、疲れの取れている投手
  const plan = level === 'first' ? pitchingPlan(w, team.id, players, settings) : null;
  const rot = plan?.rotation ?? rotationOf(w, team.id, level, players);
  const key = `${team.id}:${level}`;
  const start = w.season.rotationIdx[key] ?? 0;
  let starter: Player | null = null;
  for (let i = 0; i < rot.length; i++) {
    const p = rot[(start + i) % rot.length];
    if (p.fatigue <= FATIGUE.starterReadyAt) {
      starter = p;
      w.season.rotationIdx[key] = (start + i + 1) % rot.length;
      break;
    }
  }
  if (!starter) {
    // 全員疲れていれば、一番疲れていない投手
    starter = pitchers.slice().sort((a, b) => a.fatigue - b.fatigue)[0];
    w.season.rotationIdx[key] = (start + 1) % Math.max(1, rot.length);
  }

  // 中継ぎ：ローテーション以外で、連投や疲労で休みでない投手
  const rotIds = new Set(rot.map((p) => p.id));
  let pen = pitchers.filter((p) => p.id !== starter!.id && !rotIds.has(p.id) && p.fatigue <= FATIGUE.relieverReadyAt && relieverAvailable(w.season.recentPitches[p.id] ?? [0, 0]));
  if (pen.length < 3) {
    // 足りなければ、疲れが少なく、中継ぎに向く投手を加える
    const cost = (p: Player) => p.fatigue + roleDrop(p, 'RP') * PEN_MISFIT;
    const more = pitchers.filter((p) => p.id !== starter!.id && !pen.includes(p)).sort((a, b) => cost(a) - cost(b));
    pen = [...pen, ...more.slice(0, 3 - pen.length)];
  }

  // 野手：一軍で打順の設定があれば使う（抜けた選手の枠だけを、控えから埋める）
  const prefer = level === 'first' ? playBonus(w, team.id) : undefined;
  const lineup = level === 'first' ? lineupPlan(settings?.lineup, fielders, prefer) ?? undefined : undefined;
  let usable = fielders;
  if (!lineup) {
    // 疲れている野手は休ませる（ただし9人と捕手1人は残す）
    const rested = fielders.filter((p) => p.fatigue < FATIGUE.fielderRestAt);
    if (rested.length >= 9 && rested.some((p) => p.mainPos === 'C')) usable = rested;
  }

  // 抑えと勝ちパターン：休みの投手がいれば、残りの投手から自動で補う
  const closer = plan?.closer && pen.includes(plan.closer) ? plan.closer : undefined;
  const setup = plan?.setup.filter((p) => pen.includes(p));

  const gt = buildGameTeam(team, [...usable, starter, ...pen], {
    dh,
    starter,
    // 作戦の頻度は一軍だけ（二軍はふつう）
    tactics: settings && level !== 'first' ? { offense: settings.tactics.offense, pitching: settings.tactics.pitching } : settings?.tactics,
    lineup,
    closer,
    setup,
    setupSize: plan?.setup.length || undefined,
    prefer,
  });
  // ヘッドコーチとの相性は一軍だけ。名前は自球団だけ渡す（他球団の内情は出さない）
  if (level === 'first') {
    const head = headOf(w, team.id);
    if (head) gt.fit = fitOf(head, gt.tactics);
    if (team.id === w.userTeamId) { gt.own = true; if (head) gt.headName = head.name; }
  }
  // 控えには休ませた野手も入れておく（代打用）
  for (const p of fielders) if (!gt.bench.includes(p) && !gt.lineup.some((s) => s.player === p)) gt.bench.push(p);
  return gt;
}
