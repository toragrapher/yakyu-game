// 球団の運営の記録を、自球団・他球団の区別なく取り出す
import type { AiClub, ClubState, World } from './season/types';

/** 球団の運営の記録（施設・コーチなど）。なければ undefined */
export function clubOf(w: World, teamId: number | null): ClubState | undefined {
  if (teamId == null) return undefined;
  return teamId === w.userTeamId ? w.club : w.clubs?.[teamId];
}

/** 他球団のお金を動かす（画面には出さない）。自球団には何もしない */
export function clubPay(w: World, teamId: number, kind: keyof AiClub['flow'], amount: number): void {
  const c = w.clubs?.[teamId];
  if (!c) return;
  c.balance += amount;
  c.flow[kind] += amount;
}
