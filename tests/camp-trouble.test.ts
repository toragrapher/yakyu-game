import { describe, expect, it } from 'vitest';
import { AUTUMN_TIRED } from '../src/config/autumn';
import { ROOKIE_NOW } from '../src/config/draft';
import { FAMILY_NAMES } from '../src/config/names';
import { abilitiesOf } from '../src/core/abilities';
import { scoutReport, startDraft } from '../src/core/draft';
import { shortName } from '../src/core/labels';
import { applyCamp, openAfterCamp, type CampTrouble } from '../src/core/offseason/camp';
import { overall } from '../src/core/ratings';
import { Rng } from '../src/core/rng';
import { createWorld } from '../src/core/season/advance';
import type { World } from '../src/core/season/types';

const world = (seed: number): World => {
  const w = createWorld(seed, { teamCounts: [6, 6], games: 60, interleague: { mode: 'none', games: 0 }, dh: [true, true], postseason: { teams: [3, 3], advantage: true } }, 2027, 1);
  w.finance!.balance = 1e8;
  return w;
};

describe('キャンプ', () => {
  it('まれに、けがや調整の失敗で能力が下がる。けがなら開幕に出遅れ、自球団の分は知らせる', () => {
    const w = world(1);
    const n = { hurt: 0, slump: 0, all: 0 };
    const rng = new Rng(3);
    for (let i = 0; i < 40; i++) {
      const before = new Map(w.players.map((p) => [p.id, { ...abilitiesOf(p) } as Record<string, number>]));
      const trouble: CampTrouble[] = [];
      expect(applyCamp(w, rng, 1, 'okinawa-park', trouble)).toBeNull();
      n.all += w.players.filter((p) => p.teamId === 1).length;
      for (const x of trouble) {
        if (x.days) n.hurt++; else n.slump++;
        const [a, b] = [before.get(x.player.id)!, abilitiesOf(x.player) as Record<string, number>];
        const down = Object.keys(b).filter((k) => b[k] < a[k]).length;
        expect(down).toBeGreaterThan(0);
        expect(down).toBeLessThanOrEqual(x.days ? 2 : 1);
        expect(Object.keys(b).every((k) => b[k] <= a[k])).toBe(true);
        expect(x.text).toContain('下がりました');
      }
      if (i === 39 && trouble.length) {
        openAfterCamp(w, trouble, '2028-03-28');
        expect(w.season.news.filter((x) => x.text.startsWith('【キャンプ】'))).toHaveLength(trouble.length);
        for (const x of trouble) expect(!!x.player.injury).toBe(x.days > 0);
      }
    }
    const rate = (n.hurt + n.slump) / n.all;
    expect(rate).toBeGreaterThan(0.015);
    expect(rate).toBeLessThan(0.06);
    expect(n.hurt).toBeGreaterThan(5);
    expect(n.slump).toBeGreaterThan(5);
  });

  it('教育リーグの疲れが残った選手は、キャンプの成果が小さい', () => {
    const w = world(2);
    const team = w.players.filter((p) => p.teamId === 1 && p.age <= 25);
    for (const p of team) for (const k of Object.keys(abilitiesOf(p))) (p.pitchCap ?? p.batCap as never as Record<string, number>)[k as never] = 100 as never;
    const gain = (tired: boolean) => {
      w.offseason = { autumn: { results: [], tired: tired ? team.map((p) => ({ id: p.id })) : [] } } as never;
      const sum = () => team.reduce((s, p) => s + Object.values(abilitiesOf(p)).reduce((a, b) => a + b, 0), 0);
      const a = sum();
      for (let i = 0; i < 3; i++) applyCamp(w, new Rng(i + 1), 1, 'okinawa-park');
      return sum() - a;
    };
    const normal = gain(false);
    const slow = gain(true);
    expect(normal).toBeGreaterThan(0);
    expect(slow).toBeLessThan(normal * (AUTUMN_TIRED.camp + 0.25));
  });
});

describe('ドラフト候補と名字', () => {
  it('即戦力がA以上の新人はめったにいない。報告の上端にも出ない', () => {
    const w = world(3);
    let star = 0;
    let regular = 0;
    for (let y = 0; y < 15; y++) {
      w.draft = null;
      const d = startDraft(w, 2100 + y);
      for (const p of d.candidates) {
        if (overall(p) >= 80) star++;
        else expect(scoutReport(d, p).now[1]).toBeLessThanOrEqual(Math.max(ROOKIE_NOW.seen, overall(p)) + 1e-6);
        if (overall(p) >= 60) regular++;
        const r = scoutReport(d, p).now;
        expect(r[0]).toBeLessThanOrEqual(overall(p) + 1e-6);
        expect(r[1]).toBeGreaterThanOrEqual(overall(p) - 1e-6);
      }
    }
    expect(star).toBeLessThanOrEqual(1);
    // 一軍で使える候補も、毎年何人かはいる
    expect(regular / 15).toBeGreaterThan(4);
  });

  it('名字は800以上あり、同じ球団の日本人選手で重なるのは数人まで', () => {
    expect(FAMILY_NAMES.length).toBeGreaterThan(800);
    for (const seed of [1, 2, 3]) {
      const w = world(seed);
      for (const t of w.teams) {
        const ps = w.players.filter((p) => p.teamId === t.id && !p.foreign);
        expect(ps.length - new Set(ps.map((p) => p.familyName)).size).toBeLessThanOrEqual(4);
      }
    }
  });

  it('同じ姓の選手がいるときだけ、見分けられるところまで名を足す', () => {
    const w = world(1);
    const [a, b, c] = w.players.filter((p) => !p.foreign).slice(0, 3).map((p) => ({ ...p }));
    Object.assign(a, { familyName: '佐藤', givenName: '翔太' });
    Object.assign(b, { familyName: '佐藤', givenName: '翔平' });
    Object.assign(c, { familyName: '雪村', givenName: '蓮' });
    expect(shortName(a, [a, b, c])).toBe('佐藤翔太');
    expect(shortName(b, [a, b, c])).toBe('佐藤翔平');
    expect(shortName(c, [a, b, c])).toBe('雪村');
  });
});
