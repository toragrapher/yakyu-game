// ホーム画面：自球団の今の様子、次の試合、日送りのボタン、直近の試合、順位、成績上位、選手の様子
import { ask, choose, tell } from '../ask';
import { DEFAULT_INTERLEAGUE_GAMES, DEFAULT_INTERLEAGUE_MODE, DEFAULT_TEAM_COUNTS, LEAGUE_NAMES } from '../../config/league';
import { advanceDay, createWorld, currentDate } from '../../core/season/advance';
import { addDays, dateLabel, daysBetween } from '../../core/season/dates';
import { levelPlayers } from '../../core/season/gameTeam';
import { hasDivisions, qualifiers, shownRank, wildRace } from '../../core/season/divisions';
import { rankOfTeam } from '../../core/season/standings';
import { raceView } from './race';
import { era } from '../../core/season/stats';
import { firstTeamLogs, probableStarter, streak, teamLeaders } from '../../core/season/teamSummary';
import type { GameMoney, GateResult, World } from '../../core/season/types';
import { fullName } from '../../core/labels';
import { TICKER_DAYS, TIRED_NOTICE } from '../../config/season';
import { teamSchedule } from '../../core/schedule/schedule';
import { ABILITY_NAME } from '../../core/abilities';
import { AUTUMN_MAX } from '../../config/autumn';
import { autumnCandidates, autumnOpen, autumnPicks } from '../../core/autumn';
import { markWord } from '../../core/mark';
import type { LeagueConfig, Player, Team } from '../../core/types';
import { POSTSEASON_NAMES } from '../../config/postseason';
import { app, DEV_MODE } from '../app';
import { esc, resultMark, teamChip } from '../common';
import { renderGameResult } from '../gameView';
import { endSkip, startSkip } from '../../core/skipSummary';
import { showSkipSummary } from '../skipSummary';
import { confirmPromises } from '../locker';
import { bindOffBar, deadlineNotice, offBar } from '../negotiation';
import { showLiveGame } from '../liveGame';
import { resetWizard } from '../founding/wizard';
import { logoSvg } from '../logo';
import { activeSeries, advancePostseasonDay, nextGameDate, nextPostDate, startPostseason } from '../../core/season/postseason';
import { postWeek, seriesHome, weekAhead, type WeekDay } from '../../core/season/week';
import { renderPostseason } from './postseasonView';
import { CAMP_RANKS, CAMP_SITES } from '../../config/camp';
import { SEATS } from '../../config/gate';
import { initAiClubs } from '../../core/aiClub';
import { availableFunds } from '../../core/finance';
import { deficitForecast, tenureRecord } from '../../core/gameover';
import { closeYear, finishCamp, syncFirstYear } from '../../core/offseason/offseason';
import { moneyLabel } from '../money';
import { openReinforceTab } from '../reinforce';
import { deleteSave, listSaves, loadWorld } from '../../save/db';
import { saveNow, saveStatus } from '../../save/autosave';
import { commitLocker } from '../../core/locker';
import { nearMilestones } from '../../core/career';
import { NEAR_SHOWN } from '../../config/career';
import { bgmCard, bindBgm } from '../bgm';
import { backupCard, bindBackup } from '../backup';
import { bindHall, hallDecision } from '../hall';
import { omens } from '../../core/awakening';
import { faceOf } from '../face';
import { showMoments } from '../moment';
import { parkShort } from '../ballpark';
import { EVENTS } from '../../config/revenue';
import { openClubTab } from '../club';
import { allstarCard, bindAllstar, rivalLine } from '../festival';
import { fanRows } from '../../core/fanLog';
import { fanTable } from '../fanCard';
import { runMarketShow, takeMarketEvents } from '../marketShow';
import { bindSalesNotice, salesNotice } from '../sales';
import { bindHeadNotice, headNotice } from '../headCoach';
import { bindRequests, requestCards } from '../requests';
import { bindOffTodo, offTodoCard, offTodoStop } from '../offTodo';
import { offTodoProblem } from '../../core/offTodo';
import { bindSupport, deficitCard, supportCard } from '../support';
import { stagePlayers, stageWord } from '../../core/stage';
import { fold } from '../fold';
import { bindStops, monthlyCard, ownerCard, ownerResult, predictCard, predictResult, stopsBox } from './seasonCards';
import { markStops, stopReasons } from '../../core/stops';
import { playerLink } from '../playerPage';
import { todayOf, visitsOpen } from '../../core/draft';

function defaultConfig(): LeagueConfig {
  return {
    teamCounts: [DEFAULT_TEAM_COUNTS[0], DEFAULT_TEAM_COUNTS[1]],
    games: null,
    interleague: { mode: DEFAULT_INTERLEAGUE_MODE, games: DEFAULT_INTERLEAGUE_GAMES },
    dh: [true, true],
    postseason: { teams: [3, 3], advantage: true },
  };
}

/** タイトル画面：セーブ枠（3つ）を選ぶ */
function renderStart(el: HTMLElement): void {
  if (!app.saves) {
    el.innerHTML = '<p class="muted" style="padding:24px">読み込み中…</p>';
    void listSaves().then((x) => { app.saves = x; app.refresh(); }, () => { app.saves = [null, null, null]; app.refresh(); });
    return;
  }
  const saves = app.saves;
  const firstEmpty = saves.findIndex((x) => !x) + 1;
  const when = (iso: string) => {
    const d = new Date(iso);
    return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  };
  el.innerHTML = `
    <div class="bc-title" style="--tc:#1b3b8f;--ts:#fff">
      <div class="bc-top"><span class="bc-tag">プレイボール</span></div>
      <div class="bc-name" style="margin:8px 0 4px">球団経営シミュレーション</div>
      <div class="bc-s">新規参入球団のGM兼監督として、球団を設立してペナントを戦います。</div>
    </div>
    ${saves.map((m, i) => {
      const slot = i + 1;
      const [team, at] = m ? m.label.split('｜') : ['', ''];
      return `<div class="card slot-card ${m ? '' : 'empty'}">
        <div class="slot-no">${slot}</div>
        <div class="slot-body">
          ${m ? `<div class="slot-team">${esc(team)}</div><div class="small">${esc(at ?? '')}</div><div class="muted small">保存 ${when(m.savedAt)}</div>` : '<div class="muted">空き</div>'}
        </div>
        <div class="slot-btns">
          ${m ? `<button data-load="${slot}">続きから</button><button class="sub" data-del="${slot}">消す</button>` : `<button data-new="${slot}">新しく始める</button>`}
        </div>
      </div>`;
    }).join('')}
    ${backupCard()}
    ${bgmCard()}
    ${DEV_MODE ? `<div class="card">
      <p class="muted small">開発用：AIが作った球団の1つを自球団にして、空いている枠ですぐ始めます。</p>
      <div class="row"><label>シード番号 <input id="st-seed" type="number" inputmode="numeric" value="${Math.floor(Math.random() * 100000)}" style="width:8em"></label>
      <button class="sub" id="st-go" ${firstEmpty ? '' : 'disabled'}>すぐ始める</button></div>
    </div>` : ''}`;
  el.querySelectorAll<HTMLButtonElement>('[data-new]').forEach((b) => b.addEventListener('click', () => {
    app.slot = Number(b.dataset.new);
    resetWizard();
    app.screen = 'found';
    app.refresh();
  }));
  el.querySelectorAll<HTMLButtonElement>('[data-load]').forEach((b) => b.addEventListener('click', async () => {
    const slot = Number(b.dataset.load);
    b.disabled = true;
    try {
      const rec = await loadWorld(slot);
      if (!rec) throw new Error('セーブが見つかりません');
      app.slot = slot;
      app.world = rec.world;
      app.lastGame = null;
      app.locker = null;
      app.screen = 'home';
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (await ask(`セーブ${slot}を読み込めませんでした（${msg}）。\nこのセーブを消しますか？`)) {
        await deleteSave(slot);
        app.saves = null;
      }
    }
    app.refresh();
  }));
  el.querySelectorAll<HTMLButtonElement>('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    const slot = Number(b.dataset.del);
    if (!await ask(`セーブ${slot}を消しますか？（元には戻せません）`)) return;
    await deleteSave(slot);
    app.saves = null;
    app.refresh();
  }));
  bindBackup(el);
  bindBgm(el);
  el.querySelector('#st-go')?.addEventListener('click', () => {
    const seed = Number((el.querySelector('#st-seed') as HTMLInputElement).value) || 1;
    app.slot = firstEmpty;
    app.world = createWorld(seed, defaultConfig(), 2027, 1, true);
    app.lastGame = null;
    app.refresh();
  });
}

/** 直近の自球団の試合を、試合速報で流す（結果はもう決まって保存されているので、途中で閉じてもよい） */
function playLive(): void {
  const w = app.world!;
  const lg = app.lastGame;
  if (!lg) return;
  const m = w.season.gameMoney?.at(-1);
  const log = lg.label ? null : firstTeamLogs(w)[0];
  const money = log?.gate ? gateBox(log.gate) : m ? moneyBox(m) : '';
  showLiveGame({ ...lg, userTeamId: w.userTeamId, after: featLines(log?.feats) + money });
}

/** この試合で達成した記録 */
const featLines = (feats?: string[]): string => (feats ?? []).map((t) => `<div class="feat">記録　${esc(t)}</div>`).join('');

/** もうすぐ節目の記録を迎える選手 */
function nearCard(w: World): string {
  const list = nearMilestones(w).slice(0, NEAR_SHOWN);
  return list.length ? fold('near', `もうすぐ記録`, `${list.map((x) => `<div class="near">${playerLink(x.player)}<span>${esc(x.text)}</span></div>`).join('')}`, { note: `${list.length}人`, cls: 'small' }) : '';
}

/** 覚醒の前ぶれが出ている選手（コーチの声） */
function omenCard(w: World): string {
  const list = omens(w);
  return list.length ? fold('omen', `コーチの声`, `${list.map((p) => `<div class="prow">${faceOf(p, 48)}<div class="grow"><b>${playerLink(p)}</b> <span class="muted small">${p.level === 'first' ? '一軍' : '二軍'}</span><div class="small">${esc(p.omen!.say)}</div></div></div>`).join('')}
    `, { open: true, note: `${list.length}人` }) : '';
}

/** 試合の精算の表示（席種の内訳がないとき） */
function moneyBox(m: GameMoney): string {
  if (!m.home) return awayBox(m);
  const net = m.ticket + m.goods - m.cost;
  return `<div class="bc-gate"><div class="bc-gate-grid">
      <div><span class="bc-k">観客</span><b>${m.fans.toLocaleString()}<small>人</small></b></div>
      <div><span class="bc-k">入場料</span><b>+${moneyLabel(m.ticket)}</b></div>
      <div><span class="bc-k">グッズ・飲食</span><b>+${moneyLabel(m.goods)}</b></div>
      <div><span class="bc-k">試合運営</span><b>−${moneyLabel(m.cost)}</b></div>
    </div><div class="bc-net">この試合の純損益 <b class="${net >= 0 ? 'win' : 'lose'}">${net >= 0 ? '+' : ''}${moneyLabel(net)}</b></div></div>`;
}

/** 1日進める（自球団の一軍の試合は詳しい結果を残す）。自球団の試合があれば true */
function stepOneDay(): boolean {
  const out = advanceDay(app.world!, true);
  if (out?.userGame) app.lastGame = { result: out.userGame.result, away: out.userGame.away, home: out.userGame.home };
  if (out?.allstar) app.allstar = out.allstar;
  return !!out?.userGame;
}

/**
 * 進める前に、ロッカールームの未確定の変更を片付ける。
 * 確定して進む／変更を捨てて進む／やめる を聞く。進めてよければ true
 */
async function settleLocker(): Promise<boolean> {
  const w = app.world!;
  const L = app.locker;
  if (L?.dirty) {
    const how = await choose('ロッカールームに未確定の変更があります。', ['確定して進む', '変更を捨てて進む', 'やめる']);
    if (how === 2) return false;
    if (how === 0) {
      if (!await confirmPromises(w, L)) return false;
      const why = commitLocker(w, L, todayOf(w));
      if (why) {
        tell(`確定できませんでした：${why}\nロッカールームで直してください。`);
        return false;
      }
    }
  }
  // 日が進むと一軍の顔ぶれが変わることがあるので、次に開くときに作り直す
  app.locker = null;
  return true;
}

/** 進むと月が替わって、今月の視察が無駄になるときに確かめる。進めてよければ true */
async function confirmVisits(w: World, days: number | 'end'): Promise<boolean> {
  const left = visitsOpen(w);
  if (!left) return true;
  const now = currentDate(w);
  const next = w.season.schedule.days[w.season.dayIndex + 1]?.date;
  const to = days === 'end' ? null : days === 1 ? next : addDays(now, days);
  if (to && to.slice(0, 7) === now.slice(0, 7)) return true;
  return ask(`${Number(now.slice(5, 7))}月のドラフト候補の視察が、まだ${left}回残っています。\n月が替わると、残りの回数は使えなくなります。\n視察をせずに進みますか？`);
}

/** 日数を指定して進める（途中で画面を更新し、固まらないようにする） */
async function run(days: number | 'end'): Promise<void> {
  const w = app.world!;
  if (app.busy || w.season.finished) return;
  if (!await confirmVisits(w, days) || !await settleLocker() || app.busy) return;
  const startDate = currentDate(w);
  app.busy = true;
  let played = false;
  const start = startSkip(w);
  /** 止まる設定の出来事で止まった理由（1日だけなら止まらない。シーズン終了まででは、設定したときだけ） */
  let stopped: string[] = [];
  const canStop = days === 'end' ? !!w.stops?.untilEnd : days > 1;
  const total = days === 'end' ? w.season.schedule.days.length - w.season.dayIndex : days;
  let done = 0;
  const tick = () => {
    const until = performance.now() + 30;
    while (performance.now() < until && !w.season.finished) {
      if (days !== 'end' && daysBetween(startDate, currentDate(w)) >= days) break;
      const before = canStop ? markStops(w) : null;
      played = stepOneDay();
      done++;
      if (before) stopped = stopReasons(w, before);
      if (stopped.length) break;
    }
    app.progress = days === 'end' ? done / Math.max(1, total) : 0;
    const finished = stopped.length > 0 || w.season.finished || (days !== 'end' && daysBetween(startDate, currentDate(w)) >= days);
    if (finished) {
      app.busy = false;
      app.progress = 0;
    }
    app.refresh();
    if (!finished) setTimeout(tick, 0);
    else {
      // 届いた交渉の回答を先に1件ずつ見せ、その後でまとめか試合速報を出す
      const sum = days !== 1 ? endSkip(w, start) : null;
      void runMarketShow(w, takeMarketEvents(w)).then(() => {
        if (sum) showSkipSummary(sum, stopped.length ? `${stopped.join('。')}。ここで止まりました` : '');
        else if (played) playLive();
      });
    }
  };
  tick();
}

/** 対戦カードに出す順位と勝敗（まだ試合がなければ出さない）。withLeague なら、どのリーグでの順位かも書く */
function rankLine(w: World, teamId: number, withLeague: boolean): string {
  const s = w.season.standings.first[teamId];
  if (!s || s.w + s.l + s.t === 0) return '';
  const at = shownRank(w, teamId);
  const league = withLeague ? `${LEAGUE_NAMES[w.teams.find((t) => t.id === teamId)!.league]} ` : '';
  return `<span class="bc-rank2">${league}${at.label ? `${at.label} ` : ''}<b>${at.rank}位</b></span><span class="bc-rec">${s.w}勝${s.l}敗${s.t ? `(${s.t})` : ''}</span>`;
}

function pitcherLine(w: World, p: Player | null): string {
  if (!p) return '未定';
  const s = w.season.stats.first[p.id]?.pitch;
  const rec = s && s.g ? ` <span class="muted small">${s.w}勝${s.l}敗 防${era(s).toFixed(2)}</span>` : '';
  return `${esc(fullName(p))}${rec}`;
}

/** ポストシーズンを進める（1日、今のシリーズの終わりまで、または最後まで） */
async function runPost(mode: 'day' | 'series' | 'end'): Promise<void> {
  const w = app.world!;
  if (app.busy) return;
  if (!await settleLocker() || app.busy) return;
  if (!w.season.postseason) startPostseason(w);
  const step = () => {
    const out = advancePostseasonDay(w);
    if (out?.userGame) app.lastGame = { result: out.userGame.result, away: out.userGame.away, home: out.userGame.home, label: out.userGame.seriesName };
    return out;
  };
  if (mode === 'day') {
    const out = step();
    app.refresh();
    if (out?.userGame) playLive();
    return;
  }
  app.busy = true;
  const start = startSkip(w);
  // 自球団のシリーズが終わるまで（なければ、ほかの球団のシリーズが1つ終わるまで）
  const now = activeSeries(w);
  const goal = now.filter((x) => x.teams.includes(w.userTeamId));
  const over = () => w.season.postseason!.finished || (mode === 'series' && (goal.length ? goal : now).some((x) => x.winnerId != null));
  const tick = () => {
    const until = performance.now() + 30;
    while (performance.now() < until && !over()) if (!step()) break;
    if (over()) app.busy = false;
    app.refresh();
    if (app.busy) setTimeout(tick, 0);
    else showSkipSummary(endSkip(w, start));
  };
  tick();
}

/** 自動セーブの状態 */
function saveLine(): string {
  const st = saveStatus();
  if (st.error) return `<span class="lose">保存できませんでした：${esc(st.error)}</span>`;
  if (!st.savedAt) return '自動で保存します（この端末の中に保存）';
  const t = st.savedAt;
  return `自動保存しました（${t.getHours()}:${String(t.getMinutes()).padStart(2, '0')}）`;
}

/** ホーム・ビジターの印 */
function haChip(home: boolean): string {
  return `<span class="chip" style="background:${home ? 'var(--accent)' : 'var(--line)'};color:${home ? '#fff' : 'var(--text)'}">${home ? 'ホーム' : 'ビジター'}</span>`;
}

/** ホームゲームの観客と収支（中継の数字パネル） */
function gateBox(g: GateResult): string {
  const seats = SEATS.map((x) => `${x.name.replace('席', '')} ${g.seats[x.key].toLocaleString()}${g.soldOut.includes(x.key) ? '<b class="bc-full">満員</b>' : ''}`).join('・');
  return `<div class="bc-gate">
    <div class="bc-gate-grid">
      <div><span class="bc-k">観客</span><b>${g.attendance.toLocaleString()}<small>人</small></b></div>
      <div><span class="bc-k">入場料</span><b>+${moneyLabel(g.ticket)}</b></div>
      <div><span class="bc-k">グッズ・飲食</span><b>+${moneyLabel(g.goods)}</b></div>
      <div><span class="bc-k">試合運営</span><b>−${moneyLabel(g.cost)}</b></div>
    </div>
    ${g.event ? `<div class="small"><span class="fit good">イベント</span>${EVENTS[g.event].name}（費用は試合運営に含みます）</div>` : ''}<div class="muted small">${seats}</div>
    <div class="bc-net">この試合の純損益 <b class="${g.net >= 0 ? 'win' : 'lose'}">${g.net >= 0 ? '+' : ''}${moneyLabel(g.net)}</b></div>
  </div>`;
}

/** ビジターの試合の精算（応援に来たファンのグッズ収入だけ） */
export function awayBox(m: GameMoney): string {
  return `<div class="bc-gate">
    <div class="bc-gate-grid">
      <div><span class="bc-k">応援に来たファン</span><b>${m.fans.toLocaleString()}<small>人</small></b></div>
      <div><span class="bc-k">グッズ</span><b>+${moneyLabel(m.goods)}</b></div>
    </div>
    <div class="bc-net">この試合の純損益 <b class="win">+${moneyLabel(m.goods)}</b></div>
  </div>`;
}

/** キャンプ地の選択（画面を描き直しても残す） */
let campChoice: string = CAMP_SITES.find((x) => x.rank === 'B')!.id;

/** ドラフトの後の流れ：年度を締める → 契約更改 → 戦力の整理 → キャンプ → 翌年 */
function offseasonPanel(w: World): string {
  const off = w.offseason;
  if (!off) {
    return `<p class="small">ドラフト会議が終わりました。</p>
      <button id="os-close" style="width:100%">${w.season.year}年度を締める</button>`;
  }
  const cal = offBar(w);
  if (off.phase === 'contracts') return `${cal}<p><b>契約更改</b></p><button id="go-contract" style="width:100%">契約更改へ（補強）</button>${autumnOpen(w) && autumnCandidates(w).length ? `<button class="sub" id="go-autumn" style="width:100%;margin-top:8px">教育リーグ派遣へ（球団）　${autumnPicks(w).length}/${AUTUMN_MAX}人</button>` : ''}`;
  if (off.phase === 'fa') return `${cal}<p><b>FA交渉</b></p><button id="go-market" style="width:100%">FA交渉へ</button>`;
  if (off.phase === 'active') return `${cal}<p><b>現役ドラフト</b></p><button id="go-contract" style="width:100%">現役ドラフトへ（補強）</button>`;
  if (off.phase === 'roster') return `${cal}<p><b>自由契約交渉</b></p><button id="go-market" style="width:100%">自由契約交渉へ</button>
    <p style="margin-top:12px"><b>戦力の整理</b></p><button class="sub" id="go-contract" style="width:100%">戦力の整理へ</button>`;
  const funds = availableFunds(w);
  return `<p><b>キャンプ</b></p>
    <p class="small">使える資金：<b>${moneyLabel(funds)}</b></p>
    ${CAMP_SITES.map((site) => {
      const { cost, mult } = CAMP_RANKS[site.rank];
      const ok = site.rank === 'C' || funds >= cost;
      return `<label class="prow" style="${ok ? '' : 'opacity:.5'}"><input type="radio" name="camp" value="${site.id}" ${campChoice === site.id ? 'checked' : ''} ${ok ? '' : 'disabled'}>
        <div class="grow"><b>${esc(site.name)}</b> <span class="rank rank-${site.rank === 'S' ? 'S' : site.rank === 'A' ? 'A' : site.rank === 'B' ? 'B' : 'C'}">${site.rank}</span>
        <div class="small muted">${site.focus === 'all' || site.focus.length === 8 ? '全能力' : site.focus.map((k) => ABILITY_NAME[k]).join('・')}（効果×${mult}）</div></div><span class="small">${moneyLabel(cost)}</span></label>`;
    }).join('')}
    ${offTodoStop(w)}
    <button id="os-camp" style="width:100%;margin-top:8px" ${offTodoProblem(w) ? 'disabled' : ''}>キャンプを行い、${off.firstYear ? w.season.year : w.season.year + 1}年の開幕へ</button>`;
}

/** 今年のポストシーズンに出て、経験を積んだ選手 */
function stageCard(w: World): string {
  const list = stagePlayers(w, w.userTeamId);
  return list.length ? fold('stage', 'ポストシーズンの経験', `${list.map((p) => `<div class="near">${playerLink(p)}<span>${p.stage!.g}試合　愛着 <b class="win">+${p.stage!.love}</b>　経験 <b>${stageWord(p)}</b></span></div>`).join('')}
    `, { note: `${list.length}人`, cls: 'small' }) : '';
}

/** 年度を締めたあとの記録（表彰・引退・決算） */
function yearSummary(w: World): string {
  const off = w.offseason;
  if (!off) return '';
  const team = (id: number) => w.teams.find((t) => t.id === id);
  const awards = ([0, 1] as const).map((lg) => fold(`awards${lg}`, `${LEAGUE_NAMES[lg]} 表彰`, `<table class="box">
    ${off.awards.filter((a) => a.league === lg).map((a) => `<tr class="${a.teamId === w.userTeamId ? 'mine' : ''}"><td class="tl small">${esc(a.title)}</td><td class="tl">${esc(a.playerName)} ${teamChip(team(a.teamId))}</td><td class="small">${esc(a.value)}</td></tr>`).join('')}
  </table>`)).join('');
  const mineRetired = off.retired.filter((r) => r.teamId === w.userTeamId);
  const ledger = (w.finance?.ledger ?? []).filter((x) => x.year === off.year);
  const net = ledger.reduce((s2, x) => s2 + x.amount, 0);
  // 成長レポート（自球団）：総合の変化の大きい順
  const diff = (g: { before: number; after: number }) => Math.round(g.after) - Math.round(g.before);
  const kept = (off.growth ?? []).filter((g) => w.players.some((p) => p.id === g.playerId && p.teamId === w.userTeamId && !p.retired));
  const gRow = (g: (typeof kept)[number]) => `<tr><td class="tl">${esc(g.name)}</td><td>${Math.round(g.before)} → <b>${Math.round(g.after)}</b></td><td class="${diff(g) > 0 ? 'win' : 'lose'}">${diff(g) > 0 ? '+' : '−'}${Math.abs(diff(g))}</td></tr>`;
  const ups = kept.filter((g) => diff(g) > 0).sort((a, b) => diff(b) - diff(a)).slice(0, 8);
  const downs = kept.filter((g) => diff(g) < 0).sort((a, b) => diff(a) - diff(b)).slice(0, 5);
  const report = kept.length ? fold('growth', `成長レポート（総合の変化）`, `<table class="box">
    <tr><th class="tl">伸びた選手</th><th>総合</th><th>変化</th></tr>${ups.map(gRow).join('') || '<tr><td class="tl muted" colspan="3">いません</td></tr>'}
    <tr><th class="tl">落ちた選手</th><th>総合</th><th>変化</th></tr>${downs.map(gRow).join('') || '<tr><td class="tl muted" colspan="3">いません</td></tr>'}</table>`, { open: true }) : '';
  const log = w.season.fanLog;
  const f = w.fans?.[w.userTeamId];
  const fans = log && f && !off.firstYear ? fold('fanYear', `${off.year}年のファンの動き`, `${fanTable(log.from, [f.core, f.light], fanRows(log))}${log.partial ? '<p class="muted small">この年は、途中から記録しています。</p>' : ''}`) : '';
  return `${ownerResult(w)}${report}${stageCard(w)}${fans}${awards}
    ${off.fanLoss?.length ? fold('fanLoss', `選手の扱いで離れたファン`, `${off.fanLoss.map((x) => `<div>${esc(x.text)}：コア層 <span class="lose">−${x.lost.toLocaleString()}人</span></div>`).join('')}`, { cls: 'small' }) : ''}
    ${fold('retire', `引退`, `${mineRetired.length ? mineRetired.map((r) => `<div>${esc(r.name)}（${r.age}歳・${esc(r.note)}）</div>`).join('') : '<p class="muted">自球団の引退選手はいません。</p>'}
      <p class="muted">リーグ全体で${off.retired.length}人が引退しました。</p>`, { note: mineRetired.length ? `自球団${mineRetired.length}人` : '', cls: 'small' })}
    ${w.finance ? fold('yearMoney', `${off.year}年の収支（${moneyLabel(net)}）`, `<table class="box">${ledger.map((x) => `<tr><td class="tl small">${esc(x.label)}</td><td class="${x.amount < 0 ? 'lose' : 'win'}" style="text-align:right;white-space:nowrap">${x.amount >= 0 ? '+' : ''}${moneyLabel(x.amount)}</td></tr>`).join('')}</table>
      <p class="small">残高 <b>${moneyLabel(w.finance.balance)}</b></p>`) : ''}`;
}

/** 球団設立の年：開幕の前に、ドラフト → 戦力の整理 → キャンプ */
function firstYearPanel(w: World): string {
  const off = w.offseason!;
  const steps = ['ドラフト会議', '戦力の整理', 'キャンプ', '開幕'];
  const cur = off.phase === 'draft' ? 0 : off.phase === 'roster' ? 1 : 2;
  const bar = `<div class="seg" style="margin-bottom:8px">${steps.map((x, i) => `<button class="${i === cur ? 'on' : ''}" disabled>${x}</button>`).join('')}</div>`;
  if (off.phase === 'draft') {
    return `${bar}<p><b>球団設立の年です。</b>今いる選手は${w.players.filter((p) => p.teamId === w.userTeamId && !p.retired).length}人です。</p>
      <button id="go-draft" style="width:100%">ドラフト会議へ（補強）</button>`;
  }
  return bar + offseasonPanel(w);
}

/** レギュラーシーズン後の「次の試合」欄 */
function postseasonPanel(w: World, myRank: number): string {
  const ps = w.season.postseason;
  const me = w.userTeamId;
  if (!ps) {
    const league = w.teams.find((t) => t.id === me)!.league;
    // 地区制の年は、地区優勝かワイルドカードで進出する
    const by = hasDivisions(w) ? qualifiers(w, league).find((x) => x.teamId === me) : undefined;
    const qualified = hasDivisions(w) ? !!by : myRank <= w.config.postseason.teams[league];
    return `<p><b>レギュラーシーズン終了</b>　${by ? by.name : `${shownRank(w, me).label}${myRank}位`}で${qualified ? '<span class="win">ポストシーズン進出！</span>' : 'ポストシーズン進出はなりませんでした'}</p>
      <button id="ps-start" style="width:100%">ポストシーズンを始める</button>`;
  }
  if (ps.finished) {
    const champ = w.teams.find((t) => t.id === ps.championId)!;
    const draftDone = w.draft?.year === w.season.year && w.draft.phase === 'done';
    const head = `<p><b>${champ.id === me ? '日本一になりました！' : `${esc(champ.name)}が日本一になりました`}</b></p>`;
    if (!draftDone) return `${head}<button id="go-draft" style="width:100%">ドラフト会議へ（補強）</button>`;
    return head + offseasonPanel(w);
  }
  const mine = activeSeries(w).find((x) => x.teams.includes(me));
  const day = nextPostDate(w)!;
  let head: string;
  if (mine) {
    const at = mine.teams.indexOf(me) as 0 | 1;
    const no = mine.games.length;
    const date = nextGameDate(w, mine);
    const wins = (t: Team) => { const i = mine.teams.indexOf(t.id); return `<span class="bc-rank2"><b>${mine.wins[i]}勝</b></span><span class="bc-rec">${i === 0 && mine.advantage ? `うち${mine.advantage}勝は先行分` : `シーズン${rankOfTeam(w, 'first', t.id)}位`}</span>`; };
    head = `<div class="ps-head">${esc(mine.name)}<span class="muted small">先に${mine.winsNeeded}勝で勝ち抜け</span></div>
      ${matchCard(w, { date, opp: w.teams.find((t) => t.id === mine.teams[1 - at])!, home: seriesHome(mine, no) === at, tag: `第${no + 1}戦`, line: wins })}
      ${weekStrip(w, postWeek(w, mine))}
      ${day < date ? `<p class="muted small">自球団の試合は${dateLabel(date)}からです。${dateLabel(day)}は、ほかの球団の試合だけがあります。</p>` : ''}`;
  } else {
    const left = activeSeries(w).map((x) => `${esc(seriesShort(x.name))}：${x.teams.map((id) => esc(w.teams.find((t) => t.id === id)!.shortName)).join(' 対 ')}（${x.wins.join('-')}）`);
    const alive = ps.seeds.flat().includes(me) && !ps.series.some((x) => x.winnerId != null && x.teams.includes(me) && x.winnerId !== me);
    head = `<div class="bc-strip"><span>次の試合</span><b>${dateLabel(day)}</b></div>
      <p class="small">${alive ? '自球団は、次の対戦相手が決まるのを待っています。' : '自球団の試合は、もうありません。'}ほかの球団の試合を進めます。</p>
      <p class="small">${left.join('<br>')}</p>`;
  }
  const off = app.busy ? 'disabled' : '';
  return `${head}
    ${app.busy ? '<p class="muted">進めています…</p>' : ''}
    <button class="bc-go" data-ps="day" ${off}>▶ 1日進む</button>
    <div class="bc-go2"><button class="sub" data-ps="series" ${off}>シリーズ終了まで</button><button class="sub" data-ps="end" ${off}>最後まで</button></div>`;
}

/** 解任の画面：在任中の成績を見せて、タイトルへ戻る */
function renderFired(el: HTMLElement, w: World): void {
  const me = w.teams.find((t) => t.id === w.userTeamId)!;
  const r = tenureRecord(w);
  const pct = r.w + r.l > 0 ? (r.w / (r.w + r.l)).toFixed(3).replace(/^0/, '') : '-';
  el.innerHTML = `
    <div class="card" style="text-align:center;margin-top:12px">
      ${logoSvg(me.logo, 72)}
      <h1>GM解任</h1>
      <p>${esc(w.tenure!.fired!)}、${esc(me.name)}のGMを解任されました。</p>
      <p class="muted small">${r.years}年間、おつかれさまでした。</p>
      <p>通算 <b>${r.w}勝${r.l}敗${r.t ? `(${r.t})` : ''}</b></p>
    </div>
    <h2>在任中の成績</h2>
    <div class="tiles">${([
      ['勝率', pct], ['最高順位', `${r.best}位`], ['Aクラス', `${r.aClass}回`], ['リーグ優勝', `${r.league}回`], ['日本一', `${r.champion}回`], ['タイトル', `${r.titles}個`],
    ] as const).map(([k, v]) => `<div class="tile"><div class="tile-k">${k}</div><div class="tile-v" style="font-size:18px">${v}</div></div>`).join('')}</div>
    <h2>年ごとの順位</h2>
    <div class="card"><table class="box"><tr><th class="tl">年</th><th>順位</th><th>勝敗</th></tr>${(w.history ?? []).filter((h) => h.user).map((h) => `<tr><td class="tl">${h.year}年</td><td>${h.user!.rank}位${h.championId === me.id ? '・日本一' : h.leagueWinners.includes(me.id) ? '・リーグ優勝' : ''}</td><td>${h.user!.w}勝${h.user!.l}敗${h.user!.t ? `(${h.user!.t})` : ''}</td></tr>`).join('')}</table>
      <p class="small">最後の残高：${moneyLabel(w.finance?.balance ?? 0)}</p></div>
    <button id="fired-title" style="width:100%">タイトルへ戻る</button>`;
  el.querySelector('#fired-title')!.addEventListener('click', async () => {
    await saveNow();
    app.world = null;
    app.lastGame = null;
    app.locker = null;
    app.saves = null;
    app.refresh();
  });
}

/** 今月の視察が残っていることの知らせ */
function visitCard(w: World): string {
  const left = visitsOpen(w);
  if (!left || w.offseason?.firstYear) return '';
  return `<button class="visit-card" id="go-visit"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6.5" cy="15.5" r="4"/><circle cx="17.5" cy="15.5" r="4"/><path d="M10.5 15.5h3M3 14 5.5 6h3l1 6M21 14l-2.5-8h-3l-1 6"/></svg><span>${Number(todayOf(w).slice(5, 7))}月のドラフト候補の視察：<b>残り${left}回</b></span><i>▶</i></button>`;
}

type NewsFilter = 'all' | 'ability' | 'other';
let newsFilter: NewsFilter = 'all';
let newsShown = 15;
let newsOpen = false;

/** お知らせ：能力の変化とそのほかで絞り込める */
function newsCard(w: World): string {
  if (!w.season.news.length) return '';
  const list = w.season.news.filter((n) => newsFilter === 'all' || (newsFilter === 'ability') === !!n.kind);
  const tabs: [NewsFilter, string][] = [['all', 'すべて'], ['ability', '成長・衰え'], ['other', 'そのほか']];
  const cls = { ability: 'news-sum', up: 'news-up', down: 'news-down' } as const;
  return `<details class="card" id="news" ${newsOpen ? 'open' : ''}><summary><b>お知らせ</b></summary>
    <div class="seg" style="margin-top:8px">${tabs.map(([k, l]) => `<button data-news="${k}" class="${k === newsFilter ? 'on' : ''}">${l}</button>`).join('')}</div>
    <ul class="list">${list.slice(0, newsShown).map((n) => `<li class="small ${n.kind ? cls[n.kind] : ''}">${n.kind === 'up' ? '<b>▲</b> ' : n.kind === 'down' ? '<b>▼</b> ' : ''}${dateLabel(n.date)} ${esc(n.text)}</li>`).join('') || '<li class="muted">まだありません</li>'}</ul>
    ${list.length > newsShown ? `<button class="sub" id="news-more" style="width:100%">もっと見る（残り${list.length - newsShown}件）</button>` : ''}</details>`;
}

/** 次の試合のカード（レギュラーシーズンとポストシーズンで同じ形） */
function matchCard(w: World, m: { date: string; opp: Team; home: boolean; tag: string; line: (t: Team) => string }): string {
  const me = w.teams.find((t) => t.id === w.userTeamId)!;
  const homeTeam = m.home ? me : m.opp;
  const side = (t: Team, isHome: boolean, right = false) => `
      <div class="bc-side ${right ? 'right' : ''}" style="--tc:${t.colorMain}">
        ${logoSvg(t.logo, 46)}<b>${esc(t.shortName)}</b><span>${isHome ? 'ホーム' : 'ビジター'}</span>${m.line(t)}${markWord(w, t.id) ? `<span class="bc-mark">マーク ${markWord(w, t.id)}</span>` : ''}
      </div>`;
  const sp = (t: Team) => `<div class="bc-sp"><span class="bc-dot" style="background:${t.colorMain}"></span>${esc(t.shortName)}　${pitcherLine(w, probableStarter(w, t.id, m.date))}</div>`;
  return `
      <div class="bc-strip"><span>次の試合</span><b>${dateLabel(m.date)}</b>${m.tag ? `<span class="bc-tag">${esc(m.tag)}</span>` : ''}</div>
      <div class="bc-vs">${side(me, m.home)}<div class="bc-mid">対</div>${side(m.opp, !m.home, true)}</div>
      ${rivalLine(w, m.opp.id)}
      <div class="bc-stadium">${esc(homeTeam.stadium.name)}<div class="small">${parkShort(w, homeTeam)}</div></div>
      <div class="bc-starters">
        <div><span class="bc-k">予告先発</span></div>
        ${sp(me)}${sp(m.opp)}
      </div>`;
}

/** メインの順位表に、ワイルドカード争いを出しているか（地区制の年だけ） */
let showWild = false;
/** ワイルドカード争いの表：地区の首位を除いた順位。線より上が進出圏 */
function wildTable(w: World, lg: 0 | 1): string {
  const rows = wildRace(w, lg);
  const { left } = raceView(w, rows.map((x) => x.row), '');
  const n = rows.filter((x) => x.in).length;
  return `<table class="box wc-table"><tr><th></th><th class="tl">球団</th><th>勝</th><th>敗</th><th>分</th><th>差</th><th>残</th></tr>
      ${rows.map(({ row, lead, in: ok }, i) => {
        const t = w.teams.find((x) => x.id === row.teamId)!;
        return `<tr class="${t.id === w.userTeamId ? 'mine' : ''} ${i === n - 1 ? 'wc-line' : ''}"><td class="bc-rank">${i + 1}</td><td class="tl"><span class="bc-bar" style="background:${t.colorMain}"></span>${esc(t.name)}</td><td>${row.w}</td><td>${row.l}</td><td>${row.t}</td><td>${ok ? `<span class="win">${lead ? `+${lead.toFixed(1)}` : '圏内'}</span>` : lead ? (-lead).toFixed(1) : '0.0'}</td><td>${left(row.teamId)}</td></tr>`;
      }).join('')}</table>`;
}

/** これから1週間の日程（試合のない日は移動日） */
function weekStrip(w: World, days: WeekDay[]): string {
  if (!days.length) return '';
  return `<div class="wk">${days.map((d) => {
    const [md, wd] = dateLabel(d.date).replace(')', '').split('(');
    const t = d.opponent != null ? w.teams.find((x) => x.id === d.opponent)! : null;
    return `<div class="wk-d ${d.kind} ${d.maybe ? 'maybe' : ''}"><span class="wk-k">${md}<br>${wd}</span>${t ? `<b style="--tc:${t.colorMain}">${esc(t.shortName)}</b><span class="wk-ha ${d.home ? 'home' : ''}">${d.no ? `第${d.no}戦` : d.home ? 'ホーム' : 'ビジター'}</span>` : `<span class="wk-off">${d.kind === 'allstar' ? 'オール<br>スター' : '移動日'}</span>`}</div>`;
  }).join('')}</div>`;
}

interface ScoreInfo { date: string; home: boolean; opponentId: number; runsFor: number; runsAgainst: number; result: 'W' | 'L' | 'T'; win: string | null; loss: string | null; save: string | null; summary: string[]; tag?: string; more: string; }
/** 直近の試合のカード（レギュラーシーズンとポストシーズンで同じ形） */
function scoreCard(w: World, g: ScoreInfo): string {
  const me = w.teams.find((t) => t.id === w.userTeamId)!;
  const oppT = w.teams.find((t) => t.id === g.opponentId)!;
  const [awayT, homeT] = g.home ? [oppT, me] : [me, oppT];
  const [awayRuns, homeRuns] = g.home ? [g.runsAgainst, g.runsFor] : [g.runsFor, g.runsAgainst];
  const lg = app.lastGame;
  const row = (t: Team, runs: number, other: number) => `
      <div class="bc-srow ${runs > other ? 'lead' : ''}" style="--tc:${t.colorMain}">
        <span class="bc-sname">${esc(t.shortName)}</span><span class="bc-sruns">${runs}</span>
      </div>`;
  const res = g.result === 'W' ? '<span class="bc-res win">勝</span>' : g.result === 'L' ? '<span class="bc-res lose">敗</span>' : '<span class="bc-res">分</span>';
  return `
    <div class="card bc-last">
      <div class="bc-strip"><span>直近の試合</span><b>${dateLabel(g.date)}</b>${haChip(g.home)}${g.tag ? `<span class="bc-tag">${esc(g.tag)}</span>` : ''}</div>
      <div class="bc-score">
        <div class="bc-rows">${row(awayT, awayRuns, homeRuns)}${row(homeT, homeRuns, awayRuns)}</div>
        ${res}
      </div>
      <div class="muted small" style="margin-top:4px">${esc(homeT.stadium.name)}${g.home ? '' : '（相手の本拠地）'}　${[g.win ? `勝 ${esc(g.win)}` : '', g.loss ? `負 ${esc(g.loss)}` : '', g.save ? `S ${esc(g.save)}` : ''].filter(Boolean).join('　')}</div>
      ${g.summary.map((t) => `<div class="bc-telop ${g.result === 'W' ? 'good' : g.result === 'L' ? 'bad' : ''}">${esc(t)}</div>`).join('')}
      ${g.more}
      ${lg && !!lg.label === !!w.season.postseason && lg.result.awayId + lg.result.homeId === me.id + g.opponentId ? `<details><summary class="small">スコアと成績を見る</summary>${renderGameResult(lg.result, lg.away, lg.home, me.id)}</details>` : ''}
    </div>`;
}

/** シリーズの短い名前（リーグ名とプレーオフの部分を除く） */
const seriesShort = (name: string) => name.replace(/^.+リーグ /, '').replace(`${POSTSEASON_NAMES.league} `, '');

/** ポストシーズンでの、自球団の直近の試合 */
function postLastCard(w: World): string {
  const me = w.userTeamId;
  const all = w.season.postseason!.series.filter((x) => x.teams.includes(me)).flatMap((x) => x.games.map((g, i) => ({ g, tag: `${seriesShort(x.name)} 第${i + 1}戦` })));
  const last = all.sort((a, b) => a.g.date.localeCompare(b.g.date)).at(-1);
  if (!last) return '';
  const { g } = last;
  const home = g.homeId === me;
  const money = w.season.gameMoney?.at(-1);
  return scoreCard(w, {
    date: g.date, home, opponentId: home ? g.awayId : g.homeId, runsFor: g.score[home ? 1 : 0], runsAgainst: g.score[home ? 0 : 1],
    result: g.winnerId == null ? 'T' : g.winnerId === me ? 'W' : 'L', win: g.win, loss: g.loss, save: g.save, summary: g.summary, tag: last.tag,
    more: money?.post && money.date === g.date ? moneyBox(money) : '',
  });
}

export function renderHome(el: HTMLElement): void {
  const w = app.world;
  if (!w) return renderStart(el);
  if (w.tenure?.fired) return renderFired(el, w);
  syncFirstYear(w);
  const me = w.teams.find((t) => t.id === w.userTeamId)!;
  const st = w.season.standings.first[me.id];
  const date = currentDate(w);
  const sched = teamSchedule(w.season.schedule, me.id);
  const next = w.season.finished ? undefined : sched.find((x) => x.date >= date);
  const opp = next ? w.teams.find((t) => t.id === next.opponent) : undefined;
  const logs = firstTeamLogs(w);
  const last10 = logs.slice(0, 10);
  const sk = streak(w);
  // 地区制の年は、地区の順位を出す
  const local = shownRank(w, me.id);
  const table = local.rows;
  const pennant = raceView(w, table, local.label ? '地区優勝' : '優勝');
  const myRow = local.rank - 1;
  const split = !!local.label;
  // ワイルドカード争いの位置（地区の首位なら出さない）
  const race = hasDivisions(w) && st.w + st.l > 0 ? wildRace(w, me.league) : [];
  const wcAt = race.findIndex((x) => x.row.teamId === me.id);
  const wc = race[wcAt];
  const gb = table[myRow].gb;
  const pct = st.w + st.l > 0 ? (st.w / (st.w + st.l)).toFixed(3).replace(/^0/, '') : '.000';
  const leaders = teamLeaders(w, me.id);
  const first = levelPlayers(w, me.id, 'first');
  const hot = first.filter((p) => p.condition === 5);
  const cold = first.filter((p) => p.condition === 1);
  const tired = first.filter((p) => p.fatigue >= TIRED_NOTICE);
  const hurt = w.players.filter((p) => p.teamId === me.id && !p.retired && p.injury).sort((a, b) => a.injury!.days - b.injury!.days);
  const lastLog = logs[0];

  // 次の試合（中継の対戦カード）
  const matchup = next && opp ? matchCard(w, { date: next.date, opp, home: next.home, tag: next.interleague ? '交流戦' : '', line: (t) => rankLine(w, t.id, !!next.interleague) }) + weekStrip(w, weekAhead(w)) : '';

  // 直近の試合（中継のスコア表示）
  let lastCard = '';
  if (w.season.postseason) lastCard = w.offseason ? '' : postLastCard(w);
  else if (lastLog) {
    lastCard = scoreCard(w, {
      date: lastLog.date, home: lastLog.home, opponentId: lastLog.opponentId, runsFor: lastLog.runsFor, runsAgainst: lastLog.runsAgainst, result: lastLog.result,
      win: lastLog.win, loss: lastLog.loss, save: lastLog.save, summary: lastLog.summary,
      more: `${featLines(lastLog.feats)}
      ${lastLog.fanDelta != null ? `<div class="small" style="margin-top:6px">ファン <b class="${lastLog.fanDelta >= 0 ? 'win' : 'lose'}">${lastLog.fanDelta >= 0 ? '+' : ''}${lastLog.fanDelta.toLocaleString()}人</b></div>` : ''}
      ${lastLog.gate ? gateBox(lastLog.gate) : lastLog.money ? awayBox(lastLog.money) : ''}`,
    });
  }

  // 流れる帯は、この3日間の出来事だけ。1人ずつの能力の変化は出さない（人数のまとめだけ）
  const today = todayOf(w);
  const recent = (d: string) => { const n = d ? daysBetween(d, today) : 99; return n >= 0 && n <= TICKER_DAYS; };
  const news = w.season.news.filter((n) => n.kind !== 'up' && n.kind !== 'down' && recent(n.date)).slice(0, 8);
  el.innerHTML = `
    <div class="bc-title" style="--tc:${me.colorMain};--ts:${me.colorSub}">
      <div class="bc-top"><span class="bc-tag">${w.season.year}年</span><span>${w.offseason?.firstYear ? '開幕前' : w.season.postseason && !w.offseason ? (w.season.postseason.finished ? 'ポストシーズン終了' : `ポストシーズン　${dateLabel(nextPostDate(w) ?? w.season.postseason.date)}`) : w.season.finished ? 'レギュラーシーズン終了' : `${dateLabel(date)}${next && next.date > date ? '　移動日' : ''}`}</span></div>
      <div class="bc-team">${logoSvg(me.logo, 54)}<div class="bc-name">${esc(me.name)}</div></div>
      <div class="bc-stats">
        <div class="bc-stat"><span class="bc-k">${local.label || LEAGUE_NAMES[me.league]}</span><span class="bc-v">${myRow + 1}<small>位</small></span><span class="bc-s">${pennant.won(me.id) ? `<b class="win">${local.label ? '地区優勝' : '優勝'}決定</b>` : myRow === 0 ? (table[1] ? `2位と${table[1].gb.toFixed(1)}差` : '') : `首位と${gb.toFixed(1)}差`}</span></div>
        <div class="bc-stat"><span class="bc-k">勝敗</span><span class="bc-v">${st.w}-${st.l}${st.t ? `<small>(${st.t})</small>` : ''}</span><span class="bc-s">勝率${pct}</span></div>
        <div class="bc-stat"><span class="bc-k">${sk ? (sk.kind === 'W' ? '連勝' : '連敗') : '連勝・連敗'}</span><span class="bc-v ${sk?.kind === 'W' ? 'hot' : ''}">${sk ? sk.count : 'なし'}</span><span class="bc-s">二軍${rankOfTeam(w, 'farm', me.id)}位</span></div>
      </div>
      ${w.finance ? `<div class="bc-money">${w.fans?.[me.id] ? `<span>ファン <b>${((w.fans[me.id].core + w.fans[me.id].light) / 10000).toFixed(1)}万人</b></span>` : ''}${wc ? `<span>WC争い <b>${wcAt + 1}番手</b>（${wc.in ? '圏内' : wc.lead ? `圏内と${(-wc.lead).toFixed(1)}差` : '圏内と並ぶ'}）</span>` : ''}</div>` : ''}
      ${last10.length ? `<div class="last10">${last10.slice().reverse().map((g) => `<span class="m-${g.result}">${resultMark(g.result)}</span>`).join('')}<span class="bc-s">最近${last10.length}試合 ${last10.filter((g) => g.result === 'W').length}勝${last10.filter((g) => g.result === 'L').length}敗${last10.some((g) => g.result === 'T') ? `(${last10.filter((g) => g.result === 'T').length})` : ''}</span></div>` : ''}
    </div>

    ${news.length ? `<div class="bc-ticker"><span class="bc-ticker-label">速報</span><div class="bc-ticker-track"><span>${news.map((n) => `${dateLabel(n.date)}　${esc(n.text)}`).join('　　◆　　')}</span></div></div>` : ''}

    ${w.tenure?.warnings.length ? `<div class="card small" style="border-left:4px solid #ff5a5a"><b style="color:#ff7a7a">オーナーからの警告</b>${w.tenure.warnings.map((x) => `<p>${esc(x)}</p>`).join('')}</div>` : ''}${deficitCard(w)}${supportCard(w)}${requestCards(w)}${headNotice(w)}${salesNotice(w)}${allstarCard(w)}${visitCard(w)}${deadlineNotice(w)}${offTodoCard(w)}
    <div class="card bc-next">
      ${w.offseason?.firstYear ? firstYearPanel(w) : next && opp ? matchup : w.season.finished ? postseasonPanel(w, myRow + 1) : ''}
      ${app.busy && !w.season.finished ? `<div class="progress" style="margin-top:10px"><span style="width:${Math.round(app.progress * 100)}%"></span></div><p class="muted">進めています…</p>` : ''}
      ${w.season.finished || w.offseason?.firstYear ? '' : `
      <button class="bc-go" data-run="1" ${app.busy ? 'disabled' : ''}>▶ 1日進む</button>
      <div class="bc-go2 bc-go3">
        <button class="sub" data-run="7" ${app.busy ? 'disabled' : ''}>1週間</button>
        <button class="sub" data-run="30" ${app.busy ? 'disabled' : ''}>1か月</button>
        <button class="sub" data-run="end" ${app.busy ? 'disabled' : ''}>終了まで</button>
      </div>${stopsBox(w)}`}
    </div>

    ${w.offseason ? '' : `${predictCard(w)}${w.season.finished ? predictResult(w) : ''}${ownerCard(w)}${monthlyCard(w)}`}
    ${hallDecision(w)}
    ${w.offseason && !w.offseason.firstYear ? yearSummary(w) : w.season.postseason ? renderPostseason(w) + stageCard(w) : ''}

    ${w.quickStart && w.offseason?.firstYear && w.draft?.phase === 'scouting' ? `
    <div class="card">
      <div class="row"><label>自球団（仮） <select id="pick-team">${w.teams.map((t) => `<option value="${t.id}" ${t.id === w.userTeamId ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label></div>
      <p class="muted small">開幕前だけ変えられます。</p>
    </div>` : ''}

    ${lastCard}
    ${omenCard(w)}${nearCard(w)}

    ${fold('standings', `${LEAGUE_NAMES[me.league]}${split ? (showWild ? ' ワイルドカード' : ` ${local.label}`) : ''} 順位`, `${split ? `<div class="seg" role="group" aria-label="順位の種類"><button class="${showWild ? '' : 'on'}" data-st-view="division">地区</button><button class="${showWild ? 'on' : ''}" data-st-view="wild">ワイルドカード</button></div>` : ''}${showWild && split ? wildTable(w, me.league) : `<table class="box">
      <tr><th></th><th class="tl">球団</th><th>勝</th><th>敗</th><th>分</th><th>差</th><th>残</th></tr>
      ${table.map((r, i) => {
        const t = w.teams.find((x) => x.id === r.teamId)!;
        return `<tr class="${t.id === me.id ? 'mine' : ''}"><td class="bc-rank">${i + 1}</td><td class="tl"><span class="bc-bar" style="background:${t.colorMain}"></span>${esc(t.name)}</td><td>${r.w}</td><td>${r.l}</td><td>${r.t}</td><td>${pennant.gap(r, i)}</td><td>${pennant.left(r.teamId)}</td></tr>`;
      }).join('')}
    </table>${pennant.note}`}`, { open: true, cls: 'bc-standings', note: showWild && split ? (wc ? `${wcAt + 1}番手` : '地区首位') : `${myRow + 1}位` })}

    ${leaders.length ? fold('leaders', 'チームの成績上位', `<div class="tiles">${leaders.map((l) => `<div class="tile"><div class="tile-k">${l.label}</div><div class="tile-v">${l.value}</div><div class="small">${playerLink(l.player)}</div></div>`).join('')}</div>`) : ''}

    ${hot.length || cold.length || tired.length || hurt.length ? fold('cond', `選手の様子`, `
      ${hot.length ? `<p><span class="cond cond-5">⬆ 絶好調</span>　${hot.map((p) => esc(fullName(p))).join('、')}</p>` : ''}
      ${cold.length ? `<p><span class="cond cond-1">⬇ 絶不調</span>　${cold.map((p) => esc(fullName(p))).join('、')}</p>` : ''}
      ${tired.length ? `<p><span class="lose">疲れ気味</span>　${tired.map((p) => esc(fullName(p))).join('、')}</p>` : ''}
      ${hurt.length ? `<p><span class="inj">故障</span>　${hurt.map((p) => `${esc(fullName(p))}（${esc(p.injury!.name)}・約${p.injury!.days}日）`).join('、')}</p>` : ''}
    `, { note: [hot.length ? `絶好調${hot.length}` : '', cold.length ? `絶不調${cold.length}` : '', tired.length ? `疲れ${tired.length}` : '', hurt.length ? `故障${hurt.length}` : ''].filter(Boolean).join('・'), cls: 'small' }) : ''}

    ${logs.length > 1 ? `<details class="card"><summary><b>最近の結果（一軍）</b></summary><table class="box">
      ${logs.slice(0, 15).map((g) => {
        const o = w.teams.find((t) => t.id === g.opponentId);
        return `<tr><td class="tl">${dateLabel(g.date)}</td><td class="tl">${haChip(g.home)} ${teamChip(o)}</td><td class="${g.result === 'W' ? 'win' : g.result === 'L' ? 'lose' : ''}">${resultMark(g.result)} ${g.runsFor}-${g.runsAgainst}</td><td class="tl small">${esc(g.result === 'W' ? (g.win ?? '') : g.result === 'L' ? (g.loss ?? '') : '')}</td></tr>`;
      }).join('')}</table></details>` : ''}

    ${newsCard(w)}
    <div class="card small"><div class="muted">セーブ${app.slot}｜${saveLine()}</div>
      <div class="bc-go2"><button class="sub" id="to-title">セーブ枠の選択へ</button><button class="sub" id="new-season">最初からやり直す</button></div></div>
  `;
  el.querySelectorAll<HTMLButtonElement>('[data-run]').forEach((b) =>
    b.addEventListener('click', () => run(b.dataset.run === 'end' ? 'end' : Number(b.dataset.run))),
  );
  el.querySelector<HTMLDetailsElement>('#news')?.addEventListener('toggle', (e) => { newsOpen = (e.target as HTMLDetailsElement).open; });
  el.querySelectorAll<HTMLButtonElement>('[data-news]').forEach((b) => b.addEventListener('click', () => { newsFilter = b.dataset.news as NewsFilter; newsShown = 15; app.refresh(); }));
  el.querySelector('#news-more')?.addEventListener('click', () => { newsShown += 30; app.refresh(); });
  showMoments(w);
  bindStops(el, w);
  bindSupport(el, w);
  bindRequests(el, w);
  bindAllstar(el, w);
  bindHeadNotice(el, w);
  bindSalesNotice(el, w, () => { openClubTab('sales'); app.screen = 'club'; app.refresh(); });
  bindOffBar(el, w);
  bindOffTodo(el, w);
  bindHall(el, w);
  el.querySelector('#go-visit')?.addEventListener('click', () => { if (app.busy) return; openReinforceTab('draft'); app.screen = 'reinforce'; app.refresh(); });
  el.querySelector('#go-draft')?.addEventListener('click', () => { openReinforceTab('draft'); app.screen = 'reinforce'; app.refresh(); });
  el.querySelector('#go-market')?.addEventListener('click', () => { openReinforceTab('market'); app.screen = 'reinforce'; app.refresh(); });
  el.querySelectorAll<HTMLElement>('[data-st-view]').forEach((b) => b.addEventListener('click', () => { showWild = b.dataset.stView === 'wild'; app.refresh(); }));
  el.querySelector('#go-autumn')?.addEventListener('click', () => { openClubTab('training'); app.screen = 'club'; app.refresh(); });
  el.querySelector('#go-contract')?.addEventListener('click', () => { openReinforceTab('contract'); app.screen = 'reinforce'; app.refresh(); });
  el.querySelector('#os-close')?.addEventListener('click', async () => {
    const red = deficitForecast(w);
    if (!await ask(`${w.season.year}年度を締めますか？（表彰・成長・引退・決算を行います）${red ? `\n\n決算の後の残高は、${moneyLabel(red.balance)}の見込みです。緊急支援（${red.support ? `あと${moneyLabel(red.support)}` : '残りなし'}）でも赤字が埋まらなければ、GMを解任されます。` : ''}`)) return;
    closeYear(w);
    app.locker = null;
    app.refresh();
  });
  el.querySelectorAll<HTMLInputElement>('input[name=camp]').forEach((r) => r.addEventListener('change', () => { campChoice = r.value; }));
  el.querySelector('#os-camp')?.addEventListener('click', async () => {
    const left = offTodoProblem(w);
    if (left) return tell(left);
    const site = CAMP_SITES.find((x) => x.id === campChoice)!;
    if (!await ask(`${site.name}でキャンプを行い、${w.season.year + 1}年のシーズンを始めますか？（費用 ${moneyLabel(CAMP_RANKS[site.rank].cost)}）`)) return;
    const why = finishCamp(w, campChoice);
    if (why) return tell(why);
    app.lastGame = null;
    app.locker = null;
    app.refresh();
  });
  el.querySelector('#ps-start')?.addEventListener('click', () => { startPostseason(w); app.refresh(); });
  el.querySelectorAll<HTMLButtonElement>('[data-ps]').forEach((b) => b.addEventListener('click', () => runPost(b.dataset.ps as 'day' | 'series' | 'end')));
  el.querySelector('#pick-team')?.addEventListener('change', (e) => {
    const id = Number((e.target as HTMLSelectElement).value);
    for (const t of w.teams) t.isUser = t.id === id;
    w.userTeamId = id;
    // 他球団の経営は、選び直した球団に合わせて作り直す（開発用）
    w.clubs = undefined;
    initAiClubs(w);
    app.refresh();
  });
  el.querySelector('#new-season')!.addEventListener('click', async () => {
    if (await ask(`セーブ${app.slot}の球団を消して、最初からやり直しますか？（元には戻せません）`)) {
      app.world = null;
      app.lastGame = null;
      app.locker = null;
      app.saves = null;
      void deleteSave(app.slot).then(() => app.refresh());
    }
  });
  el.querySelector('#to-title')!.addEventListener('click', async () => {
    if (app.busy) return;
    await saveNow();
    app.world = null;
    app.lastGame = null;
    app.locker = null;
    app.saves = null;
    app.refresh();
  });
}
