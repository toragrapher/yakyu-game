// オフシーズンの流れ：年度を締める（表彰・引退・成長）→ 契約更改 → 戦力の整理 → キャンプ → 翌年のシーズン
import { logOpening } from '../abilityLog';
import { addAlumni, careerLine, joinAlumni } from '../farewell';
import { setIncentive, settleIncentives } from '../incentive';
import { closeContractRequests, openingRequests } from '../requests';
import { refreshFame } from '../fame';
import { openFanLog } from '../fanLog';
import { setLeagueLevel } from '../leagueLevel';
import { openRivals } from '../rivalry';
import { aiPromo, logAcademy } from '../promo';
import { openRevenue, yearEndRevenue } from '../revenue';
import { openParks } from '../ballpark';
import { shouldRetire } from './retire';
import { closeAdapt } from '../awakening';
import { honorAwards } from '../honors';
import { ensureNumbers } from '../numbers';
import { aiReturn, aiSupport, judgeOwner, noteProfit, setOwnerGoals } from '../owner';
import { makePredictions, predictedRank } from '../predict';
import { careerOpening, closeCareerYear, nominateHall, noteMove, updateCareerRecords } from '../career';
import { MIN_SALARY_IKUSEI, MIN_SALARY_ROSTER } from '../../config/budget';
import { ROSTER_TEMPLATE } from '../../config/generate';
import {
  AI_KEEP_ROOKIE, AI_ROSTER_TARGET,
} from '../../config/growth';
import { ADVISE, CONTRACT, IKUSEI_OFFER } from '../../config/contract';
import { dueIkusei, ikuseiDue, noteIkuseiLimit, promoteIkusei, startIkusei, toRoster } from '../ikusei';
import { isRecentPick, lockedReason, noteEarlyCut, noteRetire } from '../keep';
import { LINEUP_KEEP_MIN, ROSTER_LIMIT } from '../../config/league';
import { phaseFrom, phaseTo } from '../calendar';
import { advanceDraft, beginRound1, ensureDraftCandidates, submitRound1, todayOf } from '../draft';
import { dropTalks, processTalks, sendBulk, termsProblem } from '../negotiation';
import { addDays } from '../season/dates';
import { generatePlayer } from '../generate/player';
import { fullName } from '../labels';
import { NameRegistry } from '../names';
import { overall, potentialOverall } from '../ratings';
import { Rng } from '../rng';
import { newSeason, setStartFirstYearHook } from '../season/advance';
import { standingsTable } from '../season/standings';
import { selectFirstTeam } from '../season/firstTeam';
import { closeTryout, justSigned, openingShortfall, openYearlyTryout, topUpCatchers, tryoutOpen } from '../tryout';
import { refreshInterest, weeklyFree } from '../freeAgents';
import type { ContractTalk, OffseasonState, Terms, World } from '../season/types';
import type { MainPos, Player, PitcherRole } from '../types';
import { computeAwards } from './awards';
import { applyCamp, chooseAiCamp, openAfterCamp, type CampTrouble } from './camp';
import { computeWish, minOffer, usage } from './contract';
import { applyGrowth } from './growth';
import { clubPay } from '../clubs';
import { buyout, setDeal } from '../deal';
import { availableFunds, pay, settleYear, OFF_SEASON } from '../finance';
import { aiDropsForeigner, aiForeignOffseason, aiForeignWeekly, refreshForeignPool } from '../foreign';
import { offseasonTradeOffers, tradeValue } from '../trade';
import { addFaDays, allGoToFa, faPending, unoffered, openFa, receiveCompensation, recordFaInfo, resolveFa, submitProtect, weeklyFa } from '../fa';
import { activeChoices, advanceActive, openActiveDraft, pickActive, voteActive } from '../activeDraft';
import { reportAbilityChanges, snapshotAbilities } from '../abilityNews';
import { aiCutPayroll, aiInvest, startAiYear, worthKeeping } from '../aiClub';
import { judgeTenure } from '../gameover';
import { healOffseason } from '../injury';
import { resetFacilityYear } from '../facilities';
import { chooseAiTactics } from '../tactics';
import { refreshCoachPool, resetTrainingYear } from '../training';
import { offer } from './contract';
import { fanPenalty, yearEndFans } from '../gate';
import { hasDivisions, qualifiers } from '../season/divisions';
import { markOffTodo } from '../offTodo';
import { runAutumn } from '../autumn';
import { aiMultiYear, extendable } from '../multiYear';
import { closeReturnees, openAsks, openOverseas, returneeOf, yearOverseas } from '../overseas';

function withRng<T>(w: World, fn: (rng: Rng) => T): T {
  const rng = new Rng(0);
  rng.state = w.rngState;
  const out = fn(rng);
  w.rngState = rng.state;
  return out;
}

const active = (w: World, teamId: number) => w.players.filter((p) => p.teamId === teamId && !p.retired);

/** 年度を締める：表彰、成長と衰え、引退、決算、契約更改の準備 */
export function closeYear(w: World): OffseasonState {
  const s = w.season;
  if (!s.postseason?.finished) throw new Error('ポストシーズンが終わっていません');
  if (w.draft?.phase !== 'done') throw new Error('ドラフト会議が終わっていません');
  if (w.offseason && w.offseason.year === s.year) return w.offseason;

  const awards = computeAwards(w);
  closeCareerYear(w, awards);
  honorAwards(w, awards, s.postseason.date);
  // 年ごとの記録
  const me = w.teams.find((t) => t.id === w.userTeamId);
  const standings = [0, 1].map((lg) => standingsTable(w, 'first', lg as 0 | 1).map((r) => r.teamId)) as [number[], number[]];
  const st = me ? s.standings.first[me.id] : null;
  const by = me && hasDivisions(w) ? qualifiers(w, me.league).find((x) => x.teamId === me.id)?.by : undefined;
  (w.history ??= []).push({
    year: s.year,
    standings,
    championId: s.postseason.championId,
    leagueWinners: s.postseason.leagueWinners,
    awards,
    ...(me && s.predictions ? { predicted: predictedRank(w, me.id) } : {}),
    user: me && st ? { w: st.w, l: st.l, t: st.t, rank: standings[me.league].indexOf(me.id) + 1, ...(by ? { playoff: by } : {}) } : null,
    ...(hasDivisions(w) ? { divisionWinners: ([0, 1] as const).flatMap((lg) => qualifiers(w, lg).filter((x) => x.by === 'division').map((x) => x.teamId)) } : {}),
    wl: Object.fromEntries(Object.entries(s.standings.first).map(([id, x]) => [id, [x.w, x.l, x.t]])),
  });

  // 決算（自球団のお金）と、ファンの入れ替わり（ライト層の一部がコア層に）
  settleYear(w, awards);
  // 出来高は決算の後に、達成した分だけ払う
  settleIncentives(w, awards, (label, amount) => pay(w, label, amount, OFF_SEASON));
  judgeOwner(w);
  noteProfit(w);
  judgeTenure(w);
  yearEndRevenue(w);
  const lightLeft = yearEndFans(w);
  if (lightLeft > 0) s.news.unshift({ date: s.postseason.date, text: `【ファン】勝利で増えたライト層のうち、${lightLeft.toLocaleString()}人がシーズン後に離れました（どの球団にも同じように起きます）` });

  // ドラフトで入ったばかりの選手は、成長も引退もしない
  const draftees = new Set((w.draft?.picks ?? []).map((x) => x.playerId));
  // FA権：今年の登録日数を足し、権利のある選手の今の年俸とランクを記録する
  addFaDays(w);
  // 今年で終わる契約を片付ける（残っている契約は、来年も年俸が変わらず、契約更改もFA宣言もしない）
  for (const p of w.players) if (p.deal && p.deal.until <= s.year) delete p.deal;
  const faInfo = recordFaInfo(w, draftees);
  const retired: OffseasonState['retired'] = [];
  const hall: Player[] = [];
  const left: { player: Player; team: number }[] = [];
  const growth: NonNullable<OffseasonState['growth']> = [];
  closeAdapt(w, s.postseason.date);
  const abilityBefore = snapshotAbilities(w);
  withRng(w, (rng) => {
    const players = w.players.filter((p) => p.teamId != null && !p.retired && !draftees.has(p.id));
    const before = new Map(players.map((p) => [p.id, overall(p)]));
    applyGrowth(w, rng, players);
    for (const p of players) {
      const b = before.get(p.id)!;
      const a = overall(p);
      // 引退の判定は、前の年の終わりからの下落で見る（シーズン中の衰えも含める）
      const from = Math.max(b, p.prevOverall ?? b);
      // 成長レポート：前の年の終わりから、今年の終わりまでの変化
      if (p.teamId === w.userTeamId) growth.push({ playerId: p.id, name: fullName(p), before: p.prevOverall ?? b, after: a });
      p.prevOverall = a;
      if (p.retiring || shouldRetire(p, from, a)) {
        const st2 = s.stats.first[p.id];
        const note = st2 ? (p.mainPos === 'P' ? `一軍${st2.pitch.g}登板` : `一軍${st2.bat.g}試合`) : '一軍出場なし';
        retired.push({ name: fullName(p), teamId: p.teamId!, age: p.age, note });
        if (p.teamId === w.userTeamId) hall.push(p);
        left.push({ player: p, team: p.teamId! });
        noteRetire(w, p, p.teamId!);
        p.retired = true;
        p.teamId = null;
      }
    }
  });
  for (const p of hall) if (nominateHall(w, p)) s.news.unshift({ date: s.postseason.date, text: `【殿堂】引退した${fullName(p)}が、名選手の殿堂の候補になりました` });
  reportAbilityChanges(w, abilityBefore, s.postseason.date, `${s.year}年度末`);
  for (const r of retired.filter((x) => x.teamId === w.userTeamId)) {
    s.news.unshift({ date: s.postseason.date, text: `${r.name}（${r.age}歳）が引退しました` });
  }

  // 契約更改：自球団は交渉、AI球団は希望額で合意
  const contracts: OffseasonState['contracts'] = {};
  const all = allGoToFa(w, s.year);
  for (const t of w.teams) {
    for (const p of active(w, t.id)) {
      if (draftees.has(p.id) || p.contract !== 'roster') continue;
      const mine = t.id === w.userTeamId;
      if (p.deal) {
        // 契約の途中：来年で切れてFA権を持つ選手とは、延長の話ができる
        if (!extendable(p, s.year + 1)) continue;
        const wish = Math.max(p.salary, computeWish(w, p));
        if (mine) contracts[p.id] = { playerId: p.id, current: p.salary, wish, refused: 0, status: 'option', salary: null };
        else withRng(w, (rng) => aiMultiYear(w, rng, p, wish, s.year + 1));
        continue;
      }
      const wish = computeWish(w, p, !!faInfo[p.id]);
      // FA権を持つ選手は、契約更改をせずにFA交渉へ進む
      if (mine) contracts[p.id] = { playerId: p.id, current: p.salary, wish, refused: 0, ...(all && faInfo[p.id] ? { status: 'left', auto: true } : { status: 'pending' }), salary: null };
      else if (faInfo[p.id] || !withRng(w, (rng) => aiMultiYear(w, rng, p, wish, s.year + 1))) p.salary = wish;
    }
  }
  if (w.trade) w.trade = { offers: [], refused: {}, moved: [] };
  w.talks = {};
  w.offseason = { year: s.year, phase: 'contracts', date: later(addDays(s.postseason.date, 1), phaseFrom({ year: s.year }, 'contracts')), awards, retired, contracts, released: [], growth, faInfo };
  noteIkuseiLimit(w, w.offseason.date!);
  const goers = Object.values(contracts).filter((c) => c.auto).map((c) => fullName(w.players.find((p) => p.id === c.playerId)!));
  if (goers.length) s.news.unshift({ date: w.offseason.date!, text: `【FA】FA権を持つ${goers.join('、')}が、FA交渉に進みます（11月15日から）` });
  withRng(w, (rng) => {
    refreshCoachPool(w, rng);
    // 今年引退した選手も、この冬からコーチの候補に出る
    addAlumni(w, rng, left);
    joinAlumni(w);
    refreshForeignPool(w, rng);
    // 海外リーグ：いる選手が1つ年をとり、帰る選手と、新しく行く選手が決まる
    yearOverseas(w, rng);
    if (me) openOverseas(w, rng);
  });
  return w.offseason;
}

/** 選手を残す価値（AIの戦力の整理用）。複数年契約の途中の選手は残す */
function keepValue(p: Player): number {
  // 獲って間もない新人を手放すと、次のドラフトで指名を拒否されやすくなる
  const rookie = isRecentPick(p) ? AI_KEEP_ROOKIE : 0;
  return (p.deal ? 100 : 0) + rookie + overall(p) * 0.6 + potentialOverall(p) * 0.4 - Math.max(0, p.age - 30) * 1.5;
}

const slotOf = (p: { mainPos: MainPos; role: PitcherRole | null }) => (p.mainPos === 'P' ? (p.role === 'SP' ? 'SP' : 'RP') : p.mainPos === 'OF' ? 'OF' : p.mainPos === 'C' ? 'C' : 'IF');
/** AI球団が最低限そろえるポジションの人数 */
const MIN_SLOTS: Record<string, number> = { SP: 9, RP: 13, C: 3, IF: 9, OF: 9 };

/** AI球団の戦力の整理：70人以内に、育成の自由契約と昇格、足りないポジションの補充 */
export function aiRosterManage(w: World, rng: Rng, teamId: number): void {
  const off = w.offseason;
  const release = (p: Player) => {
    noteEarlyCut(w, p, teamId);
    // 複数年契約の途中なら、残りの年俸を払う
    clubPay(w, teamId, 'market', -buyout(w, p));
    delete p.deal;
    p.retired = true;
    p.teamId = null;
    off?.released.push({ name: fullName(p), teamId });
    if (off && !p.foreign) (off.cutIds ??= []).push(p.id);
  };
  // 力の付いた育成選手は、まず支配下に上げる（枠を超えた分は、この後で残す価値の低い順に外れる）
  for (const p of active(w, teamId)) if (p.contract === 'ikusei' && worthKeeping(p)) toRoster(p);
  // 育成は3年で支配下か自由契約（力の付いた選手は、上で支配下にしている）
  for (const p of active(w, teamId).filter((x) => x.contract === 'ikusei' && ikuseiDue(w, x))) release(p);
  // 力の落ちた助っ人は手放す
  for (const p of active(w, teamId).filter(aiDropsForeigner)) release(p);
  // 支配下が多すぎれば、残す価値の低い順に自由契約
  let roster = active(w, teamId).filter((x) => x.contract === 'roster');
  const extra = roster.filter((x) => !lockedReason(w, x)).sort((a, b) => keepValue(a) - keepValue(b));
  for (let n = roster.length; n > ROSTER_LIMIT && extra.length; n--) release(extra.shift()!);
  // 足りないポジションは、自由契約の選手を獲った扱いで補う（第1段階の簡易版）
  const names = new NameRegistry(w.usedNames);
  for (const [slot, min] of Object.entries(MIN_SLOTS)) {
    roster = active(w, teamId).filter((x) => x.contract === 'roster');
    let have = roster.filter((x) => slotOf(x) === slot).length;
    while (have < min) {
      if (roster.length >= ROSTER_LIMIT) {
        // 多いポジションから、残す価値の低い選手を外す
        const counts = new Map<string, number>();
        for (const x of roster) counts.set(slotOf(x), (counts.get(slotOf(x)) ?? 0) + 1);
        const victim = roster.filter((x) => slotOf(x) !== slot && !lockedReason(w, x) && (counts.get(slotOf(x)) ?? 0) > (MIN_SLOTS[slotOf(x)] ?? 0)).sort((a, b) => keepValue(a) - keepValue(b))[0];
        if (!victim) break;
        release(victim);
      }
      const t = ROSTER_TEMPLATE.find((x) => slotOf({ mainPos: x.pos, role: x.role ?? null }) === slot)!;
      const p = generatePlayer(rng, names, w.nextPlayerId++, { pos: t.pos, role: t.role, teamId, age: rng.int(24, 31), capShift: -4 });
      p.draftTeamId = null;
      w.players.push(p);
      roster = active(w, teamId).filter((x) => x.contract === 'roster');
      have++;
    }
  }
  w.usedNames = names.toArray();
  // 空きがあれば、育成から昇格
  roster = active(w, teamId).filter((x) => x.contract === 'roster');
  const ikusei = active(w, teamId).filter((x) => x.contract === 'ikusei').sort((a, b) => keepValue(b) - keepValue(a));
  while (roster.length < AI_ROSTER_TARGET && ikusei.length) {
    const p = ikusei.shift()!;
    toRoster(p);
    roster.push(p);
  }
}

const later = (a: string, b: string) => (a > b ? a : b);

/** オフの日付を to まで進める：交渉の回答を受け、1週間ごとに他球団も動く。FAの期間が終われば、残りの行き先も決まる */
export function passOffDays(w: World, to: string): void {
  const off = w.offseason;
  if (!off?.date) return;
  withRng(w, (rng) => {
    let week = 0;
    while (off.date! < to) {
      off.date = addDays(off.date!, 1);
      processTalks(w, rng, off.date);
      if (++week % 7 === 0 || off.date === to) {
        if (off.phase !== 'camp' && week % 7 === 0) aiForeignWeekly(w, rng);
        if (off.phase === 'fa' && week % 7 === 0) weeklyFa(w, rng);
        if (off.phase === 'roster' && week % 7 === 0) weeklyFree(w, rng);
      }
    }
    if (off.phase === 'fa' && off.date! >= phaseTo(off, 'fa')) resolveFa(w, rng);
  });
}

/** 1週間進む（その段階の終わりの日で止まる）。進めないときは理由 */
export function passWeek(w: World): string | null {
  const off = w.offseason;
  if (!off?.date || (off.phase !== 'fa' && off.phase !== 'roster')) return '今は日を進められません';
  const end = phaseTo(off, off.phase);
  if (off.date >= end) return 'この段階の最後の日です。次の段階へ進んでください';
  const to = addDays(off.date, 7);
  passOffDays(w, to > end ? end : to);
  return null;
}

/** 次の段階に入る：始まりの日まで進めてから切り替える */
function enterPhase(w: World, phase: 'fa' | 'active' | 'roster' | 'camp'): void {
  const off = w.offseason!;
  const from = phaseFrom(off, phase);
  if (off.date) passOffDays(w, from);
  off.phase = phase;
  off.date = later(off.date ?? from, from);
}

/** 球団設立の年を始める：開幕前に、ドラフト → 戦力の整理 → キャンプを行う */
export function startFirstYear(w: World): void {
  w.offseason = { year: w.season.year - 1, firstYear: true, phase: 'draft', awards: [], retired: [], contracts: {}, released: [] };
  w.draft = null;
  ensureDraftCandidates(w);
  withRng(w, (rng) => refreshForeignPool(w, rng));
}

/** 球団設立の年：ドラフトが終わっていれば、戦力の整理へ進める（AI球団の整理は自動）。何度呼んでもよい */
export function syncFirstYear(w: World): void {
  const off = w.offseason;
  if (!off?.firstYear || off.phase !== 'draft' || w.draft?.phase !== 'done') return;
  withRng(w, (rng) => {
    for (const t of w.teams) if (t.id !== w.userTeamId) aiRosterManage(w, rng, t.id);
    topUpCatchers(w, rng);
  });
  enterPhase(w, 'roster');
  withRng(w, (rng) => { refreshInterest(w, rng); offseasonTradeOffers(w, rng); });
}

/** 契約更改を終える（残っている交渉があれば進めない） */
export function finishContracts(w: World): string | null {
  const off = w.offseason!;
  const pending = Object.values(off.contracts).filter((c) => c.status === 'pending');
  if (pending.length) return `まだ${pending.length}人と交渉が終わっていません`;
  const asks = openAsks(w);
  if (asks.length) return `${asks.map((a) => a.name).join('、')}の、海外リーグへの挑戦の希望に返事をしてください`;
  closeContractRequests(w, todayOf(w));
  const declared: number[] = [];
  for (const c of Object.values(off.contracts)) {
    if (c.status === 'left' && off.faInfo?.[c.playerId]) declared.push(c.playerId);
    else if (c.status === 'left') {
      const p = w.players.find((x) => x.id === c.playerId)!;
      off.released.push({ name: fullName(p), teamId: w.userTeamId });
    }
  }
  // 秋の教育リーグ：契約更改の間に選んだ若手の結果が出る
  withRng(w, (rng) => runAutumn(w, rng));
  enterPhase(w, 'fa');
  withRng(w, (rng) => openFa(w, rng, declared));
  return null;
}

/** FAの期間を最後まで進める（待っている回答を受け、残りの選手の行き先も決まる） */
export function answerFa(w: World): void {
  passOffDays(w, phaseTo(w.offseason!, 'fa'));
}

/** FAを終えて、現役ドラフトへ */
export function finishFa(w: World): string | null {
  const why = faPending(w);
  if (why) return why;
  enterPhase(w, 'active');
  openActiveDraft(w);
  return null;
}

/** 現役ドラフト：欲しい選手に投票し、自球団の番まで進める */
export function voteActiveDraft(w: World, playerId: number | null): string | null {
  const why = withRng(w, (rng) => voteActive(w, rng, playerId));
  if (!why) advanceActive(w);
  return why;
}

/** 現役ドラフトを終えて、戦力の整理へ（AI球団の整理は自動） */
export function finishActive(w: World): string | null {
  const off = w.offseason!;
  if (off.active?.phase !== 'done') return '現役ドラフトが終わっていません';
  withRng(w, (rng) => {
    for (const t of w.teams) if (t.id !== w.userTeamId) aiCutPayroll(w, t.id);
    // 余裕のある他球団は、利益をオーナーへ還元する
    aiReturn(w);
    // 年俸を見直しても資金が足りない他球団は、オーナーの支援を受ける
    aiSupport(w);
    for (const t of w.teams) if (t.id !== w.userTeamId) aiRosterManage(w, rng, t.id);
    openYearlyTryout(w, rng);
    topUpCatchers(w, rng);
  });
  enterPhase(w, 'roster');
  withRng(w, (rng) => { refreshInterest(w, rng); offseasonTradeOffers(w, rng); });
  return null;
}

/** FAをおまかせで終える：条件を出しているものはそのまま回答を受け、補償は金銭だけ、プロテクトは自動 */
export function autoFa(w: World): void {
  const fa = w.offseason!.fa!;
  if (fa.phase === 'bid') {
    withRng(w, (rng) => sendBulk(w, rng, unoffered(w), 0, false, true));
    answerFa(w);
  }
  for (const d of fa.due.filter((x) => x.from === w.userTeamId)) receiveCompensation(w, d.playerId, null);
  if (fa.due.length) submitProtect(w);
  finishFa(w);
}

/** 現役ドラフトをおまかせで終える */
export function autoActive(w: World): void {
  const a = w.offseason!.active!;
  const best = (ids: number[]) => ids.map((id) => w.players.find((p) => p.id === id)!).sort((x, y) => tradeValue(y) - tradeValue(x))[0]?.id ?? null;
  if (a.phase === 'list') a.phase = 'vote';
  if (a.phase === 'vote') voteActiveDraft(w, best(Object.entries(a.lists).filter(([t]) => Number(t) !== w.userTeamId).flatMap(([, ids]) => ids)));
  if (a.phase === 'pick') pickActive(w, best(activeChoices(w).map((p) => p.id))!);
  finishActive(w);
}

/** 自球団の支配下・育成の人数 */
export function userRosterCount(w: World): { roster: number; ikusei: number } {
  const ps = active(w, w.userTeamId);
  return { roster: ps.filter((p) => p.contract === 'roster').length, ikusei: ps.filter((p) => p.contract === 'ikusei').length };
}

/** 選手の扱いで離れたコア層を記録する */
function noteFanLoss(w: World, text: string, lost: number): void {
  if (lost <= 0 || !w.offseason) return;
  (w.offseason.fanLoss ??= []).push({ text, lost });
}

/** 自由契約にするときに払う額：契約の残りの年俸。獲ったばかりの選手は1年分 */
export const releaseCost = (w: World, p: Player): number => (justSigned(w, p.id) ? p.salary : buyout(w, p));

/** 育成契約の提示を受ける見込み（0〜1）。出番が少なく、力が足りない選手ほど受ける。FA権を持つ選手や主力は受けない */
export function ikuseiChance(w: World, p: Player): number {
  if (w.offseason?.faInfo?.[p.id]) return 0;
  const I = IKUSEI_OFFER;
  const c = I.base - usage(w, p) * I.byUsage - Math.max(0, overall(p) - I.overallFrom) * I.perOverall + (p.attachment - 50) * I.perAttachment - (p.age >= I.oldAge ? I.old : 0);
  return Math.max(0, Math.min(I.max, c));
}

/** 育成契約の提示を、あと何回断られると退団するか。契約更改の交渉中なら、年俸の提示を断られた回数と合わせて数える */
export function ikuseiTries(w: World, id: number): number {
  const talk = openTalk(w, id);
  return Math.max(1, CONTRACT.maxRefusals - (talk ? talk.refused : w.offseason?.ikuseiNo?.[id] ?? 0));
}
/** 契約更改で、まだ合意していない交渉 */
const openTalk = (w: World, id: number): ContractTalk | undefined => {
  const t = w.offseason?.phase === 'contracts' ? w.offseason.contracts[id] : undefined;
  return t?.status === 'pending' ? t : undefined;
};

/** 育成契約を提示する。断られたら交渉の1回と数え、決まった回数に届いたときだけ退団（自由契約）する */
export function offerIkusei(w: World, id: number): { result: 'agreed' | 'refused' | 'left' } | { error: string } {
  const p = w.players.find((x) => x.id === id)!;
  if (p.contract === 'ikusei' || p.deal || p.teamId !== w.userTeamId) return { error: demoteToIkusei(w, id) ?? '' };
  const locked = lockedReason(w, p) ?? promotedReason(w, p);
  if (locked) return { error: locked };
  if (!withRng(w, (rng) => rng.chance(ikuseiChance(w, p)))) {
    const last = ikuseiTries(w, id) <= 1;
    const talk = openTalk(w, id);
    if (talk) talk.refused++;
    else if (w.offseason) (w.offseason.ikuseiNo ??= {})[id] = (w.offseason.ikuseiNo[id] ?? 0) + 1;
    p.attachment = Math.max(0, p.attachment - CONTRACT.attachmentDown);
    if (!last) return { result: 'refused' };
    releasePlayer(w, id);
    return { result: 'left' };
  }
  const why = demoteToIkusei(w, id);
  if (why) return { error: why };
  const talk = w.offseason?.phase === 'contracts' ? w.offseason.contracts[id] : undefined;
  if (talk) { talk.status = 'agreed'; talk.salary = p.salary; }
  return { result: 'agreed' };
}

/** この冬に育成から上げた選手は、育成に戻せない（育成の期限をやり直させないため） */
const promotedReason = (w: World, p: Player): string | null => (w.offseason?.promoted?.includes(p.id) ? 'この冬に支配下へ上げた選手は、育成契約に戻せません' : null);

/** 自球団の選手を自由契約にする（オフシーズンの戦力の整理）。扱いによってはコア層のファンが離れる。できないときは理由 */
export function releasePlayer(w: World, id: number): string | null {
  const p = w.players.find((x) => x.id === id)!;
  if (p.teamId !== w.userTeamId) return '自球団の選手ではありません';
  const locked = lockedReason(w, p);
  if (locked) return locked;
  noteEarlyCut(w, p, w.userTeamId);
  const fresh = justSigned(w, id);
  const cost = releaseCost(w, p);
  if (cost > 0) pay(w, `${fresh ? '獲ったばかりの選手の年俸' : '契約の残りの支払い'}（${fullName(p)}）`, -cost);
  delete p.deal;
  delete p.incentive;
  delete p.ikuseiFrom;
  p.retired = true;
  p.teamId = null;
  w.offseason?.released.push({ name: fullName(p), teamId: w.userTeamId });
  const talk = w.offseason?.phase === 'contracts' ? w.offseason.contracts[id] : undefined;
  if (talk) talk.status = 'released';
  if (fresh) w.tryout!.signed = w.tryout!.signed.filter((x) => x !== id);
  // 市場に出る：他球団は獲れるが、自球団はこの冬は獲り直せない
  if (w.offseason && !p.foreign) {
    if (tryoutOpen(w)) {
      p.retired = false;
      p.contract = 'roster';
      w.tryout!.pool.push(id);
      (w.tryout!.info ??= {})[id] = { last: Math.max(MIN_SALARY_ROSTER, p.salary), fans: [], own: true };
    } else (w.offseason.ownCut ??= []).push(id);
  }
  refreshFame(w);
  const count = w.offseason?.released.filter((x) => x.teamId === w.userTeamId).length ?? 0;
  const lost = fanPenalty(w, 'release', { proYears: p.proYears, attachment: p.attachment, releasesThisYear: count });
  noteFanLoss(w, `${fullName(p)}の自由契約`, lost);
  return null;
}

/** 自球団の支配下選手を育成契約に切り替える（育成落ち）。プロ年数が浅いほど、コア層のファンが離れる */
export function demoteToIkusei(w: World, id: number): string | null {
  const p = w.players.find((x) => x.id === id)!;
  if (p.teamId !== w.userTeamId) return '自球団の選手ではありません';
  if (p.contract !== 'roster') return 'すでに育成選手です';
  if (p.deal) return '契約の途中の選手は、育成契約にできません';
  const locked = lockedReason(w, p) ?? promotedReason(w, p);
  if (locked) return locked;
  noteEarlyCut(w, p, w.userTeamId, true);
  startIkusei(w, p);
  p.salary = MIN_SALARY_IKUSEI;
  const lost = fanPenalty(w, 'ikusei', { proYears: p.proYears, attachment: p.attachment, releasesThisYear: 0 });
  noteFanLoss(w, `${fullName(p)}の育成落ち`, lost);
  return null;
}

/** 戦力の整理をおまかせで行う（検証ツールとテスト用）：育成の期限を終えた選手を決め、支配下が多すぎれば力の低い順に外す */
export function autoRoster(w: World): void {
  for (const p of dueIkusei(w, w.userTeamId)) if (!worthKeeping(p) || promoteIkusei(w, p.id)) releasePlayer(w, p.id);
  const list = active(w, w.userTeamId).filter((p) => p.contract === 'roster' && !p.deal && !lockedReason(w, p)).sort((x, y) => overall(x) - overall(y));
  while (userRosterCount(w).roster > ROSTER_LIMIT && list.length) releasePlayer(w, list.shift()!.id);
}

/** 戦力の整理を終える（支配下70人以内でないと進めない） */
export function finishRoster(w: World): string | null {
  const n = userRosterCount(w).roster;
  if (w.teams.some((t) => t.id === w.userTeamId)) {
    const due = dueIkusei(w, w.userTeamId);
    if (due.length) return `育成契約の期限を終えた選手がいます：${due.map(fullName).join('、')}。支配下にするか、自由契約にしてください`;
    if (n > ROSTER_LIMIT) return `支配下が${n}人います。${ROSTER_LIMIT}人以内にしてください`;
    const short = openingShortfall(w);
    if (short.length) return `開幕に必要な人数が足りません：${short.map((s) => `${s.label} ${s.have}/${s.need}人`).join('、')}`;
  }
  // 待っている交渉は打ち切り、残りの日は他球団だけが動く（関心のある選手とは、ここで契約する）
  dropTalks(w, w.offseason!.date ?? '');
  withRng(w, (rng) => weeklyFree(w, rng, 0.8));
  w.offseason!.events = [];
  for (const id of w.tryout?.signed ?? []) {
    const p = w.players.find((x) => x.id === id);
    if (p) noteMove(w, p, w.userTeamId, returneeOf(w, id) ? '海外リーグから復帰' : '自由契約から入団');
  }
  closeReturnees(w);
  closeTryout(w);
  ensureNumbers(w);
  withRng(w, (rng) => aiForeignOffseason(w, rng));
  enterPhase(w, 'camp');
  return null;
}

/** キャンプを行い、翌年のシーズンを始める */
export function finishCamp(w: World, userSiteId: string | null): string | null {
  const before = snapshotAbilities(w);
  const trouble: CampTrouble[] = [];
  const why = withRng(w, (rng) => {
    aiInvest(w, rng);
    for (const t of w.teams) {
      const site = t.id === w.userTeamId ? userSiteId : chooseAiCamp(w, rng, t.id);
      if (site) {
        const err = applyCamp(w, rng, t.id, site, trouble);
        if (err) return err;
      }
    }
    return null;
  });
  if (why) return why;
  if (w.offseason?.firstYear) {
    // 球団設立の年：用意してあったシーズンがそのまま開幕する。シーズン中に視察するドラフト候補を作る
    // 設立のあとに入った選手（ドラフト・自由契約）も含めて、一軍の登録を選び直す
    w.offseason = null;
    w.talks = {};
    openAfterCamp(w, trouble, w.season.schedule.days[0].date);
    refreshFirstTeams(w);
    careerOpening(w);
    ensureDraftCandidates(w);
    reportAbilityChanges(w, before, w.season.schedule.days[0].date, 'キャンプ');
    opening(w);
    return null;
  }
  startNextSeason(w, trouble);
  opening(w);
  reportAbilityChanges(w, before, w.season.schedule.days[0].date, 'キャンプ');
  return null;
}

/** 開幕：解説者の順位予想と、オーナーの目標 */
function opening(w: World): void {
  setLeagueLevel(w);
  openFanLog(w);
  openParks(w);
  openRevenue(w);
  openRivals(w);
  refreshFame(w);
  aiPromo(w);
  logAcademy(w);
  openingRequests(w, w.season.schedule.days[0].date);
  noteIkuseiLimit(w, w.season.schedule.days[0].date);
  withRng(w, (rng) => chooseAiTactics(w, rng));
  logOpening(w);
  makePredictions(w);
  setOwnerGoals(w);
}

/** 一軍の登録を、今の選手で選び直す（開幕前だけ）。打順の設定は、残っている選手が少なければ自動に戻す（空いた枠は、試合のたびに自動で埋まる） */
function refreshFirstTeams(w: World): void {
  for (const t of w.teams) {
    const ft = selectFirstTeam(w.players.filter((p) => p.teamId === t.id && !p.retired), w.season.settings[t.id]?.priority);
    const ids = [...ft.rotation, ...ft.relievers, ...ft.fielders].map((p) => p.id);
    w.season.firstTeam[t.id] = ids;
    const reg = new Set(ids);
    for (const p of w.players) if (p.teamId === t.id) p.level = reg.has(p.id) ? 'first' : 'farm';
    const st = w.season.settings[t.id];
    if (st?.lineup && st.lineup.filter((x) => reg.has(x.playerId)).length < LINEUP_KEEP_MIN) st.lineup = null;
  }
}

/** 翌年のシーズンを作る（采配の設定は引き継ぐ） */
export function startNextSeason(w: World, trouble: CampTrouble[] = []): void {
  const year = w.season.year + 1;
  const prevSettings = w.season.settings;
  // 消える選手の通算も残るように、歴代の記録を更新してから片付ける
  updateCareerRecords(w);
  // 引退・退団した選手は消す（名前は使用済みとして残す）
  w.players = w.players.filter((p) => !p.retired && p.teamId != null);
  for (const p of w.players) {
    p.fatigue = 0;
    p.condition = 3;
    p.level = 'farm';
  }
  withRng(w, (rng) => {
    w.season = newSeason(rng, w.teams, w.players, w.config, year, prevSettings);
  });
  healOffseason(w);
  openAfterCamp(w, trouble, w.season.schedule.days[0].date);
  resetFacilityYear(w);
  resetTrainingYear(w);
  startAiYear(w);
  w.offseason = null;
  w.talks = {};
  w.draft = null;
  careerOpening(w);
  ensureDraftCandidates(w);
}

/** AI球団だけの世界で、ドラフトからオフシーズン・翌年の開幕までを自動で進める（検証ツール用） */
export function runOffseasonAuto(w: World): void {
  const d = ensureDraftCandidates(w);
  if (d.phase === 'scouting') {
    beginRound1(w);
    submitRound1(w, null);
  }
  advanceDraft(w);
  closeYear(w);
  // 自球団がいなければ、契約は全員合意済み
  finishContracts(w);
  autoFa(w);
  autoActive(w);
  finishRoster(w);
  finishCamp(w, null);
}

/** 自球団の選手に年俸を提示する（上がる分は使える資金の範囲で） */
export function makeOffer(w: World, playerId: number, amount: number, extra?: Omit<Terms, 'salary'>): { result: 'agreed' | 'refused' | 'left' } | { error: string } {
  const off = w.offseason;
  if (!off || off.phase !== 'contracts') return { error: '今は契約更改の時期ではありません' };
  const talk = off.contracts[playerId];
  if (!talk || (talk.status !== 'pending' && talk.status !== 'option')) return { error: 'この選手との交渉は終わっています' };
  if (talk.status === 'option' && !(extra && extra.years > 1)) return { error: '延長は、2年以上の契約で提案してください' };
  const raise = amount - talk.current;
  if (raise > 0 && raise > availableFunds(w)) return { error: '使える資金が足りないため、増額の提示はできません（今の年俸までなら提示できます）' };
  const right = !!off.faInfo?.[playerId];
  if (extra) {
    const why = termsProblem(w, playerId, { ...extra, salary: amount });
    if (why) return { error: why };
  }
  const p = w.players.find((x) => x.id === playerId)!;
  const result = withRng(w, (rng) => offer(w, rng, talk, amount, right, extra));
  if (result === 'agreed' && extra) {
    setDeal(w, p, extra.years, extra.firstTeam);
    setIncentive(w, p, extra.incentive, extra.years);
  }
  if (result === 'left' && off.faInfo?.[playerId]) {
    w.season.news.unshift({ date: todayOf(w), text: `【FA】${fullName(p)}がFAを宣言しました` });
  } else if (result === 'left') {
    if (!p.foreign) (off.ownCut ??= []).push(p.id);
    w.season.news.unshift({ date: todayOf(w), text: `${fullName(p)}との交渉が決裂し、退団しました` });
    noteFanLoss(w, `${fullName(p)}との契約決裂`, fanPenalty(w, 'contractBreak', { proYears: p.proYears, attachment: p.attachment, releasesThisYear: 0 }));
  }
  return { result };
}

/** 一括提示の対象：まだ合意していない選手。あと1回断られると退団する選手と、FA権を持つ選手（withFa でなければ）は外す */
export function bulkTargets(w: World, withFa = false): ContractTalk[] {
  const off = w.offseason;
  if (off?.phase !== 'contracts') return [];
  return Object.values(off.contracts).filter((c) => c.status === 'pending' && c.refused < CONTRACT.maxRefusals - 1 && (withFa || !off.faInfo?.[c.playerId]));
}
/** 希望額から cut の割合だけ下げた提示額（減額の限度まで） */
export const bulkAmount = (c: ContractTalk, cut: number): number => Math.max(minOffer(c.current), Math.round((c.wish * (1 - cut)) / 10) * 10);

/** 残っている選手に、希望額から cut の割合だけ下げて、まとめて提示する */
export function bulkOffer(w: World, cut: number, withFa = false): { agreed: number[]; refused: number[]; error: string | null } {
  const agreed: number[] = [];
  const refused: number[] = [];
  let error: string | null = null;
  // 使える資金の範囲で多く合意できるよう、増える額の小さい順に出す
  for (const c of bulkTargets(w, withFa).sort((a, b) => (bulkAmount(a, cut) - a.current) - (bulkAmount(b, cut) - b.current))) {
    const r = makeOffer(w, c.playerId, bulkAmount(c, cut));
    if ('error' in r) error = r.error;
    else (r.result === 'agreed' ? agreed : refused).push(c.playerId);
  }
  return { agreed, refused, error };
}

/** 引退を勧められる相手か（契約更改の間、まだ勧めていないベテラン） */
export function canAdvise(w: World, p: Player): boolean {
  const off = w.offseason;
  const talk = off?.contracts[p.id];
  return off?.phase === 'contracts' && p.teamId === w.userTeamId && !p.retired && !p.foreign && p.age >= ADVISE.age && !!talk && (talk.status === 'pending' || (talk.status === 'left' && !!talk.auto)) && !talk.advised;
}
/** 引退の勧めを受ける見込み（0〜1）：年をとり、力が落ち、出番が少なく、球団への愛着が強いほど受ける */
export function adviseChance(w: World, p: Player): number {
  const A = ADVISE;
  const now = overall(p);
  const drop = Math.max(0, (w.offseason?.growth?.find((g) => g.playerId === p.id)?.before ?? now) - now);
  const v = A.base + (p.age - A.age) * A.perAge + Math.max(0, A.overall - now) * A.perOverall + drop * A.perDrop + usage(w, p) * A.usage + (p.attachment - 50) * A.perAttachment;
  return Math.max(A.range[0], Math.min(A.range[1], v));
}
/** 引退を勧める。受ければこの冬に引退し、すぐにコーチの候補に出る。断られると愛着が下がり、この冬はもう勧められない */
export function adviseRetire(w: World, id: number): { result: 'retired' | 'refused' } | { error: string } {
  const p = w.players.find((x) => x.id === id);
  if (!p || !canAdvise(w, p)) return { error: '今は引退を勧められない選手です' };
  const off = w.offseason!;
  const talk = off.contracts[id];
  talk.advised = true;
  if (!withRng(w, (rng) => rng.chance(adviseChance(w, p)))) {
    p.attachment = Math.max(0, p.attachment - ADVISE.attachmentDown);
    return { result: 'refused' };
  }
  talk.status = 'retired';
  noteRetire(w, p, w.userTeamId);
  const st = w.season.stats.first[p.id];
  off.retired.push({ name: fullName(p), teamId: w.userTeamId, age: p.age, note: st ? (p.mainPos === 'P' ? `一軍${st.pitch.g}登板` : `一軍${st.bat.g}試合`) : '一軍出場なし' });
  p.retired = true;
  p.teamId = null;
  if (off.faInfo) delete off.faInfo[p.id];
  const date = todayOf(w);
  w.season.news.unshift({ date, text: `【引退】${fullName(p)}（${p.age}歳）が、球団の勧めを受けて現役を引退しました（${careerLine(w, p)}）。この冬から、コーチの候補に入ります` });
  if (nominateHall(w, p)) w.season.news.unshift({ date, text: `【殿堂】引退した${fullName(p)}が、名選手の殿堂の候補になりました` });
  withRng(w, (rng) => addAlumni(w, rng, [{ player: p, team: w.userTeamId }], true));
  const a = w.alumni?.find((x) => x.coach.ex?.playerId === p.id);
  if (a) {
    (w.club!.coachPool ??= []).push(a.coach);
    // コーチの準備を先に完了にしていたら、候補が増えたので、もう一度知らせる
    if (off.done?.includes('coach')) {
      markOffTodo(w, 'coach', false);
      w.season.news.unshift({ date, text: `【オフの準備】${fullName(p)}がコーチの候補に加わったので、「コーチの入れ替え」の完了を外しました。もう一度確かめてください` });
    }
  }
  refreshFame(w);
  noteFanLoss(w, `${fullName(p)}の引退`, fanPenalty(w, 'retire', { proYears: p.proYears, attachment: p.attachment, releasesThisYear: 0 }));
  return { result: 'retired' };
}

/** 引き留めずに、FA宣言を認める */
export function letDeclareFa(w: World, playerId: number): string | null {
  const off = w.offseason;
  const talk = off?.contracts[playerId];
  if (!off || off.phase !== 'contracts' || !off.faInfo?.[playerId] || talk?.status !== 'pending') return '今はFA宣言を認める時期ではありません';
  talk.status = 'left';
  w.season.news.unshift({ date: todayOf(w), text: `【FA】${fullName(w.players.find((x) => x.id === playerId)!)}がFAを宣言しました` });
  return null;
}

setStartFirstYearHook(startFirstYear);
