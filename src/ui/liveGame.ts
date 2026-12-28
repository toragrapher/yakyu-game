// テキスト試合速報：1つずつのプレーを、文字とスコア・塁の図で流す。結果はもう決まっているので、いつ閉じてもよい
import { app } from './app';
import { bgmAfterGame, bgmLive } from './bgm';
import { showMoments } from './moment';
import { playText, type PlayText } from '../core/sim/commentary';
import type { GameResult, GameTeam } from '../core/sim/types';
import { summaryFor } from '../core/sim/summary';
import { esc } from './common';
import { fieldSvg, type Scoring } from './field';
import { gameNames } from './gameView';

const SPEEDS = [['slow', 'ゆっくり', 1500], ['mid', '普通', 750], ['fast', '速い', 280]] as const;
type SpeedKey = (typeof SPEEDS)[number][0];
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

  let at = -1;
  /** 1プレーずつ見て、今の場面に来たか（「結果まで」などで飛ばしていないか） */
  let stepped = true;
  let paused = false;
  let timer = 0;

  const drawBoard = () => {
    const e = plays[Math.max(0, at)];
    const done = at >= plays.length - 1;
    const scoring = scoringOf(Math.max(0, at));
    // 試合が終わったら図はしまう。ただし、サヨナラの場面は見せる
    const field = !done || (stepped && scoring != null);
    // 回ごとの得点：今の回までの、その時点の点
    const innings = Math.max(9, e.inning);
    const line: (number | null)[][] = [Array(innings).fill(null), Array(innings).fill(null)];
    let prev: [number, number] = [0, 0];
    // その時点までの安打と失策（失策は守っている側に付ける）
    const hits = [0, 0];
    const errors = [0, 0];
    for (const x of plays.slice(0, at + 1)) {
      if (x.kind === 'S' || x.kind === 'D' || x.kind === 'T' || x.kind === 'HR') hits[x.half]++;
      if (x.kind === 'E') errors[1 - x.half]++;
      line[x.half][x.inning - 1] = (line[x.half][x.inning - 1] ?? 0) + x.score[x.half] - prev[x.half];
      prev = x.score;
    }
    const row = (s: 0 | 1) => `<tr class="${!done && e.half === s ? 'lv-off' : ''}"><th class="tl"><span class="bc-bar" style="background:${colors[s]}"></span>${teams[s]}</th>${line[s].map((v, i) => `<td class="${!done && e.half === s && i === e.inning - 1 ? 'lv-now' : ''}">${v ?? (done && s === 1 && i === e.inning - 1 ? 'x' : '')}</td>`).join('')}<td class="lv-r">${e.score[s]}</td><td class="lv-he">${hits[s]}</td><td class="lv-he">${errors[s]}</td></tr>`;
    board.innerHTML = `<div class="scroll"><table class="line lv-line ${innings > 9 ? 'lv-long' : ''}"><tr><th></th>${Array.from({ length: innings }, (_, i) => `<th>${i + 1}</th>`).join('')}<th>計</th><th>安</th><th>失</th></tr>${row(0)}${row(1)}</table></div>
      ${!field ? '' : `<div class="lv-field" style="--d:${Math.min(600, SPEEDS.find(([k]) => k === speed)![2] * 0.6)}ms">${fieldSvg(e, Math.max(0, at), name, scoring)}
        <div class="lv-count"><b>${e.inning}回${e.half === 0 ? '表' : '裏'}</b><span class="lv-outs" aria-label="${e.outs}アウト">${[0, 1, 2].map((i) => `<i class="${i < e.outs ? 'on' : ''}"></i>`).join('')}</span></div>
        <div class="lv-key"><span class="hit">●ヒット</span><span class="out">✕アウト</span><span class="run">赤＝得点</span></div>
        <div class="lv-who pit"><span class="bc-k">投手</span>${name(e.pitcher)}</div><div class="lv-who bat"><span class="bc-k">打者</span>${name(e.player)}</div></div>`}`;
  };

  const lineHtml = (i: number) => {
    const t = texts[i];
    if (t.type === 'half') return `<div class="lv-half" style="--tc:${colors[plays[i].half]}">${t.text}</div>`;
    return `<div class="lv-play lv-${t.level} ${t.type === 'change' ? 'lv-change' : ''}">${t.tag ? `<span class="lv-tag">${t.tag}</span>` : ''}<span>${t.text}</span>${t.level >= 2 ? `<b class="lv-sc">${plays[i].score[0]}-${plays[i].score[1]}</b>` : ''}</div>`;
  };

  const close = () => {
    clearTimeout(timer);
    root.remove();
    document.body.classList.remove('lv-open');
    bgmLive(false);
    // 速報の間に隠れていた演出（覚醒・引退試合など）を、閉じた後に見せる
    if (app.world) showMoments(app.world);
  };

  const finish = () => {
    clearTimeout(timer);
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
    if (at >= plays.length - 1) finish();
  };

  const schedule = () => {
    clearTimeout(timer);
    if (paused || at >= plays.length - 1) return;
    const base = SPEEDS.find(([k]) => k === speed)![2];
    // 得点の場面は、少し長く見せる
    const wait = at >= 0 && texts[at].level >= 2 ? base * 2.2 : base;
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
      go(n < 0 ? plays.length - 1 : n);
      schedule();
    });
    ctl.querySelector('#lv-skip')!.addEventListener('click', () => go(plays.length - 1));
  };

  drawCtl();
  go(0);
  schedule();
}
