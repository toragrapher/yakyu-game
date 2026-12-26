// 選手の顔の特徴：選手のIDから、色・形・位置を決める（いつも同じ結果になる）
export interface FaceInput { id: number; age: number; foreign: boolean; main: string; sub: string; letter: string }

/** IDと項目名から、0以上1未満の決まった数を出す（保存しなくても、いつも同じ顔になる） */
function part(id: number, key: string): number {
  let h = 2166136261 ^ Math.imul(id, 2654435761);
  for (const c of key) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
export const mix = (a: string, b: string, t: number) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');

const SKIN = ['#f3cfae', '#edc19c', '#e4b189', '#d69d74'];
const SKIN_F = ['#f6d6bd', '#e4b189', '#b97d56', '#8a5636', '#6b412a'];
const HAIR = ['#17120f', '#211915', '#2c201a', '#3b2a20'];
const HAIR_F = ['#17120f', '#3b2a20', '#6e4524', '#a5712f', '#8c3f1d'];

/** 顔の特徴（色・形の番号と、パーツの位置・大きさ） */
export function traits(p: FaceInput) {
  const r = (k: string) => part(p.id, k);
  const pick = <T>(k: string, xs: readonly T[]) => xs[Math.floor(r(k) * xs.length)];
  const skin = pick('skin', p.foreign ? SKIN_F : SKIN);
  const grey = Math.max(0, Math.min(0.45, (p.age - 35) * 0.07)) * (r('grey') < 0.5 ? 1 : 0.2);
  const dark = SKIN_F.indexOf(skin) >= 3;
  return {
    skin, shade: mix(skin, '#6a2f1a', 0.24), line: mix(skin, '#3a1a10', 0.62),
    hair: mix(dark ? '#17120f' : pick('hair', p.foreign ? HAIR_F : HAIR), '#b9b9b9', grey),
    w: 23 + r('w') * 5, jaw: 8 + r('jaw') * 7, chin: 78 + r('chin') * 5,
    eye: Math.floor(r('eye') * 6), eyeX: 10.3 + r('eyeX') * 2.6, eyeY: 52 + r('eyeY') * 2.5, eyeS: 0.88 + r('eyeS') * 0.28,
    brow: Math.floor(r('brow') * 5), browY: r('browY') * 2.4, browW: 1.7 + r('browW') * 1.7,
    nose: Math.floor(r('nose') * 4), mouth: Math.floor(r('mouth') * 6),
    side: Math.floor(r('side') * 4),
    beard: p.age < 23 ? 0 : r('beard') < (p.foreign ? 0.6 : 0.24) ? 1 + Math.floor(r('beard2') * 4) : 0,
    mole: r('mole') < 0.16, black: r('black') < 0.1, tape: r('tape') < 0.08, freckle: p.foreign && !dark && r('freckle') < 0.25,
    old: p.age,
  };
}
