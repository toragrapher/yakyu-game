// 手で決めた打順を守る：けがや降格で抜けた選手の枠だけを、控えから埋める（ほかの選手の打順と守備位置は動かさない）
import { LINEUP_KEEP_MIN } from '../../config/league';
import type { PlayBonus } from '../priority';
import { fillSlots } from '../sim/lineup';
import type { LineupPos } from '../sim/types';
import type { Player } from '../types';
import { lineupProblem } from './lineupCheck';

export interface PlannedSlot { player: Player; pos: LineupPos; }

/** fielders は、今日使える一軍の野手。形がおかしいか、残っている選手が少なすぎれば null（自動で組む） */
export function lineupPlan(setting: { playerId: number; pos: LineupPos }[] | null | undefined, fielders: Player[], prefer?: PlayBonus): PlannedSlot[] | null {
  if (!setting || lineupProblem(setting, new Set(setting.map((x) => x.playerId)))) return null;
  const byId = new Map(fielders.map((p) => [p.id, p]));
  const slots = setting.map((x) => ({ player: byId.get(x.playerId) ?? null, pos: x.pos }));
  if (slots.filter((x) => x.player).length < LINEUP_KEEP_MIN) return null;
  return fillSlots(slots, fielders, prefer);
}
