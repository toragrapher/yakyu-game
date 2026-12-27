// BGMを鳴らす部分：ふだん・試合速報・ドラフト会議の3曲の切り替え、音量の設定。
// 音のファイルは使わず、端末の中で作った波をくり返し流す。音が出せない端末でも、ゲームはそのまま遊べる
import { BGM_AFTER_GAME, BGM_DEFAULT, BGM_FADE, BGM_LEVELS, SONGS, type BgmLevel, type SongKey } from '../config/bgm';
import { renderSong, SAMPLE_RATE } from '../core/music';

const KEY = 'yakyu-bgm';
const isLevel = (v: string | null): v is BgmLevel => BGM_LEVELS.some(([k]) => k === v);
const read = (key: string): BgmLevel | null => { try { const v = localStorage.getItem(key); return isLevel(v) ? v : null; } catch { return null; } };
let level: BgmLevel = read(KEY) ?? BGM_DEFAULT;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
/** 今の画面の曲（ふだんか、ドラフト会議）と、その上で試合速報を開いているか */
let base: 'home' | 'draft' = 'home';
let watching = false;
let quiet = false;
const scene = (): SongKey => (watching ? 'live' : base);

interface Track { buffer: AudioBuffer | null; making: boolean; gain: GainNode | null; src: AudioBufferSourceNode | null; startedAt: number; offset: number; stopTimer: number; }
const track = (): Track => ({ buffer: null, making: false, gain: null, src: null, startedAt: 0, offset: 0, stopTimer: 0 });
const tracks: Record<SongKey, Track> = { home: track(), live: track(), draft: track() };
const volume = () => BGM_LEVELS.find(([k]) => k === level)![2];

/** 曲を作る。1回に数ミリ秒ずつ進め、画面の動きを止めない */
function make(key: SongKey): void {
  const t = tracks[key];
  if (!ctx || t.buffer || t.making) return;
  t.making = true;
  const work = renderSong(SONGS[key]);
  const tick = () => {
    const until = performance.now() + 7;
    try {
      while (performance.now() < until) {
        const r = work.next();
        if (!r.done) continue;
        const buf = ctx!.createBuffer(2, r.value.left.length, SAMPLE_RATE);
        buf.getChannelData(0).set(r.value.left);
        buf.getChannelData(1).set(r.value.right);
        t.making = false;
        // 作っている間に会議が終わっていたら、使わない
        if (key !== 'draft' || base === 'draft') t.buffer = buf;
        sync();
        // 速報の曲も作っておき、開いたらすぐ鳴るようにする。ドラフトの曲は、会議のときだけ作る
        if (level !== 'off') make(tracks.home.buffer ? 'live' : 'home');
        return;
      }
    } catch { return; }
    setTimeout(tick, 4);
  };
  tick();
}

function fade(g: GainNode, to: number, sec = BGM_FADE): void {
  const now = ctx!.currentTime;
  g.gain.cancelScheduledValues(now);
  g.gain.setValueAtTime(g.gain.value, now);
  g.gain.linearRampToValueAtTime(to, now + sec);
}

function start(key: SongKey): void {
  const t = tracks[key];
  clearTimeout(t.stopTimer);
  if (!t.buffer) return make(key);
  if (!t.src) {
    // 速報とドラフトは毎回頭から、ふだんの曲は前に止めた所の続きから
    if (key !== 'home') t.offset = 0;
    t.gain = ctx!.createGain();
    t.gain.gain.value = 0;
    t.gain.connect(master!);
    t.src = ctx!.createBufferSource();
    t.src.buffer = t.buffer;
    t.src.loop = true;
    t.src.connect(t.gain);
    t.src.start(0, t.offset);
    t.startedAt = ctx!.currentTime;
  }
  fade(t.gain!, key === 'live' && quiet ? BGM_AFTER_GAME : 1);
}

/** 会議が終わったら、ドラフトの曲を捨てて端末の負担を減らす */
function dropDraft(): void {
  if (base !== 'draft' && !tracks.draft.src) tracks.draft.buffer = null;
}

function stop(key: SongKey): void {
  const t = tracks[key];
  if (!t.src || !t.gain) return;
  fade(t.gain, 0);
  clearTimeout(t.stopTimer);
  t.stopTimer = window.setTimeout(() => {
    if (!t.src || !t.buffer || !ctx) return;
    t.offset = (t.offset + ctx.currentTime - t.startedAt) % t.buffer.duration;
    t.src.stop();
    t.src.disconnect();
    t.gain?.disconnect();
    t.src = null;
    t.gain = null;
    dropDraft();
  }, BGM_FADE * 1000 + 100);
}

/** 今の画面・音量・表示の状態に、鳴らす音を合わせる */
function sync(): void {
  if (!ctx || !master) return;
  if (level === 'off' || document.hidden) { if (ctx.state === 'running') void ctx.suspend().catch(() => {}); return; }
  if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  fade(master, volume(), 0.2);
  const now = scene();
  for (const k of Object.keys(tracks) as SongKey[]) if (k !== now) stop(k);
  start(now);
}

/** 画面が押されたとき：iPhoneでは、押されるまで音を出せない */
function unlock(): void {
  if (level === 'off') return;
  if (!ctx) {
    try {
      // 消音モードに従い、ほかのアプリの音楽を止めない（対応している版だけ）
      const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
      if (session) session.type = 'ambient';
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      ctx = new Ctx();
      master = ctx.createGain();
      master.gain.value = volume();
      master.connect(ctx.destination);
    } catch { ctx = null; return; }
    sync();
  } else if (ctx.state !== 'running') sync();
}

/** 起動のとき1回だけ呼ぶ */
export function installBgm(): void {
  for (const e of ['touchend', 'click', 'keydown']) document.addEventListener(e, unlock, { capture: true, passive: true });
  document.addEventListener('visibilitychange', sync);
}

/** 試合速報を開いた・閉じた */
export function bgmLive(on: boolean): void {
  watching = on;
  quiet = false;
  sync();
}
/** 画面を描くたびに呼ぶ：ドラフト会議の間だけ、曲を変える */
export function bgmBase(key: 'home' | 'draft'): void {
  if (base === key) return;
  base = key;
  dropDraft();
  sync();
}
/** 試合が終わった：速報の曲を小さくする */
export function bgmAfterGame(): void {
  quiet = true;
  sync();
}

function setLevel(v: BgmLevel): void {
  level = v;
  try { localStorage.setItem(KEY, v); } catch { /* 覚えられなくても遊べる */ }
  unlock();
  sync();
}
/** 音量を選ぶボタンの並び */
const levels = () => `<div class="seg" style="margin:6px 0" role="group" aria-label="BGMの音量">${BGM_LEVELS.map(([k, l]) => `<button data-bgm="${k}" class="${k === level ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="muted">iPhoneが消音モードのときは鳴りません。</div>`;
export function bindBgm(el: HTMLElement): void {
  const list = el.querySelectorAll<HTMLElement>('[data-bgm]');
  list.forEach((b) => b.addEventListener('click', () => {
    setLevel(b.dataset.bgm as BgmLevel);
    list.forEach((x) => x.classList.toggle('on', x === b));
    drawButton();
  }));
}
/** 音量を選ぶ欄（タイトル画面） */
export const bgmCard = () => `<div class="card small"><b>BGM</b>${levels()}</div>`;

// ---------- 右上のボタン：タイトル画面以外では、試合速報や発表の画面の上でも、いつでも押せる ----------
const button = document.createElement('button');
button.id = 'bgm-btn';
button.type = 'button';
let panel: HTMLElement | null = null;

/** スピーカーの絵。音量の段階だけ波の数が増える */
function drawButton(): void {
  const n = BGM_LEVELS.findIndex(([k]) => k === level);
  const waves = ['<path d="m15.5 9.5 5 5M20.5 9.5l-5 5"/>', '<path d="M14.8 10a3 3 0 0 1 0 4"/>', '<path d="M14.8 10a3 3 0 0 1 0 4M17.2 8a6 6 0 0 1 0 8"/>', '<path d="M14.8 10a3 3 0 0 1 0 4M17.2 8a6 6 0 0 1 0 8M19.6 6a9 9 0 0 1 0 12"/>'];
  button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9.5v5h3.5L11 18.5v-13L6.5 9.5Z"/>${waves[n]}</svg>`;
  button.setAttribute('aria-label', `BGMの音量（今は${BGM_LEVELS[n][1]}）`);
  button.setAttribute('aria-expanded', String(!!panel));
}
function closePanel(): void {
  panel?.remove();
  panel = null;
  drawButton();
}
button.addEventListener('click', () => {
  if (panel) return closePanel();
  panel = document.createElement('div');
  panel.className = 'bgm-over';
  panel.innerHTML = `<div class="bgm-panel small" role="dialog" aria-label="BGMの音量"><b>BGMの音量</b>${levels()}</div>`;
  // 外側を押したら閉じる（下の画面のボタンは押されない）
  panel.addEventListener('click', (e) => { if (e.target === panel) closePanel(); });
  document.body.append(panel);
  bindBgm(panel);
  drawButton();
});
/** 右上のボタンを出す・隠す（画面を描くたびに呼ぶ） */
export function showBgmButton(show: boolean): void {
  if (!button.isConnected) { document.body.append(button); drawButton(); }
  button.hidden = !show;
  document.body.classList.toggle('has-bgm', show);
  if (!show && panel) closePanel();
  if (show) drawButton();
}

/** 確認用：今の状態 */
export const bgmState = () => ({ level, scene: scene(), quiet, state: ctx?.state ?? 'none', ready: { home: !!tracks.home.buffer, live: !!tracks.live.buffer, draft: !!tracks.draft.buffer }, playing: { home: tracks.home.gain?.gain.value ?? 0, live: tracks.live.gain?.gain.value ?? 0, draft: tracks.draft.gain?.gain.value ?? 0 } });
