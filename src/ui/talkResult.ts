// 交渉の結果の見せ方：結果の印、出した条件、条件ごとの反応
import { MAX_TRIES } from '../config/negotiation';
import type { ReplyMark, Talk, World } from '../core/season/types';
import { esc, teamChip } from './common';

type Result = Pick<Talk, 'status' | 'tries'> & { to?: number | null };
/** 結果の印：合意・話し合いを続けられる・ほかの球団・終わり */
export function resultOf(w: World, t: Result): { label: string; cls: string; big: string } {
  if (t.status === 'waiting') return { label: '回答待ち', cls: 'wait', big: '回答待ちです' };
  if (t.status === 'signed') return { label: '合意', cls: 'ok', big: '合意！ 入団が決まりました' };
  if (t.status === 'counter') return { label: `条件しだい（あと${MAX_TRIES - t.tries}回）`, cls: 'more', big: `条件しだいです。あと${MAX_TRIES - t.tries}回、条件を出し直せます` };
  const club = t.to != null && t.to !== w.userTeamId ? w.teams.find((x) => x.id === t.to) : undefined;
  return club ? { label: `${club.shortName}と契約`, cls: 'other', big: `${club.name}に決まりました` } : { label: '交渉終了', cls: 'ng', big: '交渉は終わりました' };
}
export const resultBadge = (w: World, t: Result): string => { const r = resultOf(w, t); return `<span class="tk-badge ${r.cls}">${esc(r.label)}</span>`; };

const CLS = { '◎': 'best', '○': 'good', '△': 'so', '×': 'bad' } as const;
/** 条件ごとの反応 */
export const marksHtml = (marks?: ReplyMark[]): string => (marks?.length ? `<div class="tk-marks">${marks.map((m) => `<span class="${CLS[m.mark]}"><b>${m.mark}</b>${m.label}</span>`).join('')}</div>` : '');
/** 入団した球団の印（決まったときだけ） */
export const joinedTeam = (w: World, t: Talk): string => (t.to != null && t.to !== w.userTeamId ? teamChip(w.teams.find((x) => x.id === t.to)) : '');
