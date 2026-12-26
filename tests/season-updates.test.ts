import { describe, expect, it } from 'vitest';
import { MIN_SALARY_ROSTER } from '../src/config/budget';
import { MAX_TRIES } from '../src/config/negotiation';
import { fanRows } from '../src/core/fanLog';
import { yearEndFans } from '../src/core/gate';
import { aiPromote, promoteIkusei } from '../src/core/ikusei';
import { processTalks, replyMarks, sendOffer, wishOf } from '../src/core/negotiation';
import { refreshForeignPool } from '../src/core/foreign';
import { Rng } from '../src/core/rng';
import { advanceDay, createWorld } from '../src/core/season/advance';
import { canPromote } from '../src/core/season/roster';
import type { World } from '../src/core/season/types';
import { endSkip, startSkip } from '../src/core/skipSummary';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: null, interleague: { mode: 'none' as const, games: 0 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });
const world = (seed: number) => { const w = createWorld(seed, cfg(), 2027, 1); w.finance!.balance = 9000000; return w; };
const nextDate = (w: World) => w.season.schedule.days[Math.min(w.season.dayIndex, w.season.schedule.days.length - 1)].date;
const until = (w: World, date: string) => { while (nextDate(w) < date) advanceDay(w); };
/** 支配下の枠を1つ空ける */
const room = (w: World, teamId: number) => { const p = w.players.filter((x) => x.teamId === teamId && x.contract === 'roster' && x.level === 'farm').at(-1)!; p.retired = true; p.teamId = null; };

describe('助っ人との交渉の結果', () => {
  const setup = (seed: number) => { const w = world(seed); refreshForeignPool(w, new Rng(1)); room(w, 1); advanceDay(w); return w; };
  it('シーズン中でも、合意の結果・出した条件・反応が残り、発表にも出る', () => {
    const w = setup(1);
    const id = w.foreign!.candidates[0].id;
    const wish = wishOf(w, id);
    expect(sendOffer(w, new Rng(2), id, { salary: wish.salary * 2, years: wish.years, bonus: wish.bonus, firstTeam: true })).toBeNull();
    processTalks(w, new Rng(3), w.talks![id].due);
    const t = w.talks![id];
    expect([t.status, t.to, t.closed]).toEqual(['signed', 1, t.due]);
    expect(t.marks!.find((m) => m.label === '年俸')!.mark).toBe('◎');
    expect(w.foreign!.candidates.some((p) => p.id === id)).toBe(false);
    expect(w.season.events).toHaveLength(1);
    expect(w.season.events![0]).toMatchObject({ kind: 'foreign', to: 1, mine: true, status: 'signed', terms: t.terms });
  });

  it('条件が足りないと、何が足りないかと、あと何回出し直せるかがわかる', () => {
    const w = setup(2);
    const id = w.foreign!.candidates[1].id;
    const wish = wishOf(w, id);
    expect(replyMarks(w, id, { ...wish, salary: wish.salary * 0.5 }).find((m) => m.label === '年俸')!.mark).toBe('×');
    sendOffer(w, new Rng(2), id, { ...wish, salary: Math.round(wish.salary * 0.86) });
    processTalks(w, new Rng(3), w.talks![id].due);
    const e = w.season.events![0];
    expect(e.to).toBeNull();
    expect(['counter', 'over']).toContain(e.status);
    expect(e.tries).toBeLessThan(MAX_TRIES);
    expect(e.marks!.some((m) => m.mark === '△' || m.mark === '×')).toBe(true);
  });

  it('待っている間にほかの球団に決まったら、その球団の名前がわかる', () => {
    const w = setup(3);
    const p = w.foreign!.candidates[0];
    sendOffer(w, new Rng(2), p.id, wishOf(w, p.id));
    w.foreign!.candidates = w.foreign!.candidates.filter((x) => x !== p);
    p.teamId = 5;
    w.players.push(p);
    processTalks(w, new Rng(3), w.talks![p.id].due);
    expect(w.talks![p.id].to).toBe(5);
    expect(w.talks![p.id].message).toContain(w.teams.find((t) => t.id === 5)!.name);
    expect(w.season.events![0].bidders).toEqual([1, 5]);
  });
});

describe('育成選手の支配下登録（シーズン中）', () => {
  const ikusei = (w: World, teamId = 1) => w.players.find((p) => p.teamId === teamId && p.contract === 'ikusei')!;
  it('7月31日まで上げられ、一軍に登録できるようになる。8月からは上げられない', () => {
    const w = world(4);
    room(w, 1);
    advanceDay(w);
    const p = ikusei(w);
    expect(canPromote(w, p, nextDate(w))).toContain('育成');
    expect(promoteIkusei(w, p.id)).toBeNull();
    expect(p.contract).toBe('roster');
    expect(p.salary).toBeGreaterThanOrEqual(MIN_SALARY_ROSTER);
    expect(p.no!).toBeLessThan(100);
    expect(canPromote(w, p, nextDate(w)) ?? '').not.toContain('育成');
    expect(w.season.news.some((n) => n.text.startsWith('【支配下】'))).toBe(true);
    room(w, 1);
    until(w, '2027-07-31');
    if (nextDate(w) === '2027-07-31') expect(promoteIkusei(w, ikusei(w).id)).toBeNull();
    until(w, '2027-08-01');
    expect(promoteIkusei(w, ikusei(w).id)).toContain('7月31日');
  });

  it('支配下が70人いっぱいなら上げられず、他球団の選手は上げられない', () => {
    const w = world(5);
    const spare = w.players.filter((p) => p.teamId === 3 && p.contract === 'roster').slice(0, 70);
    let n = w.players.filter((p) => p.teamId === 1 && p.contract === 'roster').length;
    for (const p of spare) if (n < 70) { p.teamId = 1; n++; }
    expect(promoteIkusei(w, ikusei(w).id)).toContain('70人まで');
    expect(promoteIkusei(w, ikusei(w, 2).id)).toContain('自球団');
  });

  it('他球団も期限までは力のある育成選手を上げ、期限の後は上げない', () => {
    const w = world(6);
    const p = ikusei(w, 2);
    for (const k of ['contact', 'power', 'speed', 'defense'] as const) p.bat[k] = 90;
    if (p.pitch) for (const k of ['velocity', 'control', 'breaking', 'stamina'] as const) p.pitch[k] = 90;
    room(w, 2);
    aiPromote(w, '2027-08-01');
    expect(p.contract).toBe('ikusei');
    aiPromote(w, '2027-07-01');
    expect(p.contract).toBe('roster');
  });
});

describe('ファンの動きの記録', () => {
  it('理由ごとの合計が、実際の増減と1人もずれない。飛ばした間だけの差も出せる', () => {
    const w = world(7);
    const [c0, l0] = [w.fans![1].core, w.fans![1].light];
    for (let i = 0; i < 20; i++) advanceDay(w);
    const start = startSkip(w);
    for (let i = 0; i < 40; i++) advanceDay(w);
    const sum = endSkip(w, start);
    const total = (rows: { core: number; light: number }[]) => rows.reduce((a, r) => [a[0] + r.core, a[1] + r.light], [0, 0]);
    expect(total(fanRows(w.season.fanLog))).toEqual([w.fans![1].core - c0, w.fans![1].light - l0]);
    expect(total(sum.fans.rows)).toEqual([sum.fans.to[0] - sum.fans.from[0], sum.fans.to[1] - sum.fans.from[1]]);
    expect(sum.fans.rows.map((r) => r.cause)).toEqual(expect.arrayContaining(['win', 'lose']));
    expect(sum.fans.moveSoon).toBeGreaterThan(0);
  });

  it('年度を締めると、ライト層からコア層への移行が同じ人数で出る', () => {
    const w = world(8);
    advanceDay(w);
    w.season.fanLog!.by = {};
    const f = { ...w.fans![1] };
    yearEndFans(w);
    const rows = fanRows(w.season.fanLog);
    const move = rows.find((r) => r.cause === 'move')!;
    expect(move.core).toBeGreaterThan(0);
    expect(move.light).toBe(-move.core);
    expect(rows.reduce((a, r) => a + r.core, 0)).toBe(w.fans![1].core - f.core);
    expect(rows.reduce((a, r) => a + r.light, 0)).toBe(w.fans![1].light - f.light);
  });
});
