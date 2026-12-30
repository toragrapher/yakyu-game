// BGMを鳴らす部分：ふだん・試合速報・ドラフト会議の3曲の切り替え、BGMと効果音の音量の設定。
// 音のファイルは使わず、端末の中で作った波をくり返し流す。音が出せない端末でも、ゲームはそのまま遊べる
import { BGM_AFTER_GAME, BGM_DEFAULT, BGM_FADE, BGM_LEVELS, SONGS, type BgmLevel, type SongKey } from '../config/bgm';
import { renderSong, SAMPLE_RATE } from '../core/music';

const KEY = 'yakyu-bgm';
const SFX_KEY = 'yakyu-sfx';
const isLevel = (v: string | null): v is BgmLevel => BGM_LEVELS.some(([k]) => k === v);
const read = (key: string): BgmLevel | null => { try { const v = localStorage.getItem(key); return isLevel(v) ? v : null; } catch { return null; } };
let level: BgmLevel = read(KEY) ?? BGM_DEFAULT;
/** 効果音の音量。選んでいなければ、BGMを消している人には鳴らさない */
let sfx: BgmLevel = read(SFX_KEY) ?? (level === 'off' ? 'off' : BGM_DEFAULT);
const silent = () => level === 'off' && sfx === 'off';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let effects: GainNode | null = null;
/** 今の画面の曲（ふだんか、ドラフト会議）と、その上で試合速報を開いているか */
let base: 'home' | 'draft' = 'home';
/** もうすぐドラフト会議か（始まってすぐ鳴るように、先に曲を作っておく） */
let soon = false;
let watching = false;
let quiet = false;
const scene = (): SongKey => (watching ? 'live' : base);

interface Track { buffer: AudioBuffer | null; making: boolean; gain: GainNode | null; src: AudioBufferSourceNode | null; startedAt: number; offset: number; stopTimer: number; }
const track = (): Track => ({ buffer: null, making: false, gain: null, src: null, startedAt: 0, offset: 0, stopTimer: 0 });
const tracks: Record<SongKey, Track> = { home: track(), live: track(), draft: track() };
const volumeOf = (v: BgmLevel) => BGM_LEVELS.find(([k]) => k === v)![2];
const keepDraft = () => base === 'draft' || soon;

/** 曲を作る。1回に数ミリ秒ずつ進め、画面の動きを止めない */
function make(key: SongKey): void {
  const t = tracks[key];
  if (!ctx || t.buffer || t.making) return;
  t.making = true;
  const work = renderSong(SONGS[key]);
  const tick = () => {
    // 今すぐ鳴らしたい曲を先に作る（ほかの曲は待たせる）
    const now = scene();
    if (key !== now && tracks[now].making) { setTimeout(tick, 80); return; }
    const until = performance.now() + (key === now ? 10 : 6);
    try {
      while (performance.now() < until) {
        const r = work.next();
        if (!r.done) continue;
        const buf = ctx!.createBuffer(2, r.value.left.length, SAMPLE_RATE);
        buf.getChannelData(0).set(r.value.left);
        buf.getChannelData(1).set(r.value.right);
        t.making = false;
        // 作っている間に会議が終わっていたら、使わない
        if (key !== 'draft' || keepDraft()) t.buffer = buf;
        sync();
        makeNext();
        return;
      }
    } catch { t.making = false; return; }
    setTimeout(tick, 4);
  };
  tick();
}

/** 今の曲ができたら、次に使う曲も作っておき、開いたらすぐ鳴るようにする。ドラフトの曲は、会議の前と間だけ */
function makeNext(): void {
  if (level === 'off') return;
  const next = (['home', ...(keepDraft() ? ['draft'] : []), 'live'] as SongKey[]).find((k) => !tracks[k].buffer);
  if (next) make(next);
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
  if (!keepDraft() && !tracks.draft.src) tracks.draft.buffer = null;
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
  if (silent() || document.hidden) { if (ctx.state === 'running') void ctx.suspend().catch(() => {}); return; }
  if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  fade(effects!, volumeOf(sfx), 0.05);
  if (level === 'off') { for (const k of Object.keys(tracks) as SongKey[]) stop(k); return; }
  fade(master, volumeOf(level), 0.2);
  const now = scene();
  start(now);
  // 次の曲ができるまでは、前の曲を流しておく（無音にしない）
  if (tracks[now].buffer) for (const k of Object.keys(tracks) as SongKey[]) if (k !== now) stop(k);
}

/** 画面が押されたとき：iPhoneでは、押されるまで音を出せない */
function unlock(): void {
  if (silent()) return;
  // 自動で直らなかったときは、押されたときに音の出口を作り直す（iPhoneは、押されたときしか作れない）
  if (ctx && stuck >= STUCK_LIMIT) discard();
  if (!ctx) {
    try {
      // 消音モードに従い、ほかのアプリの音楽を止めない（対応している版だけ）
      const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
      if (session) session.type = 'ambient';
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      ctx = new Ctx();
      master = ctx.createGain();
      master.gain.value = volumeOf(level);
      master.connect(ctx.destination);
      effects = ctx.createGain();
      effects.gain.value = volumeOf(sfx);
      effects.connect(ctx.destination);
    } catch { ctx = null; return; }
    sync();
  } else if (ctx.state !== 'running') sync();
}

// ---------- 電話や標準の小窓などで音が止められたとき、鳴らし直す ----------
/** 確かめる間隔（ミリ秒）と、作り直すまでの回数 */
const WATCH_EVERY = 1000;
const STUCK_LIMIT = 2;
/** 前に見たときの、音の時計 */
let clock = -1;
/** 鳴っているはずなのに時計が進んでいなかった、続けての回数 */
let stuck = 0;
function watch(): void {
  if (!ctx || silent() || document.hidden) { clock = -1; stuck = 0; return; }
  const now = ctx.currentTime;
  if (ctx.state === 'running' && now !== clock) { clock = now; stuck = 0; return; }
  clock = now;
  stuck++;
  // 「鳴っている」と言いながら時計が止まっていることもある。そのときは、いちど止めてから動かす
  if (ctx.state === 'running') { const c = ctx; void c.suspend().then(() => { if (c === ctx) sync(); }).catch(() => {}); } else sync();
}
/** 今の音の出口を捨てる。作った曲と、ふだんの曲の続きの場所は残す */
function discard(): void {
  const old = ctx!;
  for (const t of Object.values(tracks)) {
    clearTimeout(t.stopTimer);
    if (t.src && t.buffer) t.offset = (t.offset + old.currentTime - t.startedAt) % t.buffer.duration;
    t.src = null;
    t.gain = null;
  }
  ctx = master = effects = null;
  clock = -1;
  stuck = 0;
  void old.close().catch(() => {});
}

/** 起動のとき1回だけ呼ぶ */
export function installBgm(): void {
  for (const e of ['touchend', 'click', 'keydown']) document.addEventListener(e, unlock, { capture: true, passive: true });
  document.addEventListener('visibilitychange', sync);
  setInterval(watch, WATCH_EVERY);
}

/** 試合速報を開いた・閉じた */
export function bgmLive(on: boolean): void {
  watching = on;
  quiet = false;
  sync();
}
/** 画面を描くたびに呼ぶ：ドラフト会議の間だけ、曲を変える。ahead は、もうすぐ会議が始まるか */
export function bgmBase(key: 'home' | 'draft', ahead = false): void {
  const same = base === key;
  if (same && soon === ahead) return;
  base = key;
  soon = ahead;
  dropDraft();
  if (!same) sync();
  else if (ctx && tracks[scene()].buffer) makeNext();
}
/** 効果音の出口（消していれば null） */
export const sfxOut = (): GainNode | null => (sfx === 'off' || !ctx || document.hidden ? null : effects);
/** 試合が終わった：速報の曲を小さくする */
export function bgmAfterGame(): void {
  quiet = true;
  sync();
}

type Kind = 'bgm' | 'sfx';
function setLevel(kind: Kind, v: BgmLevel): void {
  if (kind === 'bgm') level = v; else sfx = v;
  try { localStorage.setItem(kind === 'bgm' ? KEY : SFX_KEY, v); } catch { /* 覚えられなくても遊べる */ }
  // BGMだけを消したとき、効果音が前の設定のまま残るように覚えておく
  if (kind === 'bgm') try { localStorage.setItem(SFX_KEY, sfx); } catch { /* 同上 */ }
  unlock();
  sync();
}
/** 音量を選ぶボタンの並び */
const row = (kind: Kind, name: string) => { const now = kind === 'bgm' ? level : sfx; return `<b>${name}</b><div class="seg" style="margin:6px 0 10px" role="group" aria-label="${name}の音量">${BGM_LEVELS.map(([k, l]) => `<button data-vol="${kind}:${k}" class="${k === now ? 'on' : ''}">${l}</button>`).join('')}</div>`; };
const levels = () => `${row('bgm', 'BGM')}${row('sfx', '効果音')}<div class="muted">iPhoneが消音モードのときは鳴りません。</div>`;
export function bindBgm(el: HTMLElement): void {
  const list = el.querySelectorAll<HTMLElement>('[data-vol]');
  list.forEach((b) => b.addEventListener('click', () => {
    const [kind, v] = b.dataset.vol!.split(':') as [Kind, BgmLevel];
    setLevel(kind, v);
    list.forEach((x) => { if (x.dataset.vol!.startsWith(`${kind}:`)) x.classList.toggle('on', x === b); });
    drawButton();
  }));
}
/** 音量を選ぶ欄（タイトル画面） */
export const bgmCard = () => `<div class="card small">${levels()}</div>`;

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
  button.setAttribute('aria-label', `音量（BGMは${BGM_LEVELS[n][1]}）`);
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
  panel.innerHTML = `<div class="bgm-panel small" role="dialog" aria-label="音量">${levels()}</div>`;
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
export const bgmState = () => ({ level, sfx, soon, scene: scene(), quiet, state: ctx?.state ?? 'none', ready: { home: !!tracks.home.buffer, live: !!tracks.live.buffer, draft: !!tracks.draft.buffer }, playing: { home: tracks.home.gain?.gain.value ?? 0, live: tracks.live.gain?.gain.value ?? 0, draft: tracks.draft.gain?.gain.value ?? 0 } });
