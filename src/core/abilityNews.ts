// 自球団の選手の能力・総合の変化を、1人1行のニュースにする
import { ABILITY_NAME, abilitiesOf } from './abilities';
import { fullName } from './labels';
import { overall, rankOf } from './ratings';
import type { World } from './season/types';
import type { Player } from './types';

type Snapshot = Map<number, { ab: Record<string, number>; ovr: number }>;

/** 今の能力を控える（変化の前に呼ぶ） */
export function snapshotAbilities(w: World): Snapshot {
  const out: Snapshot = new Map();
  for (const p of w.players) if (p.teamId === w.userTeamId && !p.retired) out.set(p.id, { ab: { ...abilitiesOf(p) }, ovr: overall(p) });
  return out;
}

/** 変化を文にする（例：巧打62→63(C→B)、総合58→59）。変わっていなければ null */
export function describeChange(p: Player, before: { ab: Record<string, number>; ovr: number }): { text: string; up: boolean } | null {
  const now = abilitiesOf(p);
  const parts: string[] = [];
  let sum = 0;
  for (const [k, b0] of Object.entries(before.ab)) {
    const b = Math.round(b0);
    const a = Math.round(now[k]);
    if (a === b) continue;
    sum += a - b;
    const [rb, ra] = [rankOf(b0), rankOf(now[k])];
    parts.push(`${ABILITY_NAME[k as keyof typeof ABILITY_NAME]}${b}→${a}${rb === ra ? '' : `(${rb}→${ra})`}`);
  }
  if (!parts.length) return null;
  const diff = overall(p) - before.ovr;
  const [o0, o1] = [Math.round(before.ovr), Math.round(overall(p))];
  parts.push(o0 === o1 ? `総合${o1}のまま` : `総合${o0}→${o1}`);
  return { text: `${fullName(p)}：${parts.join('、')}`, up: diff === 0 ? sum > 0 : diff > 0 };
}

/** 変わった全員のニュースと、人数のまとめを出す。label は「6月」「キャンプ」など */
export function reportAbilityChanges(w: World, before: Snapshot, date: string, label: string): void {
  const rows = w.players.flatMap((p) => {
    const b = before.get(p.id);
    const c = b && describeChange(p, b);
    return c ? [{ ...c, size: Math.abs(overall(p) - b.ovr) }] : [];
  });
  if (!rows.length) return;
  const ups = rows.filter((r) => r.up).sort((a, b) => b.size - a.size);
  const downs = rows.filter((r) => !r.up).sort((a, b) => b.size - a.size);
  // 新しいものが上に並ぶので、まとめ・伸びた選手・衰えた選手の順に見えるように入れる
  w.season.news.unshift(
    { date, text: `【能力】${label}の成長 ${ups.length}人・衰え ${downs.length}人`, kind: 'ability' },
    ...ups.map((r) => ({ date, text: r.text, kind: 'up' as const })),
    ...downs.map((r) => ({ date, text: r.text, kind: 'down' as const })),
  );
}
