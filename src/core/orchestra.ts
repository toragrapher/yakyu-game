// 生の楽器に近い音の作り方（ドラフト会議の曲で使う）。
// 弦と管は、何人かで弾いているように、1人ずつ音程・揺れ・出だしを少しずらして重ねる。チェンバロは、はじいた弦の振動をまねる
import type { OrchestraVoice } from '../config/bgm';

/** いつも同じ音になる乱数（0〜1） */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

interface Player {
  /** 人数、音程のばらつき（1＝半音）、出だしのばらつき（秒）、左右の広がり */
  players: number; spread: number; late: number; wide: number;
  attack: number; release: number;
  /** 揺れ：速さ（1秒に何回）と深さ（1＝半音）。のばすほど深くなる */
  rate: number; depth: number;
  /** 弓や息の音の大きさと、その高さ */
  noise: number; noiseAt: number;
  /** 胴の響き：[高さ, 強さ, 幅（オクターブ）]。何もない所の強さは floor。cut より高い音は減る */
  body: readonly (readonly [number, number, number])[]; floor: number; cut: number; slope: number;
  /** 倍音の減り方（1＝弓の弦、大きいほど丸い音） */
  tilt: number;
}
const KIND: Record<Exclude<OrchestraVoice, 'harpsi'>, Player> = {
  violins: { players: 6, spread: 0.07, late: 0.03, wide: 0.35, attack: 0.09, release: 0.2, rate: 5.5, depth: 0.16, noise: 0.0165, noiseAt: 3200, body: [[290, 1, 0.3], [470, 0.9, 0.3], [820, 0.7, 0.35], [2600, 0.75, 0.6]], floor: 0.4, cut: 4200, slope: 1.6, tilt: 1.05 },
  violas: { players: 4, spread: 0.07, late: 0.03, wide: 0.3, attack: 0.11, release: 0.22, rate: 5.1, depth: 0.14, noise: 0.0138, noiseAt: 2400, body: [[230, 1, 0.35], [400, 0.9, 0.3], [700, 0.6, 0.4], [1900, 0.5, 0.6]], floor: 0.4, cut: 3200, slope: 1.7, tilt: 1.1 },
  cellos: { players: 4, spread: 0.06, late: 0.025, wide: 0.25, attack: 0.08, release: 0.2, rate: 4.9, depth: 0.12, noise: 0.0138, noiseAt: 1500, body: [[110, 0.9, 0.35], [210, 1, 0.3], [430, 0.7, 0.4], [1300, 0.45, 0.6]], floor: 0.4, cut: 2400, slope: 1.7, tilt: 1.05 },
  basses: { players: 3, spread: 0.05, late: 0.03, wide: 0.15, attack: 0.1, release: 0.24, rate: 4.2, depth: 0.07, noise: 0.011, noiseAt: 900, body: [[70, 0.9, 0.4], [130, 1, 0.35], [260, 0.7, 0.4], [800, 0.35, 0.6]], floor: 0.4, cut: 1500, slope: 1.8, tilt: 1.05 },
  horns: { players: 3, spread: 0.035, late: 0.03, wide: 0.2, attack: 0.12, release: 0.22, rate: 4.4, depth: 0.03, noise: 0.0044, noiseAt: 900, body: [[380, 1, 0.8]], floor: 0.35, cut: 1050, slope: 2.4, tilt: 0.55 },
  flute: { players: 1, spread: 0, late: 0.01, wide: 0, attack: 0.07, release: 0.14, rate: 5.2, depth: 0.13, noise: 0.0275, noiseAt: 2800, body: [[800, 0.5, 0.8]], floor: 0.7, cut: 2600, slope: 2.2, tilt: 1.9 },
};

const TABLE = 2048;
const tables = new Map<string, Float32Array>();
/** その高さで弾いたときの波（1周期分）。胴の響きは高さが決まっているので、音ごとに倍音の割合が変わる */
function waveOf(voice: Exclude<OrchestraVoice, 'harpsi'>, freq: number, bright: boolean, rate: number): Float32Array {
  const id = `${voice}${Math.round(freq * 10)}${bright}`;
  let t = tables.get(id);
  if (t) return t;
  const k = KIND[voice];
  t = new Float32Array(TABLE + 1);
  const rnd = seeded(Math.round(freq * 7) + 11);
  const n = Math.min(bright ? 36 : 16, Math.floor((rate * 0.46) / freq));
  let sum = 0;
  for (let h = 1; h <= n; h++) {
    const f = freq * h;
    let a = k.floor;
    for (const [at, g, w] of k.body) a += g * Math.exp(-((Math.log2(f / at) / w) ** 2));
    a *= h ** -(bright ? k.tilt : k.tilt + 0.55) / (1 + (f / k.cut) ** 2) ** (k.slope / 2);
    // 倍音の始まりの位置をばらばらにして、とがった波にしない
    const ph = rnd() * Math.PI * 2;
    for (let i = 0; i <= TABLE; i++) t[i] += a * Math.sin((2 * Math.PI * h * i) / TABLE + ph);
    sum += a * a;
  }
  const g = 1 / Math.sqrt(sum / 2);
  for (let i = 0; i <= TABLE; i++) t[i] *= g * 0.4;
  tables.set(id, t);
  return t;
}
/** 使い終わったら、波の控えを捨てて端末の負担を減らす */
export const forgetWaves = (): void => tables.clear();

/** 1度に計算をまとめる長さ（この間は、音程と大きさをまっすぐ変える） */
const BLOCK = 48;

/** 弦の集まり・ホルン・フルート：1つの音符を鳴らす。power は強さ（強いほど明るい音） */
export function bowed(left: Float32Array, right: Float32Array, rate: number, voice: Exclude<OrchestraVoice, 'harpsi'>, freq: number, from: number, len: number, gain: number, pan: number, power: number, rnd: () => number): void {
  const k = KIND[voice];
  const total = left.length;
  const [dark, light] = [waveOf(voice, freq, false, rate), waveOf(voice, freq, true, rate)];
  const mix = Math.min(1, 0.25 + 0.6 * power);
  const sec = len / rate;
  const att = Math.min(k.attack, sec * 0.4);
  for (let who = 0; who < k.players; who++) {
    const late = Math.round(rnd() * k.late * Math.min(1, sec / 0.5) * rate);
    const tune = 2 ** (((rnd() * 2 - 1) * k.spread) / 12);
    const vib = k.rate * (0.92 + rnd() * 0.16);
    const deep = k.depth * (0.7 + rnd() * 0.6);
    const phase = rnd() * Math.PI * 2;
    const sway = rnd() * Math.PI * 2;
    const at = Math.max(-1, Math.min(1, pan + (k.players > 1 ? (who / (k.players - 1) - 0.5) * 2 * k.wide : 0)));
    const g = (gain * (0.88 + rnd() * 0.24)) / Math.sqrt(k.players);
    const [gl, gr] = [g * Math.cos(((at + 1) * Math.PI) / 4), g * Math.sin(((at + 1) * Math.PI) / 4)];
    const n = len + Math.round(k.release * rate);
    let ph = rnd() * TABLE;
    let env = 0;
    let hiss = 0;
    let slow = 0;
    const low = 1 - Math.exp((-2 * Math.PI * k.noiseAt * 0.6) / rate);
    const breath = k.noise * Math.sqrt(k.players);
    for (let i = 0; i < n; i += BLOCK) {
      const t = i / rate;
      // 出だしはなめらかに立ち上がり、のばす間に少しふくらむ
      let to = t < att ? Math.sin((Math.PI / 2) * (t / att)) ** 1.6 : 1;
      to *= 0.86 + 0.14 * Math.sin(Math.PI * Math.min(1, t / Math.max(0.3, sec)));
      to *= 1 + 0.05 * Math.sin(2 * Math.PI * 0.9 * t + sway);
      if (i > len) { const q = Math.max(0, 1 - (i - len) / (n - len)); to *= q * q; }
      const bend = deep * Math.min(1, Math.max(0, (t - 0.12) / 0.35)) * Math.sin(2 * Math.PI * vib * t + phase) - (t < 0.05 ? (0.05 - t) * 2.4 * (k.players > 1 ? 1 : 0.5) : 0);
      const inc = (freq * tune * 2 ** (bend / 12) * TABLE) / rate;
      const step = (to - env) / BLOCK;
      const m = mix * (0.55 + 0.45 * to);
      const end = Math.min(BLOCK, n - i);
      let pos = (from + late + i) % total;
      for (let j = 0; j < end; j++) {
        env += step;
        const a = ph | 0;
        const f = ph - a;
        const d = dark[a] + (dark[a + 1] - dark[a]) * f;
        const b = light[a] + (light[a + 1] - light[a]) * f;
        let x = d + (b - d) * m;
        if (breath) { hiss += (rnd() * 2 - 1 - hiss) * low; slow += (hiss - slow) * low; x += slow * breath; }
        x *= env;
        left[pos] += x * gl;
        right[pos] += x * gr;
        if (++pos === total) pos = 0;
        ph += inc;
        if (ph >= TABLE) ph -= TABLE;
      }
    }
  }
}

/** チェンバロ：つめではじいた弦の振動が、行ったり来たりしながら弱まるようすを計算する（2本の弦） */
export function plucked(left: Float32Array, right: Float32Array, rate: number, freq: number, from: number, len: number, gain: number, pan: number, rnd: () => number): void {
  const total = left.length;
  for (const [ratio, share] of [[1.0006, 0.75], [2.001, 0.28]] as const) {
    const size = rate / (freq * ratio) - 0.5;
    const n = Math.floor(size);
    const frac = size - n;
    const buf = new Float32Array(n + 1);
    // はじく位置の分だけ、消える倍音を作る
    const pick = Math.max(1, Math.round(n * 0.13));
    const raw = Float32Array.from({ length: n + 1 }, () => rnd() * 2 - 1);
    for (let i = 0; i <= n; i++) buf[i] = (raw[i] - raw[(i + pick) % (n + 1)]) * 0.5;
    const keep = 0.996 ** (110 / freq) * 0.998;
    const all = len + Math.round(0.12 * rate);
    const at = pan + (ratio > 1.5 ? 0.12 : 0);
    const [gl, gr] = [gain * share * Math.cos(((at + 1) * Math.PI) / 4), gain * share * Math.sin(((at + 1) * Math.PI) / 4)];
    let p = 0;
    let last = 0;
    let pos = from % total;
    for (let i = 0; i < all; i++) {
      const a = buf[p];
      const b = buf[(p + 1) % (n + 1)];
      const y = a + (b - a) * frac;
      buf[p] = (y * 0.72 + last * 0.28) * (i > len ? 0.93 : keep);
      last = y;
      if (++p > n) p = 0;
      const x = y * Math.min(1, i / 8) * (i > len ? 1 - (i - len) / (all - len) : 1);
      left[pos] += x * gl;
      right[pos] += x * gr;
      if (++pos === total) pos = 0;
    }
  }
}

/** ティンパニ：皮の、いくつかの震え方を重ねる */
export function timpani(left: Float32Array, right: Float32Array, rate: number, freq: number, from: number, gain: number, rnd: () => number): void {
  const total = left.length;
  const n = Math.round(1.7 * rate);
  let low = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const w = 2 * Math.PI * freq * t * (1 + 0.012 * Math.exp(-t * 18));
    low += (rnd() * 2 - 1 - low) * 0.12;
    const x = (Math.sin(w) * Math.exp(-t * 2.2) + 0.55 * Math.sin(w * 1.504) * Math.exp(-t * 3) + 0.3 * Math.sin(w * 1.992) * Math.exp(-t * 4) + 0.16 * Math.sin(w * 2.44) * Math.exp(-t * 6) + low * 1.6 * Math.exp(-t * 32)) * Math.min(1, i / 60) * (1 - i / n) * gain;
    const pos = (from + i) % total;
    left[pos] += x * 0.72;
    right[pos] += x * 0.68;
  }
}

/** 広い会場の響き。曲の終わりの響きが頭につながるように、2回通す */
export function* hall(left: Float32Array, right: Float32Array, rate: number, amount: number): Generator<void> {
  const total = left.length;
  const near = Math.round(0.028 * rate);
  const outs: Float32Array[] = [];
  for (const [ch, dry] of [left, right].entries()) {
    const other = ch ? left : right;
    const comb = [0.0371, 0.0411, 0.0437, 0.0467, 0.0503, 0.0541, 0.0579, 0.0613].map((s) => ({ buf: new Float32Array(Math.round((s + ch * 0.0009) * rate)), at: 0, low: 0 }));
    const pass = [0.0126, 0.01, 0.0077, 0.0051].map((s) => ({ buf: new Float32Array(Math.round((s + ch * 0.0005) * rate)), at: 0 }));
    const out = new Float32Array(total);
    for (let round = 0; round < 2; round++) {
      for (let i = round ? 0 : Math.max(0, total - rate * 5); i < total; i++) {
        const j = (i - near + total) % total;
        const x = (dry[j] * 0.75 + other[j] * 0.25) * 0.06;
        let y = 0;
        for (const c of comb) {
          const o = c.buf[c.at];
          c.low = o * 0.62 + c.low * 0.38;
          c.buf[c.at] = x + c.low * 0.885;
          if (++c.at === c.buf.length) c.at = 0;
          y += o;
        }
        for (const p of pass) {
          const o = p.buf[p.at];
          const z = o - y * 0.5;
          p.buf[p.at] = y + o * 0.5;
          if (++p.at === p.buf.length) p.at = 0;
          y = z;
        }
        if (round) out[i] = y;
        if (i % 12000 === 0) yield;
      }
    }
    outs.push(out);
  }
  for (const [ch, dry] of [left, right].entries()) for (let i = 0; i < total; i++) dry[i] = dry[i] * (1 - amount * 0.25) + outs[ch][i] * amount * 3;
}
