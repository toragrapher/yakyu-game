// テキスト試合速報：1つずつのプレーを、文字とスコア・塁の図で流す。結果はもう決まっているので、いつ閉じてもよい
import { app } from './app';
import { bgmAfterGame, bgmLive } from './bgm';
import { showMoments } from './moment';
import { lineScore, playText, type PlayText } from '../core/sim/commentary';
import type { GameResult, GameTeam } from '../core/sim/types';
import { summaryFor } from '../core/sim/summary';
import { esc } from './common';
import { fieldSvg, type Scoring } from './field';
import { gameNames } from './gameView';

const SPEEDS = [['slow', 'ゆっくり', 1500], ['mid', '普通', 750], ['fast', '速い', 280]] as const;
type SpeedKey = (typeof SPEEDS)[number][0];
/** 最後の打者の結果を見せる、いちばん短い時間（ミリ秒） */
const LAST_WAIT = 1400;
const SPEED_KEY = 'yakyu-live-speed';

/** 選んだ速さは、この端末に覚えておく */
function loadSpeed(): SpeedKey {
  try {
    const v = localStorage.getItem(SPEED_KEY);
    if (SPEEDS.some(([k]) => k === v)) return v as SpeedKey;
  } catch { /* 覚えられない設定の端末では、いつも「普通」 */ }
  return 'mid';
}
let speed = loadSpeed();

export interface LiveGame {
  result: GameResult;
  away: GameTeam;
  home: GameTeam;
  label?: string;
  userTeamId: number;
  /** 試合の後に出す精算 */
  after: string;
}

export function showLiveGame(g: LiveGame): void {
  const plays = g.result.plays;
  if (!plays?.length) return;
  document.querySelector('.lv')?.remove();
  const name = gameNames(g.away, g.home);
  const teams: [string, string] = [esc(g.away.team.shortName), esc(g.home.team.shortName)];
  const colors = [g.away.team.colorMain, g.home.team.colorMain];
  const texts: PlayText[] = plays.map((e, i) => playText(e, i, i ? plays[i - 1].score : [0, 0], i === plays.length - 1, name, teams));

  const root = document.createElement('div');
  root.className = 'lv';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', '試合速報');
  root.innerHTML = `<div class="lv-in">
    <div class="lv-head"><div class="lv-title"><span class="bc-tag">${g.label ? esc(g.label) : '試合速報'}</span><span class="small muted">${esc(g.home.team.stadium.name)}</span></div><div id="lv-board"></div></div>
    <div class="lv-log" id="lv-log"></div>
    <div class="lv-ctl" id="lv-ctl"></div>
  </div>`;
  document.body.append(root);
  document.body.classList.add('lv-open');
  const board = root.querySelector<HTMLElement>('#lv-board')!;
  const logEl = root.querySelector<HTMLElement>('#lv-log')!;
  const ctl = root.querySelector<HTMLElement>('#lv-ctl')!;

  bgmLive(true);

  /** そのプレーで入った点（入らなければ undefined） */
  const scoringOf = (i: number): Scoring | undefined => {
    const e = plays[i];
    const runs = e.score[e.half] - (i ? plays[i - 1].score[e.half] : 0);
    return runs > 0 ? { runs, tag: texts[i].tag, teams: [g.away.team.shortName, g.home.team.shortName] } : undefined;
  };

  /** その場面の打者（代走・守備交代・盗塁のときは、次に打つ選手） */
  const batterAt = (i: number): number => {
    for (let k = i; k < plays.length && (k === i || plays[k].kind !== 'half'); k++) if (!['pr', 'def', 'SB', 'CS'].includes(plays[k].kind)) return plays[k].player;
    return plays[i].player;
  };

  let at = -1;
  /** 1プレーずつ見て、今の場面に来たか（「結果まで」などで飛ばしていないか） */
  let stepped = true;
  let finished = false;
  let paused = false;
  let timer = 0;
  let boardTimer = 0;
  /** 動きを減らす設定の端末では、待たずに結果を見せる */
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** スコアボード。i 番目のプレーまでの、その時点の点・安打・失策 */
  const tableHtml = (i: number) => {
    const e = plays[i];
    const done = i >= plays.length - 1;
    const innings = Math.max(9, e.inning);
    const line = lineScore(plays, i);
    // 失策は守っている側に付ける
    const hits = [0, 0];
    const errors = [0, 0];
    for (const x of plays.slice(0, i + 1)) {
      if (x.kind === 'S' || x.kind === 'D' || x.kind === 'T' || x.kind === 'HR') hits[x.half]++;
      if (x.kind === 'E') errors[1 - x.half]++;
    }
    const row = (s: 0 | 1) => `<tr class="${!done && e.half === s ? 'lv-off' : ''}"><th class="tl"><span class="bc-bar" style="background:${colors[s]}"></span>${teams[s]}</th>${line[s].map((v, k) => `<td class="${!done && e.half === s && k === e.inning - 1 ? 'lv-now' : ''}">${v ?? (done && s === 1 && k === e.inning - 1 ? 'x' : '')}</td>`).join('')}<td class="lv-r">${e.score[s]}</td><td class="lv-he">${hits[s]}</td><td class="lv-he">${errors[s]}</td></tr>`;
    return `<div class="scroll"><table class="line lv-line ${innings > 9 ? 'lv-long' : ''}"><tr><th></th>${Array.from({ length: innings }, (_, k) => `<th>${k + 1}</th>`).join('')}<th>計</th><th>安</th><th>失</th></tr>${row(0)}${row(1)}</table></div>`;
  };

  const outsHtml = (n: number) => `<span class="lv-outs" aria-label="${n}アウト">${[0, 1, 2].map((k) => `<i class="${k < n ? 'on' : ''}"></i>`).join('')}</span>`;

  const drawBoard = () => {
    clearTimeout(boardTimer);
    const i = Math.max(0, at);
    const e = plays[i];
    const scoring = scoringOf(i);
    // 最後の打者の結果も見せる（「結果まで」で飛ばしたときは出さない）
    const field = at < plays.length - 1 || stepped;
    // 打球が落ちるまで（d ミリ秒）は、塁・アウト・点を前のままにしておき、落ちてから変える
    const before = field && i > 0 && texts[i].type === 'play' ? plays[i - 1] : e;
    const d = calm ? 0 : Math.min(600, SPEEDS.find(([k]) => k === speed)![2] * 0.6);
    const wait = before !== e && d > 0;
    board.innerHTML = `<div id="lv-table">${tableHtml(wait ? i - 1 : i)}</div>
      ${!field ? '' : `<div class="lv-field" style="--d:${d}ms">${fieldSvg(e, i, name, scoring, before.bases, d)}
        <div class="lv-count"><b>${e.inning}回${e.half === 0 ? '表' : '裏'}</b><span id="lv-outs">${outsHtml(wait ? before.outs : e.outs)}</span></div>
        <div class="lv-key"><span class="hit">●ヒット</span><span class="out">✕アウト</span><span class="run">赤＝得点</span></div>
        <div class="lv-who pit"><span class="bc-k">投手</span>${name(e.pitcher)}</div><div class="lv-who bat"><span class="bc-k">打者</span>${name(batterAt(i))}</div></div>`}`;
    if (wait) boardTimer = window.setTimeout(() => {
      board.querySelector('#lv-table')!.innerHTML = tableHtml(i);
      board.querySelector('#lv-outs')!.innerHTML = outsHtml(e.outs);
    }, d * 0.85);
  };

  const lineHtml = (i: number) => {
    const t = texts[i];
    if (t.type === 'half') return `<div class="lv-half" style="--tc:${colors[plays[i].half]}">${t.text}</div>`;
    return `<div class="lv-play lv-${t.level} ${t.type === 'change' ? 'lv-change' : ''}">${t.tag ? `<span class="lv-tag">${t.tag}</span>` : ''}<span>${t.text}</span>${t.level >= 2 ? `<b class="lv-sc">${plays[i].score[0]}-${plays[i].score[1]}</b>` : ''}</div>`;
  };

  const close = () => {
    clearTimeout(timer);
    clearTimeout(boardTimer);
    root.remove();
    document.body.classList.remove('lv-open');
    bgmLive(false);
    // 速報の間に隠れていた演出（覚醒・引退試合など）を、閉じた後に見せる
    if (app.world) showMoments(app.world);
  };

  const finish = () => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    clearTimeout(boardTimer);
    board.querySelector('#lv-table')!.innerHTML = tableHtml(plays.length - 1);
    // 試合が終わったら図はしまう。ただし、サヨナラの場面は残す
    if (!(stepped && scoringOf(plays.length - 1))) board.querySelector('.lv-field')?.remove();
    bgmAfterGame();
    const r = g.result;
    const mine = r.awayId === g.userTeamId ? 0 : 1;
    const res = r.tie ? '引き分け' : r.score[mine] > r.score[1 - mine] ? '勝利' : '敗戦';
    const dec = [r.win != null ? `勝 ${name(r.win)}` : '', r.loss != null ? `負 ${name(r.loss)}` : '', r.save != null ? `S ${name(r.save)}` : ''].filter(Boolean).join('　');
    const end = document.createElement('div');
    end.className = 'lv-end';
    end.innerHTML = `<div class="lv-final ${res === '勝利' ? 'win' : res === '敗戦' ? 'lose' : ''}">試合終了　${res}　${r.score[0]}-${r.score[1]}</div>
      <div class="small muted">${dec}</div>
      ${summaryFor(r, g.userTeamId).map((s) => `<p class="small">${esc(s)}</p>`).join('')}${g.after}`;
    logEl.prepend(end);
    logEl.scrollTop = 0;
    ctl.innerHTML = '<button id="lv-close" style="width:100%">閉じる</button>';
    ctl.querySelector('#lv-close')!.addEventListener('click', close);
  };

  /** n 番目のプレーまで進める */
  const go = (to: number) => {
    const end = Math.min(to, plays.length - 1);
    let html = '';
    for (let i = at + 1; i <= end; i++) html = lineHtml(i) + html;
    stepped = end - at <= 1;
    at = end;
    logEl.insertAdjacentHTML('afterbegin', html);
    drawBoard();
  };
  /** 残りを飛ばして、結果を出す */
  const skipAll = () => {
    if (at < plays.length - 1) { go(plays.length - 1); stepped = false; drawBoard(); }
    finish();
  };

  const schedule = () => {
    clearTimeout(timer);
    if (paused || finished) return;
    const base = SPEEDS.find(([k]) => k === speed)![2];
    // 得点の場面は、少し長く見せる
    const wait = at >= 0 && texts[at].level >= 2 ? base * 2.2 : base;
    // 最後の打者は、打球が落ちて結果を見られるまで待ってから、試合終了を出す
    if (at >= plays.length - 1) { timer = window.setTimeout(finish, Math.max(LAST_WAIT, wait * 1.5)); return; }
    timer = window.setTimeout(() => { go(at + 1); schedule(); }, wait);
  };

  const drawCtl = () => {
    ctl.innerHTML = `<div class="seg" style="margin:0 0 6px">${SPEEDS.map(([k, l]) => `<button data-sp="${k}" class="${k === speed ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="lv-btns"><button class="sub" id="lv-pause">${paused ? '再開' : '止める'}</button><button class="sub" id="lv-next">次の回へ</button><button id="lv-skip">結果まで</button></div>`;
    ctl.querySelectorAll<HTMLButtonElement>('[data-sp]').forEach((b) => b.addEventListener('click', () => {
      speed = b.dataset.sp as SpeedKey;
      try { localStorage.setItem(SPEED_KEY, speed); } catch { /* 覚えられなくても遊べる */ }
      drawCtl();
      schedule();
    }));
    ctl.querySelector('#lv-pause')!.addEventListener('click', () => { paused = !paused; drawCtl(); schedule(); });
    ctl.querySelector('#lv-next')!.addEventListener('click', () => {
      const n = plays.findIndex((e, i) => i > at && e.kind === 'half');
      if (n < 0) return skipAll();
      go(n);
      schedule();
    });
    ctl.querySelector('#lv-skip')!.addEventListener('click', skipAll);
  };

  drawCtl();
  go(0);
  schedule();
}
