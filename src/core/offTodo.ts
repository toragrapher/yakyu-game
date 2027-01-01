// オフの準備：オフ（年度を締めてから開幕まで）の間にしかできないことの一覧と、完了の印。
// 全部に完了の印が付くまで、画面では開幕へ進めない（試合や成長の計算には関係しない）
import { COACH_DEFS } from '../config/coach';
import { returnOffer } from './owner';
import { pendingContracts } from './revenue';
import type { OffTodoKey, World } from './season/types';

export const OFF_TODOS: readonly { key: OffTodoKey; name: string }[] = [
  { key: 'coach', name: 'コーチの入れ替え' },
  { key: 'park', name: '球場の改修・新球場' },
  { key: 'contract', name: '放映権・スポンサー・命名権' },
  { key: 'fans', name: '年間シート・会費・広告・地域・アカデミー' },
  { key: 'ticket', name: 'チケットの値段' },
  { key: 'return', name: 'オーナーへの利益還元' },
];

export interface OffTodo { key: OffTodoKey; name: string; done: boolean; }

/** 今の項目と、完了したか（オフでなければ空） */
export function offTodos(w: World): OffTodo[] {
  const off = w.offseason;
  if (!off || w.tenure?.fired) return [];
  return OFF_TODOS.filter((x) => (x.key === 'coach' ? !!w.club?.coaches : x.key === 'return' ? !!returnOffer(w) : !!w.finance)).map((x) => ({ ...x, done: !!off.done?.includes(x.key) }));
}
/** まだ完了していない項目 */
export const offTodoLeft = (w: World): OffTodo[] => offTodos(w).filter((x) => !x.done);

/** 完了の印を付ける・外す */
export function markOffTodo(w: World, key: OffTodoKey, done: boolean): void {
  const off = w.offseason;
  if (!off) return;
  const rest = (off.done ?? []).filter((x) => x !== key);
  off.done = done ? [...rest, key] : rest;
}

/** 空いているコーチの役割の名前 */
export const emptyCoaches = (w: World): string[] => COACH_DEFS.filter((d) => !w.club?.coaches?.[d.kind]).map((d) => d.name);

/** 完了の前に確かめたいこと（なければ null） */
export function offTodoWarning(w: World, key: OffTodoKey): string | null {
  if (key === 'return') return 'オーナーへの利益還元を、まだしていません。';
  if (key === 'coach') {
    const empty = emptyCoaches(w);
    return empty.length ? `${empty.join('・')}が空いています。空いたままだと、担当する能力が伸びにくくなります（ヘッドコーチは、采配との相性がなくなります）。` : null;
  }
  if (key === 'contract') {
    const wait = pendingContracts(w);
    return wait.length ? `${wait.join('と')}の契約を、まだ選んでいません。このまま開幕すると、1年だけの「おまかせ」の契約になります（額は少し下がります）。` : null;
  }
  return null;
}

/** 開幕へ進めない理由（全部完了していれば null） */
export function offTodoProblem(w: World): string | null {
  const left = offTodoLeft(w);
  return left.length ? `オフの準備が残っています：${left.map((x) => x.name).join('、')}` : null;
}
