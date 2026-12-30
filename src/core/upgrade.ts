// 古いセーブに、あとから増えた機能の記録を補う（何度呼んでもよい）
import { phaseFrom } from './calendar';
import { initAbilityLog } from './abilityLog';
import { initAiClubs } from './aiClub';
import { initCareer } from './career';
import { initScouts } from './scouts';
import { refreshFame } from './fame';
import { initClub, upgradeFacilityScale } from './facilities';
import { refreshForeignPool } from './foreign';
import { refreshInterest } from './freeAgents';
import { refreshWishes } from './offseason/contract';
import { setOwnerGoals } from './owner';
import { makePredictions } from './predict';
import { Rng } from './rng';
import { openYearlyTryout, topUpCatchers } from './tryout';
import { initCoaches, initHeads } from './training';
import { pairOptions, seasonPlan } from './schedule/plan';
import { initWear } from './wear';
import type { World } from './season/types';
import type { LeagueConfig } from './types';

/** 試合数を直接決めていたセーブ：次の開幕から、いちばん近い「1カードの試合数」に直す */
function upgradeGames(w: World): void {
  const c = w.config;
  if (c.games == null) return;
  const want = c.games;
  const next: LeagueConfig = { ...c, games: null };
  const off = (g: number) => Math.abs(seasonPlan({ ...next, pair: g }).games - want);
  c.pair = pairOptions(next).reduce((a, b) => (off(b) < off(a) ? b : a));
  c.games = null;
}

export function upgradeWorld(w: World): World {
  upgradeGames(w);
  // 施設ができる前のセーブ：シーズンの途中なら、球場運営費は残りの試合の分だけにする
  // （それまでのホームゲームの費用に、もう含めて払っているため）
  if (!w.club && w.finance && !w.offseason) {
    const st = w.season.standings.first[w.userTeamId];
    w.season.stadiumFrom = st ? st.w + st.l + st.t : 0;
  }
  // 日付ができる前のセーブ：今の段階の始まりの日にする。出していたFAの条件は、出し直してもらう
  const off = w.offseason;
  if (off && !off.date && off.phase !== 'draft') off.date = phaseFrom(off, off.phase);
  upgradeFacilityScale(w);
  initClub(w);
  initCoaches(w);
  initScouts(w);
  initAiClubs(w);
  initHeads(w);
  // 戦力の整理の途中のセーブ：合同トライアウトを開く
  if (w.offseason?.phase === 'roster' && !w.offseason.firstYear && !w.tryout) {
    const rng = new Rng(0);
    rng.state = w.rngState;
    openYearlyTryout(w, rng);
    w.rngState = rng.state;
  }
  // 戦力の整理の途中のセーブ：捕手の候補が足りずに進めなくならないようにする
  if (w.offseason?.phase === 'roster' && w.tryout) {
    const rng = new Rng(0);
    rng.state = w.rngState;
    topUpCatchers(w, rng);
    w.rngState = rng.state;
  }
  // 助っ人ができる前のセーブ：候補を用意する（期限を過ぎていれば、翌月に片付く）
  if (!w.foreign && (w.offseason || !w.players.some((p) => p.foreign))) {
    const rng = new Rng(0);
    rng.state = w.rngState;
    refreshForeignPool(w, rng);
    w.rngState = rng.state;
  }
  // FAの決まりが変わる前のセーブ：複数年契約で備えられるよう、契約更改を1回はさんでから始める
  const o = w.offseason;
  w.faFrom ??= !o || o.firstYear ? w.season.year + 1 : o.phase === 'contracts' ? o.year + 1 : o.year + 2;
  // 育成の年数を数え始める前のセーブ：育成で入団した選手は入団の次の年から、ほかは今の年から数える
  const now = w.offseason ? w.offseason.year + 1 : w.season.year;
  for (const p of w.players) if (p.contract === 'ikusei' && p.ikuseiFrom == null && p.teamId != null) {
    const join = p.moves?.filter((m) => m.t === p.teamId && /^育成\d+位で入団/.test(m.how)).at(-1);
    p.ikuseiFrom = join ? Math.min(now, join.y + 1) : now;
  }
  initCareer(w);
  initWear(w);
  if (!w.fameSum) refreshFame(w);
  // 球団設立の年の開幕前は、開幕のときに控え始める
  if (!w.offseason?.firstYear) initAbilityLog(w);
  refreshWishes(w);
  // 目標と予想ができる前のセーブ：シーズンの前半なら、今の時点で決める
  if (!w.offseason && !w.owner && w.season.dayIndex < w.season.schedule.days.length / 2) {
    makePredictions(w);
    setOwnerGoals(w);
  }
  // 自由契約の交渉ができる前の、戦力の整理の途中のセーブ：関心のある球団を決める
  if (w.offseason?.phase === 'roster' && w.tryout && !w.tryout.info) {
    const rng = new Rng(0);
    rng.state = w.rngState;
    refreshInterest(w, rng);
    w.tryout.info ??= {};
    w.rngState = rng.state;
  }
  return w;
}
