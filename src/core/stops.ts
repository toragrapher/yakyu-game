// 飛ばす途中で止まる出来事：どれで止まるかは、ユーザーが選べる
import { STOP_INJURY_DAYS, STOP_LOSING, STOPS, type StopKey } from '../config/owner';
import { fullName } from './labels';
import type { World } from './season/types';

export const stopOn = (w: World, key: StopKey): boolean => w.stops?.[key] ?? STOPS.find((s) => s.key === key)!.on;
export function setStop(w: World, key: StopKey, on: boolean): void {
  (w.stops ??= {})[key] = on;
}

/** 止まるかどうかを調べるための控え（1日ごとに更新する） */
export interface StopMark {
  offers: Set<unknown>;
  waiting: Set<number>;
  hurt: Set<number>;
  feat: unknown;
  moments: number;
  omens: Set<number>;
  losing: number;
  requests: number;
  retiring: number;
  star: number;
}

const mine = (w: World) => w.players.filter((p) => p.teamId === w.userTeamId && !p.retired);
const losing = (w: World) => -Math.min(0, w.season.streak?.[w.userTeamId] ?? 0);

export function markStops(w: World): StopMark {
  const ps = mine(w);
  return {
    offers: new Set(w.trade?.offers ?? []),
    waiting: new Set(Object.values(w.talks ?? {}).filter((t) => t.status === 'waiting').map((t) => t.playerId)),
    hurt: new Set(ps.filter((p) => p.injury).map((p) => p.id)),
    feat: w.records?.feats[0], moments: w.moments?.length ?? 0,
    omens: new Set(ps.filter((p) => p.omen).map((p) => p.id)), losing: losing(w),
    requests: w.requests?.at(-1)?.id ?? 0, retiring: ps.filter((p) => p.retiring).length, star: starStep(w),
  };
}

const starStep = (w: World) => (w.season.allstar?.games ? 2 : w.season.allstar ? 1 : 0);
/** 控えの後に、止まる設定の出来事が起きていれば、その説明 */
export function stopReasons(w: World, m: StopMark): string[] {
  const out: string[] = [];
  const add = (key: StopKey, text: () => string | null | undefined | false) => { if (!stopOn(w, key)) return; const t = text(); if (t) out.push(t); };
  const ps = mine(w);
  const fresh = (w.moments ?? []).slice(m.moments);
  add('offer', () => (w.trade?.offers ?? []).some((o) => !m.offers.has(o)) && 'トレードの打診が届きました');
  add('reply', () => Object.values(w.talks ?? {}).some((t) => m.waiting.has(t.playerId) && t.status !== 'waiting') && '交渉の回答が届きました');
  add('request', () => { const x = w.requests?.at(-1); return x && x.id > m.requests && x.status === 'open' && `${x.name}から相談が来ています`; });
  add('request', () => { const l = ps.filter((p) => p.retiring); return l.length > m.retiring && `${l.map(fullName).join('、')}が、今季限りでの引退を表明しました`; });
  add('allstar', () => { const n = starStep(w); return n > m.star && (n === 2 ? 'オールスターが終わりました' : 'オールスターの出場選手が決まりました'); });
  add('injury', () => { const p = ps.find((x) => x.injury && x.injury.days >= STOP_INJURY_DAYS && !m.hurt.has(x.id)); return p && `${fullName(p)}が故障で離脱しました（約${p.injury!.days}日）`; });
  add('feat', () => { const f = w.records?.feats[0]; return f && f !== m.feat && f.text; });
  add('awake', () => { const x = fresh.find((y) => y.kind !== 'mvp' && y.kind !== 'farewell' && y.kind !== 'mentor'); return x && `${x.title}：${x.lines[0]}`; });
  add('omen', () => { const p = ps.find((x) => x.omen && !m.omens.has(x.id)); return p && `${fullName(p)}に、覚醒の前ぶれが出ています`; });
  add('mvp', () => { const x = fresh.find((y) => y.kind === 'mvp'); return x && `${x.lines[0]}が${x.title}に選ばれました`; });
  add('slump', () => m.losing < STOP_LOSING && losing(w) >= STOP_LOSING && `${losing(w)}連敗しています`);
  return out;
}
