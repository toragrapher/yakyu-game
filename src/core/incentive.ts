// 出来高払い：契約に付ける条件。達成した分を、年度を締めるときに払う
import { INCENTIVE_ATTACHMENT, INCENTIVES, type IncentiveKind } from '../config/relations';
import { clubPay } from './clubs';
import { nextYear } from './deal';
import { fullName } from './labels';
import type { Award, Incentive, World } from './season/types';
import type { Player } from './types';
import { DEFAULT_GAMES } from '../config/league';
import { seasonPlan } from './schedule/plan';

/** その選手に付けられる条件 */
export const incentiveKinds = (p: Player): IncentiveKind[] => (Object.keys(INCENTIVES) as IncentiveKind[]).filter((k) => { const who = INCENTIVES[k].who; return who === 'all' || (p.pitch ? (p.role === 'SP' ? who === 'sp' : who === 'rp') : who === 'bat'); });

/** 選手が年俸に換算して見る額 */
export const incentiveWorth = (x: Pick<Incentive, 'kind' | 'amount'> | undefined): number => (x ? x.amount * INCENTIVES[x.kind].belief : 0);

/** 今契約した選手が、最初の年に出られる試合の割合（オフと開幕前なら1） */
export const seasonPart = (w: World): number => (w.offseason ? 1 : Math.max(0.05, 1 - w.season.dayIndex / w.season.schedule.days.length));
/** その年に必要な数字（途中で入団した年は、残り試合に合わせて軽くする） */
export function needOf(kind: IncentiveKind, part = 1): number {
  return kind === 'title' ? 1 : Math.max(1, Math.ceil(INCENTIVES[kind].need * part));
}
/** 試合数の少ない設定では、その分だけ軽くする（標準の9割以上なら、そのまま）。オフの間は、来年の試合数で考える */
export function shortSeason(w: World): number {
  const games = w.offseason && w.config.games == null ? seasonPlan(w.config).games : w.season.schedule.planned ? w.season.schedule.games : DEFAULT_GAMES;
  return games >= DEFAULT_GAMES * 0.9 ? 1 : games / DEFAULT_GAMES;
}
const needNow = (w: World, p: Player, year: number) => needOf(p.incentive!.kind, (p.incentive!.from === year ? p.incentive!.part ?? 1 : 1) * shortSeason(w));
/** 今年の条件の説明 */
export const incentiveText = (w: World, p: Player): string => { const d = INCENTIVES[p.incentive!.kind]; return p.incentive!.kind === 'title' ? d.label : `一軍で${needNow(w, p, nextYear(w))}${d.unit}`; };

/** 契約に付ける。years は契約の年数 */
export function setIncentive(w: World, p: Player, x: Pick<Incentive, 'kind' | 'amount'> | undefined, years: number): void {
  const part = seasonPart(w);
  if (x && x.amount > 0) p.incentive = { kind: x.kind, amount: x.amount, from: nextYear(w), until: nextYear(w) + years - 1, ...(part < 1 ? { part } : {}) };
  else delete p.incentive;
}

/** 今年の数字 */
export function incentiveNow(w: World, p: Player, awards: Award[] = []): number {
  const s = w.season.stats.first[p.id];
  const k = p.incentive!.kind;
  if (k === 'title') return awards.filter((a) => a.playerId === p.id).length;
  if (!s) return 0;
  return k === 'pa' ? s.bat.pa : k === 'hr' ? s.bat.hr : k === 'ip' ? Math.floor(s.pitch.outs / 3) : s.pitch.g;
}
const active = (p: Player, year: number) => !!p.incentive && p.incentive.from <= year && p.incentive.until >= year;

/** これから払うかもしれない出来高（使える資金から先に引いておく） */
export const pendingIncentives = (w: World, teamId: number): number => { const y = nextYear(w); return w.players.reduce((s, p) => s + (p.teamId === teamId && !p.retired && active(p, y) ? p.incentive!.amount : 0), 0); };

/** 年度を締めるとき：達成した分を払う（表彰が決まった後に呼ぶ）。自球団の分は payUser で払う */
export function settleIncentives(w: World, awards: Award[], payUser: (label: string, amount: number) => void): void {
  const year = w.season.year;
  for (const p of w.players) {
    if (!p.incentive) continue;
    if (p.teamId != null && !p.retired && active(p, year) && incentiveNow(w, p, awards) >= needNow(w, p, year)) {
      p.attachment = Math.min(100, p.attachment + INCENTIVE_ATTACHMENT);
      if (p.teamId === w.userTeamId) payUser(`出来高払い（${fullName(p)}・${incentiveText(w, p)}）`, -p.incentive.amount);
      else clubPay(w, p.teamId, 'salary', -p.incentive.amount);
    }
    if (p.incentive.until <= year) delete p.incentive;
  }
}
