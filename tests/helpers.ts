// テスト用：ドラフトや球団設立の年を自動で進める
import { ROSTER_LIMIT } from '../src/config/league';
import { advanceDraft, available, beginRound1, currentTeam, drawLottery, passRound1, scoutReport, submitRound1, userPass, userPick, widthFactor } from '../src/core/draft';
import { finishCamp, finishRoster, releasePlayer, syncFirstYear, userRosterCount } from '../src/core/offseason/offseason';
import { overall, potentialOverall } from '../src/core/ratings';
import { availableFunds } from '../src/core/finance';
import type { Player } from '../src/core/types';
import type { World } from '../src/core/season/types';
import { autoFillTryout } from '../src/core/tryout';
import { answerAbroad, openAsks } from '../src/core/overseas';

/** 海外リーグへの挑戦の希望を、すべて断る（返事をしないと契約更改を終えられない） */
export const refuseAbroad = (w: World): void => { for (const a of openAsks(w)) answerAbroad(w, a.playerId, 'refuse'); };

/** 自球団は将来性の高い順に、支配下 n 人・育成 m 人を指名する。くじは空いている最初の封筒を引く。byReport なら、実際に遊ぶときと同じくスカウト報告の幅だけで選ぶ */
export function playDraft(w: World, n: number, m: number, byReport = false): void {
  const d = w.draft!;
  if (d.phase === 'scouting') beginRound1(w);
  const value = (p: Player) => {
    if (!byReport) return potentialOverall(p);
    const r = scoutReport(d, p, widthFactor(w, p));
    return (r.pot[0] + r.pot[1]) * 0.35 + (r.now[0] + r.now[1]) * 0.15;
  };
  for (let i = 0; i < 1000 && d.phase !== 'done'; i++) {
    const best = () => available(d).sort((a, b) => value(b) - value(a))[0].id;
    if (d.lottery) {
      const used = new Set(Object.values(d.lottery.choices));
      drawLottery(w, [...Array(d.lottery.teams.length).keys()].find((x) => !used.has(x))!);
    } else if (d.phase === 'round1') {
      const mine = d.round1Pending.includes(w.userTeamId);
      // お金が足りなければ1位指名を見送る
      if (submitRound1(w, mine ? best() : null) && mine) passRound1(w);
    }
    else if (currentTeam(d) === w.userTeamId) {
      const ik = d.phase === 'ikusei';
      const have = d.picks.filter((x) => x.teamId === w.userTeamId && x.ikusei === ik).length;
      if (have >= (ik ? m : n) || userPick(w, best())) userPass(w);
    } else advanceDraft(w);
  }
}

/** 球団設立の年を最後まで進めて開幕させる（ドラフト → 戦力の整理（合同トライアウトで足りない分を獲る） → キャンプ） */
export function completeFirstYear(w: World, siteId = 'kagoshima', byReport = false): void {
  playDraft(w, 5, 1, byReport);
  syncFirstYear(w);
  autoFillTryout(w);
  while (userRosterCount(w).roster > ROSTER_LIMIT) {
    const worst = w.players.filter((p) => p.teamId === w.userTeamId && !p.retired && p.contract === 'roster').sort((a, b) => overall(a) - overall(b))[0];
    releasePlayer(w, worst.id);
  }
  // 資金が足りなければ、費用の安い地元でキャンプを行う
  const site = availableFunds(w) >= 15000 ? siteId : 'home-farm';
  const why = finishRoster(w) ?? finishCamp(w, site);
  if (why) throw new Error(why);
}
