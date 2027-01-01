import { describe, expect, it } from 'vitest';
import { closeYear, startNextSeason, syncFirstYear } from '../src/core/offseason/offseason';
import { emptyCoaches, markOffTodo, OFF_TODOS, offTodoLeft, offTodoProblem, offTodos, offTodoWarning } from '../src/core/offTodo';
import { chooseSponsor, chooseTv } from '../src/core/revenue';
import { advanceDay, createWorld } from '../src/core/season/advance';
import { advancePostseasonDay, startPostseason } from '../src/core/season/postseason';
import type { World } from '../src/core/season/types';
import { fireCoach } from '../src/core/training';
import { playDraft } from './helpers';

const cfg = () => ({ teamCounts: [4, 4] as [number, number], games: 30, interleague: { mode: 'none' as const, games: 0 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [2, 2] as [number, number], advantage: true } });
/** 1年を戦って、年度を締めた所まで進める */
const closed = (seed: number): World => {
  const w = createWorld(seed, cfg(), 2027, 1);
  w.finance!.balance = 900000;
  while (!w.season.finished) advanceDay(w);
  startPostseason(w);
  while (!w.season.postseason!.finished) advancePostseasonDay(w);
  playDraft(w, 4, 0);
  closeYear(w);
  return w;
};

/** いつも出る項目（利益の還元は、利益が残った年だけ） */
const ALWAYS = OFF_TODOS.map((x) => x.key).filter((x) => x !== 'return');

describe('オフの準備', () => {
  const w = closed(5);
  // 利益の還元は、利益が残った年だけ出る
  w.owner!.profit!.amount = 100000;
  it('年度を締めると、項目が全部残っている。シーズン中は何も出さない', () => {
    expect(offTodoLeft(w).map((x) => x.key)).toEqual(OFF_TODOS.map((x) => x.key));
    expect(offTodoProblem(w)).toContain('コーチの入れ替え');
    expect(offTodos(createWorld(1, cfg(), 2027, 1))).toEqual([]);
  });

  it('全部完了にすると開幕へ進める。取り消すと、また進めない', () => {
    for (const x of OFF_TODOS) { expect(offTodoProblem(w)).not.toBeNull(); markOffTodo(w, x.key, true); }
    expect(offTodoProblem(w)).toBeNull();
    markOffTodo(w, 'park', true);
    expect(w.offseason!.done).toHaveLength(OFF_TODOS.length);
    markOffTodo(w, 'park', false);
    expect(offTodoLeft(w).map((x) => x.key)).toEqual(['park']);
    expect(offTodoProblem(w)).toContain('球場の改修');
  });

  it('契約を選んでいないとき、コーチの枠が空いているときは、完了の前に知らせる', () => {
    expect(offTodoWarning(w, 'contract')).toContain('放映権とスポンサー');
    chooseTv(w, 'national');
    expect(offTodoWarning(w, 'contract')).toContain('スポンサーの契約');
    chooseSponsor(w, 0);
    expect(offTodoWarning(w, 'contract')).toBeNull();
    expect(emptyCoaches(w)).toEqual([]);
    expect(offTodoWarning(w, 'coach')).toBeNull();
    fireCoach(w, 'batting');
    expect(offTodoWarning(w, 'coach')).toContain('打撃コーチ');
    expect(offTodoWarning(w, 'ticket')).toBeNull();
  });

  it('途中のセーブ（完了の記録がない）は全部残っている。保存しても完了は消えず、次の年は最初からになる', () => {
    const old = structuredClone(w);
    delete old.offseason!.done;
    expect(offTodoLeft(old)).toHaveLength(OFF_TODOS.length);
    const kept = JSON.parse(JSON.stringify(w)) as World;
    expect(offTodoLeft(kept).map((x) => x.key)).toEqual(['park']);
    startNextSeason(kept);
    expect(offTodos(kept)).toEqual([]);
    while (!kept.season.finished) advanceDay(kept);
    startPostseason(kept);
    while (!kept.season.postseason!.finished) advancePostseasonDay(kept);
    playDraft(kept, 4, 0);
    closeYear(kept);
    kept.owner!.profit!.amount = 0;
    expect(offTodoLeft(kept).map((x) => x.key)).toEqual(ALWAYS);
  });

  it('球団設立の年も同じ。ドラフトから戦力の整理に進んでも、完了は残る', () => {
    const f = createWorld(9, cfg(), 2027, 1, true);
    expect(f.offseason?.firstYear).toBe(true);
    expect(offTodoLeft(f).map((x) => x.key)).toEqual(ALWAYS);
    markOffTodo(f, 'coach', true);
    playDraft(f, 4, 0);
    syncFirstYear(f);
    expect(f.offseason!.phase).toBe('roster');
    expect(offTodoLeft(f)).toHaveLength(ALWAYS.length - 1);
  });
});
