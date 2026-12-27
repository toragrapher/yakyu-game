// BGMを鳴らす部分：ふだんの曲と試合速報の曲の切り替え、音量の設定。
// 音のファイルは使わず、端末の中で作った波をくり返し流す。音が出せない端末でも、ゲームはそのまま遊べる
import { BGM_AFTER_GAME, BGM_DEFAULT, BGM_FADE, BGM_LEVELS, SONGS, type BgmLevel, type SongKey } from '../config/bgm';
import { renderSong, SAMPLE_RATE } from '../core/music';

const KEY = 'yakyu-bgm';
const isLevel = (v: string | null): v is BgmLevel => BGM_LEVELS.some(([k]) => k === v);
const read = (key: string): BgmLevel | null => { try { const v = localStorage.getItem(key); return isLevel(v) ? v : null; } catch { return null; } };
let level: BgmLevel = read(KEY) ?? BGM_DEFAULT;
/** 消す前の音量（速報のボタンで戻すとき用） */
let lastOn: BgmLevel = level === 'off' ? BGM_DEFAULT : level;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let scene: SongKey = 'home';
let quiet = false;

interface Track { buffer: AudioBuffer | null; making: boolean; gain: GainNode | null; src: AudioBufferSourceNode | null; startedAt: number; offset: number; stopTimer: number; }
const tracks: Record<SongKey, Track> = {
  home: { buffer: null, making: false, gain: null, src: null, startedAt: 0, offset: 0, stopTimer: 0 },
  live: { buffer: null, making: false, gain: null, src: null, startedAt: 0, offset: 0, stopTimer: 0 },
};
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
        t.buffer = buf;
        t.making = false;
        sync();
        // もう1曲も作っておき、速報を開いたらすぐ鳴るようにする
        if (level !== 'off') make(key === 'home' ? 'live' : 'home');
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
    // 速報は毎回頭から、ふだんの曲は前に止めた所の続きから
    if (key === 'live') t.offset = 0;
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
  }, BGM_FADE * 1000 + 100);
}

/** 今の画面・音量・表示の状態に、鳴らす音を合わせる */
function sync(): void {
  if (!ctx || !master) return;
  if (level === 'off' || document.hidden) { if (ctx.state === 'running') void ctx.suspend().catch(() => {}); return; }
  if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  fade(master, volume(), 0.2);
  stop(scene === 'home' ? 'live' : 'home');
  start(scene);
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

/** 鳴らす曲を切り替える（速報を開いた・閉じた） */
export function bgmScene(key: SongKey): void {
  scene = key;
  quiet = false;
  sync();
}
/** 試合が終わった：速報の曲を小さくする */
export function bgmAfterGame(): void {
  quiet = true;
  sync();
}

export const bgmOn = () => level !== 'off';
function setLevel(v: BgmLevel): void {
  level = v;
  if (v !== 'off') lastOn = v;
  try { localStorage.setItem(KEY, v); } catch { /* 覚えられなくても遊べる */ }
  unlock();
  sync();
}
/** 音を消す／戻す（速報のボタン） */
export const toggleBgm = () => setLevel(level === 'off' ? lastOn : 'off');

/** 音量を選ぶ欄（タイトルとホームの下） */
export function bgmCard(): string {
  return `<div class="card small"><b>BGM</b><div class="seg" style="margin:6px 0" role="group" aria-label="BGMの音量">${BGM_LEVELS.map(([k, l]) => `<button data-bgm="${k}" class="${k === level ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="muted">iPhoneが消音モードのときは鳴りません。</div></div>`;
}
export function bindBgm(el: HTMLElement): void {
  const list = el.querySelectorAll<HTMLElement>('[data-bgm]');
  list.forEach((b) => b.addEventListener('click', () => {
    setLevel(b.dataset.bgm as BgmLevel);
    list.forEach((x) => x.classList.toggle('on', x === b));
  }));
}

/** 確認用：今の状態 */
export const bgmState = () => ({ level, scene, quiet, state: ctx?.state ?? 'none', ready: { home: !!tracks.home.buffer, live: !!tracks.live.buffer }, playing: { home: tracks.home.gain?.gain.value ?? 0, live: tracks.live.gain?.gain.value ?? 0 } });
