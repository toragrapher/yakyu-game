import { describe, expect, it } from 'vitest';
import { FRIEND_MAX, FRIEND_SCORE, FRIEND_YEARS, HONOR_YEAR_MAX } from '../src/config/honors';
import { abilitiesOf } from '../src/core/abilities';
import { playAllstar, selectAllstars } from '../src/core/allstar';
import { fitNotes, omenChance } from '../src/core/awakening';
import { friendScore, friendsOn, honor, honorAwards } from '../src/core/honors';
import { computeAwards } from '../src/core/offseason/awards';
import { advanceDays, createWorld } from '../src/core/season/advance';
import type { World } from '../src/core/season/types';

const world = (seed: number): World => createWorld(seed, { teamCounts: [6, 6], games: 60, interleague: { mode: 'none', games: 0 }, dh: [true, true], postseason: { teams: [3, 3], advantage: true } }, 2027, 1);
const total = (w: World, id: number) => Object.values(abilitiesOf(w.players.find((p) => p.id === id)!)).reduce((a, b) => a + b, 0);

describe('記録・表彰の効果', () => {
  it('能力が少し伸び、ファンが増える。伸びは1年の上限まで。上限に届いた選手は、能力上限も上がる', () => {
    const w = world(1);
    for (const team of [1, 2]) {
      const p = w.players.find((x) => x.teamId === team && !x.pitch)!;
      p.batCap.contact = p.bat.contact = 80;
      const before = total(w, p.id);
      const fans = { ...w.fans![team] };
      expect(honor(w, 'title', p, team, '首位打者')).toMatch(/^巧打\+[12]・ファン\+/);
      expect(p.bat.contact).toBeGreaterThan(80);
      expect(p.batCap.contact).toBe(p.bat.contact);
      expect(w.fans![team].light).toBeGreaterThan(fans.light);
      expect(w.fans![team].core).toBeGreaterThan(fans.core);
      for (let i = 0; i < 10; i++) honor(w, 'mvp', p, team, 'MVP', `${i}`);
      expect(total(w, p.id) - before).toBe(HONOR_YEAR_MAX);
      w.season.year++;
      honor(w, 'mvp', p, team, 'MVP');
      expect(total(w, p.id) - before).toBeGreaterThan(HONOR_YEAR_MAX);
      w.season.year--;
      delete p.honor;
    }
    // 自球団の増えたファンは、理由の分かる形で残る
    expect(w.season.fanLog!.by.honor![1]).toBeGreaterThan(0);
  });

  it('タイトルの効果は全球団に起き、知らせるのは自球団だけ', () => {
    const w = world(2);
    advanceDays(w, 40);
    const awards = computeAwards(w);
    const before = new Map(awards.map((a) => [a.playerId, total(w, a.playerId)]));
    for (const a of awards) delete w.players.find((p) => p.id === a.playerId)!.honor;
    const news = w.season.news.length;
    honorAwards(w, awards, '2027-11-01');
    for (const [id, b] of before) expect(total(w, id)).toBeGreaterThan(b);
    expect(w.season.news.length - news).toBe(awards.filter((a) => a.teamId === w.userTeamId).length);
  });
});

describe('オールスターの補充', () => {
  it('選ばれた選手が当日までに次々とけがをしても、補充の選手で9人のオーダーと投手をそろえて行える', () => {
    const w = world(4);
    w.season.schedule.allstar ??= ['2027-07-20', '2027-07-21'];
    advanceDays(w, 30);
    delete w.season.allstar;
    selectAllstars(w, '2027-07-01');
    const l = w.season.allstar!.leagues[0];
    const ids = [...l.voted.map((x) => x.id), ...l.picked, ...Object.values(l.club)];
    const picked = ids.map((id) => w.players.find((p) => p.id === id)!);
    // 野手は5人、投手は1人だけ残す
    for (const p of [...picked.filter((x) => !x.pitch).slice(5), ...picked.filter((x) => x.pitch).slice(1)]) p.injury = { name: '肉離れ', until: '2027-09-01' } as unknown as NonNullable<typeof p.injury>;
    const games = playAllstar(w);
    expect(games.length).toBe(2);
    for (const g of games) for (const t of [g.away, g.home]) {
      expect(t.lineup.length).toBe(9);
      expect(new Set(t.lineup.map((s) => s.player.id)).size).toBe(9);
      expect([...t.lineup.map((s) => s.player), t.starter].every((p) => !p.injury)).toBe(true);
    }
  });
});

describe('オールスターでの交流', () => {
  const w = world(3);
  w.season.schedule.allstar ??= ['2027-07-20', '2027-07-21'];
  advanceDays(w, 30);
  delete w.season.allstar;
  selectAllstars(w, '2027-07-01');
  const before = new Map(w.players.map((p) => [p.id, total(w, p.id)]));
  playAllstar(w);
  const leagues = w.season.allstar!.leagues;
  const chosen = leagues.flatMap((l) => [...l.voted.map((x) => x.id), ...l.picked]);
  const club = leagues.flatMap((l) => Object.values(l.club));

  it('投票か成績で選ばれた選手だけが交流し、何人かが成長する。球団推薦の選手には起きない', () => {
    for (const id of chosen) expect(w.players.find((p) => p.id === id)!.mates).toContain(2027);
    for (const id of club) { expect(w.players.find((p) => p.id === id)!.mates).toBeUndefined(); expect(total(w, id)).toBe(before.get(id)); }
    const up = chosen.filter((id) => total(w, id) > before.get(id)!).length;
    expect(up).toBeGreaterThan(2);
    expect(up).toBeLessThan(chosen.length * 0.7);
    for (const p of w.players) if (!chosen.includes(p.id)) expect(total(w, p.id)).toBe(before.get(p.id));
    const p = w.players.find((x) => chosen.includes(x.id) && omenChance(w, x) > 0)!;
    const now = omenChance(w, p);
    const keep = p.mates;
    delete p.mates;
    expect(omenChance(w, p)).toBeLessThan(now);
    p.mates = keep;
  });

  it('一緒に出た選手のいる球団は、移籍の交渉で有利になる。人数の上限があり、年がたつと消える', () => {
    const p = w.players.find((x) => chosen.includes(x.id) && x.teamId !== 1)!;
    const other = w.players.find((x) => !chosen.includes(x.id) && x.teamId === p.teamId)!;
    const n = friendsOn(w, p, 1).length;
    const extra = w.players.filter((x) => x.teamId === 1 && !x.mates).slice(0, 5);
    for (const x of extra) x.mates = [2027];
    expect(friendsOn(w, p, 1).length).toBe(n + 5);
    expect(friendScore(w, p, 1)).toBeCloseTo(FRIEND_SCORE * FRIEND_MAX);
    expect(friendScore(w, other, 1)).toBe(0);
    expect(friendScore(w, p, p.teamId!)).toBe(0);
    expect(fitNotes(w, p, 1).some((x) => x.good && x.text.includes('交流'))).toBe(true);
    w.season.year += FRIEND_YEARS;
    expect(friendScore(w, p, 1)).toBe(0);
    w.season.year -= FRIEND_YEARS;
  });
});
