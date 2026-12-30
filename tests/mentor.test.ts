import { describe, expect, it } from 'vitest';
import { MENTOR } from '../src/config/mentor';
import { abilitiesOf } from '../src/core/abilities';
import { addAlumni } from '../src/core/farewell';
import { lessonsOf, mentorSkill, teach } from '../src/core/mentor';
import { Rng } from '../src/core/rng';
import { advanceDays, createWorld } from '../src/core/season/advance';

const base = () => createWorld(11, { teamCounts: [6, 6], games: 138, interleague: { mode: 'none', games: 0 }, dh: [true, true], postseason: { teams: [3, 3], advantage: true } }, 2027, 1);

describe('ベテランの指導', () => {
  it('32歳以上が、同じポジションの24歳以下に、得意な能力を教える', () => {
    const w = base();
    const all = w.teams.flatMap((t) => lessonsOf(w, t.id));
    expect(all.length).toBeGreaterThan(0);
    for (const { vet, young, key } of all) {
      expect(vet.teamId).toBe(young.teamId);
      expect(vet.age).toBeGreaterThanOrEqual(MENTOR.age);
      expect(young.age).toBeLessThanOrEqual(MENTOR.young);
      expect([!!vet.pitch, vet.mainPos === 'C', vet.mainPos === 'OF']).toEqual([!!young.pitch, young.mainPos === 'C', young.mainPos === 'OF']);
      expect(abilitiesOf(vet)[key]).toBeGreaterThanOrEqual(MENTOR.ability);
      expect(vet.foreign || young.foreign || vet.injury || young.injury).toBeFalsy();
    }
  });

  it('1つの能力だけが1〜2伸び、教えた選手と能力上限は超えない。教わるのは1年に1回まで', () => {
    const w = base();
    const rng = new Rng(5);
    let ok = 0;
    let n = 0;
    for (const t of w.teams) for (let l = lessonsOf(w, t.id)[0]; l; l = lessonsOf(w, t.id)[0]) {
      const before = { ...abilitiesOf(l.young) };
      const vet = { ...abilitiesOf(l.vet) };
      const cap = (l.young.pitchCap ?? l.young.batCap) as unknown as Record<string, number>;
      const hit = teach(w, rng, l, '2027-05-01');
      n++;
      if (hit) ok++;
      const now = abilitiesOf(l.young);
      for (const [k, v] of Object.entries(before)) {
        if (k !== l.key || !hit) expect(now[k]).toBe(v);
        else { expect(now[k]).toBeGreaterThan(v); expect(now[k]).toBeLessThanOrEqual(Math.min(v + 2, cap[k], vet[k])); }
      }
      expect(abilitiesOf(l.vet)).toEqual(vet);
      expect(lessonsOf(w, t.id).some((x) => x.young === l.young)).toBe(false);
    }
    expect(n).toBeGreaterThan(20);
    expect(ok / n).toBeGreaterThan(0.45);
    expect(ok / n).toBeLessThan(0.95);
    // 画面とお知らせに出るのは、自球団の分だけ
    const mine = new Set(w.players.filter((p) => p.teamId === 1).map((p) => p.id));
    expect(w.moments!.every((m) => m.kind === 'mentor' && mine.has(m.playerId))).toBe(true);
  });

  it('1年を通して、全球団でときどき起きる', () => {
    const w = base();
    advanceDays(w, 999);
    const got = w.players.filter((p) => p.lesson === 2027);
    expect(got.length).toBeGreaterThan(5);
    expect(got.length).toBeLessThan(w.teams.length * 4);
    expect(new Set(got.map((p) => p.teamId)).size).toBeGreaterThan(3);
  });

  it('教えるのがうまかった選手は、実績が少なくてもコーチの候補になり、育成力も高い', () => {
    const make = (taught: number) => {
      const w = base();
      const p = w.players.find((x) => x.teamId === 1 && !x.foreign && x.age >= 32)!;
      Object.assign(p, { proYears: 12, taught, past: undefined, years: [], stars: [] });
      addAlumni(w, new Rng(3), [{ player: p, team: 1 }]);
      return { skill: w.alumni?.find((a) => a.coach.ex?.playerId === p.id)?.coach.skill, p };
    };
    expect(make(0).skill).toBeUndefined();
    expect(make(3).skill).toBeGreaterThan(0);
    expect(mentorSkill(make(3).p)).toBe(9);
    expect(mentorSkill(make(9).p)).toBe(9);
  });
});
