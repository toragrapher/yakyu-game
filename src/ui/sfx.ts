// ボタンを押したときの効果音。押した物の種類で音を変える。鳴らせない端末でも、ゲームはそのまま遊べる
import { SFX, type SfxKey } from '../config/sfx';
import { renderSfx, SAMPLE_RATE } from '../core/music';
import { sfxOut } from './bgm';

const buffers = new Map<SfxKey, AudioBuffer>();

/** 押した物から、音の種類を決める（音を出さない物なら null） */
export function sfxOf(target: Element): SfxKey | null {
  const x = target.closest<HTMLElement>('button, summary, select, input[type="checkbox"], input[type="radio"], [role="button"], [data-slot], .ds-pick');
  if (!x || (x as HTMLButtonElement).disabled) return null;
  if (x.matches('[data-run], .ds-pick')) return 'go';
  if (x.matches('[data-nav]')) return 'nav';
  if (!x.matches('button') || x.closest('.seg, .teamtabs')) return 'tick';
  if (/^(閉じる|戻る|やめる|キャンセル|とばす)/.test((x.textContent ?? '').trim()) || x.getAttribute('aria-label') === '閉じる') return 'back';
  // 1文字の「＋」「−」のような小さなボタン
  if ((x.textContent ?? '').trim().length === 1) return 'tick';
  return x.matches('.sub, #bgm-btn') ? 'tap' : 'ok';
}

export function playSfx(key: SfxKey): void {
  const out = sfxOut();
  if (!out) return;
  try {
    let b = buffers.get(key);
    if (!b) {
      const wave = renderSfx(SFX[key]);
      b = out.context.createBuffer(1, wave.length, SAMPLE_RATE);
      b.getChannelData(0).set(wave);
      buffers.set(key, b);
    }
    const src = out.context.createBufferSource();
    src.buffer = b;
    src.connect(out);
    src.start();
  } catch { /* 鳴らせなくても進める */ }
}

/** 起動のとき1回だけ呼ぶ（installBgm の後。押したときに、先に音を出せる状態にするため） */
export function installSfx(): void {
  document.addEventListener('click', (e) => {
    // 画面の中のプログラムが押したことにした分は鳴らさない
    if (!e.isTrusted || !(e.target instanceof Element)) return;
    const key = sfxOf(e.target);
    if (key) playSfx(key);
  }, { capture: true, passive: true });
}
