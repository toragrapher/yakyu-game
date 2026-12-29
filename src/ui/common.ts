// 画面で共通に使う部品
import { overall, rankOf } from '../core/ratings';
import type { Player, Team } from '../core/types';
import { POS_LABEL, ROLE_LABEL } from '../core/labels';

/** 勝ち負けの記号。白丸と黒丸は、暗い画面では白黒が逆に見えるので使わない */
export const resultMark = (r: 'W' | 'L' | 'T'): string => (r === 'W' ? '★' : r === 'L' ? '×' : '△');
export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export const rankBadge = (v: number) => `<span class="rank rank-${rankOf(v)}">${rankOf(v)}</span>`;

const COND: Record<number, [string, string]> = {
  5: ['絶好調', '⬆'], 4: ['好調', '↗'], 3: ['普通', '➡'], 2: ['不調', '↘'], 1: ['絶不調', '⬇'],
};
export function conditionIcon(p: Player): string {
  const [label, icon] = COND[p.condition] ?? COND[3];
  return `<span class="cond cond-${p.condition}" title="${label}">${icon}</span>`;
}
export function conditionLabel(p: Player): string {
  return COND[p.condition]?.[0] ?? '普通';
}

/** 疲労の表示（小さな棒） */
export function fatigueBar(p: Player): string {
  const v = Math.round(p.fatigue);
  const cls = v >= 60 ? 'hi' : v >= 30 ? 'mid' : 'lo';
  return `<span class="fat"><span class="fat-${cls}" style="width:${Math.min(100, v)}%"></span></span>`;
}

export function posShort(p: Player): string {
  return p.mainPos === 'P' ? ROLE_LABEL[p.role!] : POS_LABEL[p.mainPos];
}

/** 総合評価の数字（今の力）。将来性は数字では出さず、「将A」などのランクだけで表す */
export function overallBadge(p: Player): string {
  return `<span class="ovr" title="総合評価">総合<b>${Math.round(overall(p))}</b></span>`;
}

export function abilityLine(p: Player): string {
  return `${overallBadge(p)} ${abilityOnly(p)}`;
}

function abilityOnly(p: Player): string {
  if (p.pitch) {
    const a = p.pitch;
    return `速${rankBadge(a.velocity)}制${rankBadge(a.control)}変${rankBadge(a.breaking)}体${rankBadge(a.stamina)}`;
  }
  const b = p.bat;
  return `巧${rankBadge(b.contact)}長${rankBadge(b.power)}走${rankBadge(b.speed)}守${rankBadge(b.defense)}`;
}

/** 背景の色の上で読める文字の色（明るい色の上では黒） */
export function inkOn(color: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 165 ? '#14181f' : '#fff';
}

export function teamChip(t: Team | undefined): string {
  if (!t) return '?';
  return `<span class="chip" style="background:${t.colorMain};color:${inkOn(t.colorMain)}">${esc(t.shortName)}</span>`;
}
