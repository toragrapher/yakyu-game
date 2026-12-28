// ファンの増減の記録（自球団だけ）：理由ごとに、コア層とライト層の人数を年ごとにためる
import type { FanLog, Fans, World } from './season/types';

export type FanCause = 'win' | 'lose' | 'event' | 'ad' | 'local' | 'academy' | 'tv' | 'farewell' | 'honor' | 'naming' | 'care' | 'price' | 'move' | 'recover' | 'excess' | 'decay';
/** 画面に出す順と名前 */
export const FAN_CAUSES: readonly [FanCause, string][] = [
  ['win', '試合に勝った'], ['lose', '試合に負けた'], ['event', 'イベント試合'], ['ad', '広告'], ['local', '地域とのつながり'], ['academy', '少年野球アカデミー'], ['tv', '地元の局の放映'], ['farewell', '引退試合'], ['honor', '記録・表彰'],
  ['naming', '命名権を売った'], ['care', '選手の扱い'], ['price', '年間シート・会費の値段'],
  ['move', 'ライト層からコア層へ移った'], ['recover', '新しい年への期待で戻った'], ['excess', '増えすぎた分が離れた'], ['decay', 'コア層が自然に離れた'],
];

const fansOfUser = (w: World): Fans | undefined => w.fans?.[w.userTeamId];

/** 開幕のとき：記録を新しくする */
export function openFanLog(w: World): void {
  const f = fansOfUser(w);
  if (f) w.season.fanLog = { from: [f.core, f.light], by: {} };
}

/** 増減を足す（人数を変えた後に呼ぶ）。ほかの球団の分は記録しない */
export function noteFans(w: World, teamId: number, cause: FanCause, core: number, light: number): void {
  const f = fansOfUser(w);
  if (teamId !== w.userTeamId || !f || (!core && !light)) return;
  // 記録ができる前のセーブの途中の年は、ここから数え始める
  const log = (w.season.fanLog ??= { from: [f.core - core, f.light - light], by: {}, partial: true });
  const x = (log.by[cause] ??= [0, 0]);
  x[0] += core;
  x[1] += light;
}

export interface FanRow { cause: FanCause; label: string; core: number; light: number; }
/** 記録を、理由ごとの行にする（before を渡すと、そこからの差） */
export function fanRows(log: FanLog | undefined, before?: FanLog['by']): FanRow[] {
  return FAN_CAUSES.flatMap(([cause, label]) => {
    const [c, l] = log?.by[cause] ?? [0, 0];
    const [c0, l0] = before?.[cause] ?? [0, 0];
    return c - c0 || l - l0 ? [{ cause, label, core: c - c0, light: l - l0 }] : [];
  });
}
