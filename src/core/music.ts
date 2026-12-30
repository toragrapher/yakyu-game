// 曲を音の波に変える（画面に関係しない計算だけ。同じ曲なら、いつも同じ音になる）
import type { OrchestraVoice, Part, Song, SynthVoice } from '../config/bgm';
import { SFX_CLICK } from '../config/sfx';
import { bowed, forgetWaves, hall, plucked, seeded, timpani } from './orchestra';

/** 1秒あたりの音の点の数。小さくして、端末の負担を減らす */
export const SAMPLE_RATE = 24000;
/** 出来上がりの音の大きさ（平均）と、いちばん大きい所の上限 */
const TARGET_RMS = 0.13;
const PEAK = 0.95;

const STEP: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** 「Bb3」のような名前を、音の高さ（1秒の振動の数）にする */
export function freqOf(name: string): number {
  const m = /^([A-G])([#b]?)(\d)$/.exec(name);
  if (!m) throw new Error(`音の名前が読めません：${name}`);
  const n = STEP[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) - 4) * 12;
  return 440 * 2 ** ((n - 9) / 12);
}

export interface Note { bar: number; at: number; len: number; freqs: number[]; }
/** 音符の文字を読む。1小節が16にならなければエラー */
export function parseNotes(text: string): Note[] {
  const out: Note[] = [];
  text.split('|').forEach((bar, i) => {
    let at = 0;
    for (const tok of bar.trim().split(/\s+/)) {
      const [name, l] = tok.split(':');
      const len = Number(l);
      if (!(len > 0)) throw new Error(`長さが読めません：${tok}`);
      if (name !== '-') out.push({ bar: i, at, len, freqs: name.split('+').map(freqOf) });
      at += len;
    }
    if (at !== 16) throw new Error(`${i + 1}小節目の長さが${at}です`);
  });
  return out;
}
export const songSeconds = (s: Song) => (s.bars * 4 * 60) / s.bpm;

/** 音色：倍音の強さ、立ち上がり、減り方（秒）、離した後の消え方、明るさの残り方 */
const VOICES: Record<SynthVoice, { harm: number[]; soft: number[]; attack: number; decay: number; sustain: number; release: number; bright: number; detune: number; vibrato: number }> = {
  bass: { harm: [1, 0.55, 0.28, 0.12, 0.06], soft: [1, 0.3, 0.08], attack: 0.008, decay: 0.7, sustain: 0.35, release: 0.07, bright: 0.18, detune: 0, vibrato: 0 },
  brass: { harm: [0.75, 1, 0.85, 0.6, 0.42, 0.28, 0.18, 0.1], soft: [1, 0.7, 0.4, 0.2, 0.1], attack: 0.028, decay: 1.6, sustain: 0.68, release: 0.09, bright: 0.5, detune: 0.0022, vibrato: 0.004 },
  sax: { harm: [1, 0.8, 0.62, 0.42, 0.3, 0.18, 0.1], soft: [1, 0.5, 0.26, 0.1], attack: 0.035, decay: 4, sustain: 0.82, release: 0.12, bright: 0.8, detune: 0.0006, vibrato: 0.005 },
  piano: { harm: [1, 0.62, 0.36, 0.24, 0.15, 0.09, 0.05], soft: [1, 0.35, 0.1], attack: 0.003, decay: 0.95, sustain: 0.04, release: 0.28, bright: 0.28, detune: 0.0009, vibrato: 0 },
  trumpet: { harm: [0.7, 0.95, 1, 0.8, 0.62, 0.45, 0.32, 0.22, 0.14], soft: [0.9, 1, 0.75, 0.45, 0.25, 0.12], attack: 0.018, decay: 2.2, sustain: 0.78, release: 0.07, bright: 0.7, detune: 0.0035, vibrato: 0.005 },
  vibes: { harm: [1, 0, 0, 0.28, 0, 0, 0, 0, 0, 0.05], soft: [1, 0, 0, 0.03], attack: 0.004, decay: 1.1, sustain: 0.05, release: 0.7, bright: 0.3, detune: 0.001, vibrato: 0.003 },
};
const TABLE = 1024;
const tables = new Map<string, Float32Array>();
/** 倍音を重ねた1周期分の波。高すぎて出せない倍音は入れない（入れるとにごる） */
const isSynth = (v: Part['voice']): v is SynthVoice => v in VOICES;
function tableOf(voice: SynthVoice, which: 'harm' | 'soft', freq: number): Float32Array {
  const list = VOICES[voice][which];
  const n = Math.max(1, Math.min(list.length, Math.floor((SAMPLE_RATE * 0.45) / freq)));
  const id = `${voice}${which}${n}`;
  let t = tables.get(id);
  if (!t) {
    t = new Float32Array(TABLE);
    const sum = list.slice(0, n).reduce((a, b) => a + b, 0);
    for (let i = 0; i < TABLE; i++) for (let h = 0; h < n; h++) t[i] += (list[h] / sum) * Math.sin((2 * Math.PI * (h + 1) * i) / TABLE);
    tables.set(id, t);
  }
  return t;
}

/** 効果音を音の波にする：鉄琴のような丸い音と、押した瞬間の短い音 */
export function renderSfx(notes: readonly (readonly [string, number, number, number])[]): Float32Array {
  const out = new Float32Array(Math.ceil((Math.max(...notes.map(([, at, len]) => at + len)) + 0.02) * SAMPLE_RATE));
  for (const [name, at, len, gain] of notes) {
    const w = 2 * Math.PI * freqOf(name);
    const from = Math.round(at * SAMPLE_RATE);
    const n = Math.round(len * SAMPLE_RATE);
    for (let i = 0; i < n; i++) {
      const t = i / SAMPLE_RATE;
      const env = Math.min(1, t / 0.003) * Math.exp((-4.5 * t) / len) * (1 - i / n);
      out[from + i] += gain * env * (Math.sin(w * t) + 0.18 * Math.sin(2 * w * t) * Math.exp(-t * 40));
    }
  }
  for (let i = 0; i < SAMPLE_RATE * 0.006; i++) out[i] += SFX_CLICK * Math.sin((2 * Math.PI * 1500 * i) / SAMPLE_RATE) * (1 - i / (SAMPLE_RATE * 0.006)) * Math.min(1, i / 12);
  return out;
}

export interface Rendered { left: Float32Array; right: Float32Array; }

/** ふつうの響き（打楽器を足す前に、薄くかける） */
function* room(left: Float32Array, right: Float32Array, amount: number): Generator<void> {
  const total = left.length;
  const wet = [left, right].map((dry, ch) => {
    const out = new Float32Array(total);
    return { dry, out, lines: [0.0297, 0.0371, 0.0411, 0.0437].map((s) => ({ buf: new Float32Array(Math.round((s + ch * 0.0011) * SAMPLE_RATE)), at: 0, low: 0 })) };
  });
  // 1回目で響きをため、2回目を使う（曲の終わりの響きが、頭につながる）
  for (const { dry, out, lines } of wet) {
    for (let pass = 0; pass < 2; pass++) {
      const from = pass ? 0 : Math.max(0, total - SAMPLE_RATE * 3);
      for (let i = from; i < total; i++) {
        let y = 0;
        for (const c of lines) {
          const o = c.buf[c.at];
          c.low = o * 0.55 + c.low * 0.45;
          c.buf[c.at] = dry[i] + c.low * 0.8;
          if (++c.at === c.buf.length) c.at = 0;
          y += o;
        }
        if (pass) out[i] = y * 0.25;
        if (i % 20000 === 0) yield;
      }
    }
  }
  for (const { dry, out } of wet) for (let i = 0; i < total; i++) dry[i] += out[i] * amount;
}

/**
 * 曲を音の波にする。重いので少しずつ進め、途中で何度も手を止める（画面が固まらないように）。
 * 曲の終わりをはみ出した余韻は曲の頭に重ねるので、つなぎ目なくくり返せる
 */
export function* renderSong(song: Song): Generator<void, Rendered> {
  const total = Math.round(songSeconds(song) * SAMPLE_RATE);
  const step = total / (song.bars * 16);
  const left = new Float32Array(total);
  const right = new Float32Array(total);
  /** 音符の始まり：裏の16分音符を少し遅らせる */
  const startOf = (bar: number, at: number) => Math.round((bar * 16 + at + (at % 4 === 2 ? song.swing * 2 : 0)) * step);

  const play = (part: Part, voice: SynthVoice, freq: number, from: number, len: number, gain: number) => {
    const v = VOICES[voice];
    const hard = tableOf(voice, 'harm', freq);
    const soft = tableOf(voice, 'soft', freq);
    const hold = Math.max(len, Math.round(v.attack * SAMPLE_RATE));
    const n = hold + Math.round(v.release * SAMPLE_RATE);
    const l = gain * Math.cos(((part.pan + 1) * Math.PI) / 4);
    const r = gain * Math.sin(((part.pan + 1) * Math.PI) / 4);
    const k = v.detune ? [1 - v.detune, 1 + v.detune] : [1];
    const decay = Math.exp(-1 / (v.decay * SAMPLE_RATE));
    const dull = Math.exp(-1 / (v.bright * SAMPLE_RATE));
    const att = v.attack * SAMPLE_RATE;
    for (const d of k) {
      let ph = 0;
      let body = 1;
      let br = 1;
      const inc = (freq * d * TABLE) / SAMPLE_RATE;
      for (let i = 0; i < n; i++) {
        body *= decay;
        br *= dull;
        let env = (v.sustain + (1 - v.sustain) * body) * (i < att ? i / att : 1);
        if (i > hold) { const q = 1 - (i - hold) / (n - hold); env *= q * q; }
        const a = ph | 0;
        const f = ph - a;
        const b = (a + 1) & (TABLE - 1);
        const x = ((hard[a] + (hard[b] - hard[a]) * f) * br + (soft[a] + (soft[b] - soft[a]) * f) * (1 - br)) * env / k.length;
        const at = (from + i) % total;
        left[at] += x * l;
        right[at] += x * r;
        ph += v.vibrato && i > 5000 ? inc * (1 + v.vibrato * Math.sin(i * 0.00144)) : inc;
        while (ph >= TABLE) ph -= TABLE;
      }
    }
  };

  const rnd = seeded(20270401);
  /** 生の楽器：人が弾くように、出だしと強さを1音ずつ少し変える。4小節ごとに、ゆるやかにふくらむ */
  const perform = (part: Part, voice: OrchestraVoice, x: Note) => {
    const swell = 0.86 + 0.14 * Math.sin((Math.PI * ((x.bar % 4) * 16 + x.at)) / 64);
    const power = swell * (x.at === 0 ? 1.06 : x.at % 8 === 0 ? 1 : 0.93) * (0.96 + rnd() * 0.08);
    const from = (startOf(x.bar, x.at) + Math.round((rnd() - 0.3) * 0.012 * SAMPLE_RATE) + total) % total;
    // 次の音へなめらかにつなぐ
    const len = Math.round(x.len * step * (voice === 'basses' ? 0.96 : 1));
    for (const f of x.freqs) {
      const g = (part.gain * power) / Math.sqrt(x.freqs.length);
      if (voice === 'harpsi') plucked(left, right, SAMPLE_RATE, f, from, len, g, part.pan, rnd);
      else bowed(left, right, SAMPLE_RATE, voice, f, from, len, g, part.pan, power, rnd);
    }
  };

  for (const part of song.parts) {
    const voice = part.voice;
    for (const x of parseNotes(part.notes)) {
      if (!isSynth(voice)) { perform(part, voice, x); yield; continue; }
      const from = startOf(x.bar, x.at);
      const len = Math.round(x.len * step * 0.92);
      // 和音は、人が弾くように少しだけずらす
      x.freqs.forEach((f, i) => play(part, voice, f, from + i * 90, len, part.gain / Math.sqrt(x.freqs.length)));
      yield;
    }
  }
  for (const [bar, at, name, power] of song.timpani ?? []) { timpani(left, right, SAMPLE_RATE, freqOf(name), startOf(bar - 1, at), power * 0.62, rnd); yield; }
  forgetWaves();

  if (song.hall) yield* hall(left, right, SAMPLE_RATE, song.reverb);
  else yield* room(left, right, song.reverb);
  yield;

  // ---------- 打楽器 ----------
  let seed = 12345;
  const noise = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed / 4294967296) * 2 - 1; };
  const hit = (kind: string, from: number, power: number) => {
    const put = (n: number, f: (t: number) => number, pan = 0) => {
      for (let i = 0; i < n; i++) {
        const x = f(i / SAMPLE_RATE) * power * (i < 40 ? i / 40 : 1);
        const at = (from + i) % total;
        left[at] += x * (1 - Math.max(0, pan));
        right[at] += x * (1 + Math.min(0, pan));
      }
    };
    const sec = (s: number) => Math.round(s * SAMPLE_RATE);
    let last = 0;
    /** 高い音だけ残した雑音 */
    const hiss = () => { const x = noise(); const y = x - last; last = x; return y * 0.6; };
    if (kind === 'kick') put(sec(0.24), (t) => Math.sin(2 * Math.PI * (48 * t + 3.2 * (1 - Math.exp(-t * 32)))) * Math.exp(-t * 14) * 0.75);
    else if (kind === 'taiko') put(sec(0.5), (t) => (Math.sin(2 * Math.PI * (78 * t + 1.6 * (1 - Math.exp(-t * 26)))) * Math.exp(-t * 8) + noise() * Math.exp(-t * 70) * 0.3) * 0.72, -0.15);
    else if (kind === 'snare') put(sec(0.2), (t) => (hiss() * Math.exp(-t * 20) * 0.8 + Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t * 26) * 0.4) * 0.5, 0.1);
    else if (kind === 'clap') put(sec(0.2), (t) => hiss() * (Math.exp(-((t % 0.011) * 260)) * (t < 0.033 ? 1 : 0) + Math.exp(-t * 22) * 0.6) * 0.55, 0.2);
    else if (kind === 'whistle') put(sec(0.17), (t) => Math.sin(2 * Math.PI * (2350 * t + 0.9 * Math.sin(2 * Math.PI * 38 * t))) * (0.7 + 0.3 * Math.sin(2 * Math.PI * 38 * t)) * Math.min(1, (0.17 - t) * 30) * 0.13, 0.35);
    else if (kind === 'ride') put(sec(0.4), (t) => (hiss() * 0.5 + Math.sin(2 * Math.PI * 3120 * t) * 0.16 + Math.sin(2 * Math.PI * 4730 * t) * 0.12) * Math.exp(-t * 11) * 0.36, 0.3);
    else if (kind === 'cymbal') put(sec(1.3), (t) => hiss() * Math.exp(-t * 3.2) * 0.1, 0.25);
    else put(sec(0.06), (t) => hiss() * Math.exp(-t * 75) * 0.13, -0.3);
  };
  const plan = song.drumPlan.split(/\s+/);
  if (plan.length !== song.bars) throw new Error(`打楽器の予定が${plan.length}小節です`);
  for (let bar = 0; bar < plan.length; bar++) {
    for (const [kind, pat] of Object.entries(song.drums[plan[bar]])) {
      if (pat.length !== 16) throw new Error(`打楽器の長さが${pat.length}です`);
      [...pat].forEach((c, at) => { if (c !== '.') hit(kind, startOf(bar, at), c === 'X' ? 1 : c === 'o' ? 0.26 : 0.62); });
    }
    yield;
  }

  // ---------- 仕上げ：大きさをそろえ、大きすぎる所をやわらかく抑える ----------
  let sum = 0;
  for (let i = 0; i < total; i++) sum += left[i] * left[i] + right[i] * right[i];
  const g = TARGET_RMS / Math.sqrt(sum / (2 * total));
  yield;
  for (const ch of [left, right]) for (let i = 0; i < total; i++) ch[i] = PEAK * Math.tanh((ch[i] * g) / PEAK);
  return { left, right };
}
