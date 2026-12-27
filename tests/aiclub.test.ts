import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { INITIAL_FUNDS, SPONSOR_BASE } from '../src/config/budget';
import { SHARE } from '../src/config/revenue';
import { FIRST_TEAM_SIZE, ROSTER_LIMIT } from '../src/config/league';
import { availableFunds } from '../src/core/finance';
import { closeYear, runOffseasonAuto } from '../src/core/offseason/offseason';
import { ensureDraftCandidates, advanceDraft, beginRound1, submitRound1 } from '../src/core/draft';
import { advanceDays, createWorld } from '../src/core/season/advance';
import { runPostseason } from '../src/core/season/postseason';
import { rosterOf } from '../src/core/transfer';
import { playDraft } from './helpers';

const cfg = () => ({ teamCounts: [6, 6] as [number, number], games: null, interleague: { mode: 'period' as const, games: 18 }, dh: [true, true] as [boolean, boolean], postseason: { teams: [3, 3] as [number, number], advantage: true } });

describe('他球団の経営', () => {
  it('残高は、始まりの資金と1年の出入りの合計に一致する。年俸も1年分を払い終える', () => {
    const w = createWorld(4, cfg(), 2027);
    expect(w.clubs![w.userTeamId]).toBeUndefined();
    expect(Object.keys(w.clubs!).length).toBe(11);
    advanceDays(w, 99999);
    runPostseason(w);
    playDraft(w, 3, 0);
    closeYear(w);
    for (const c of Object.values(w.clubs!)) {
      expect(c.balance).toBe(INITIAL_FUNDS + Object.values(c.flow).reduce((a, b) => a + b, 0));
      expect(c.flow.game).toBeGreaterThan(200000);
      expect(c.flow.salary).toBeLessThan(-100000);
      expect(c.flow.sponsor).toBeGreaterThan(SPONSOR_BASE - SHARE.cap);
    }
  });

  it('お金がなければ、補強も工事もしない。それでも試合を組める人数は保つ', () => {
    const w = createWorld(5, cfg(), 2027, -1);
    advanceDays(w, 99999);
    runPostseason(w);
    for (const c of Object.values(w.clubs!)) c.balance = -2000000;
    ensureDraftCandidates(w);
    beginRound1(w);
    submitRound1(w, null);
    advanceDraft(w);
    const foreign = new Set(w.players.filter((p) => p.foreign).map((p) => p.id));
    runOffseasonAuto(w);
    for (const [id, c] of Object.entries(w.clubs!)) {
      expect(availableFunds(w, Number(id))).toBeLessThan(0);
      expect(Object.values(c.facilities).every((x) => x === 1)).toBe(true);
      expect(w.season.firstTeam[Number(id)].length).toBe(FIRST_TEAM_SIZE);
    }
    expect(w.players.filter((p) => p.foreign && p.teamId != null && !foreign.has(p.id)).length).toBe(0);
  });

  it('何年か続けても、支配下の上限と一軍の人数を保ち、施設に投資する球団が出る', () => {
    const w = createWorld(6, cfg(), 2027, -1);
    for (let y = 0; y < 3; y++) {
      advanceDays(w, 99999);
      runPostseason(w);
      runOffseasonAuto(w);
      for (const t of w.teams) {
        expect(rosterOf(w, t.id).length).toBeLessThanOrEqual(ROSTER_LIMIT);
        expect(w.season.firstTeam[t.id].length).toBe(FIRST_TEAM_SIZE);
      }
    }
    expect(Object.values(w.clubs!).some((c) => Object.values(c.facilities).some((x) => x > 1))).toBe(true);
    for (const c of Object.values(w.clubs!)) expect(c.balance).toBeGreaterThan(-500000);
  });

  it('他球団の経営は、画面にもお知らせにも出さない', () => {
    const w = createWorld(7, cfg(), 2027);
    advanceDays(w, 99999);
    runPostseason(w);
    playDraft(w, 3, 0);
    closeYear(w);
    const names = w.teams.filter((t) => t.id !== w.userTeamId).map((t) => t.name);
    expect(w.season.news.some((n) => names.some((x) => n.text.includes(x)) && /資金|施設|残高|コーチ/.test(n.text))).toBe(false);
    // 画面のファイルは、他球団の経営の記録を読まない（開発用の「自球団を選び直す」だけは作り直す）
    const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(dir, f.name)) : [join(dir, f.name)]));
    for (const f of files('src/ui').filter((x) => x.endsWith('.ts'))) {
      const rest = readFileSync(f, 'utf8').replace('w.clubs = undefined;', '');
      expect(/\.clubs\b|clubOf\(/.test(rest), f).toBe(false);
    }
  });
});
