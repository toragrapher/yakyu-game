// 選手の顔：選手のIDから、いつも同じ顔をSVGで描く。画像素材は使わない（顔はすべて架空。セーブにも残さない）
import type { Player, Team } from '../core/types';
import { app } from './app';
import { mix, traits, type FaceInput } from './faceTraits';

let serial = 0;
/** 顔を描く（size は画面での大きさ） */
export function drawFace(p: FaceInput, size: number): string {
  const t = traits(p);
  const cx = 50;
  const L = cx - t.w; const R = cx + t.w;
  const young = t.old <= 21;
  const chin = t.chin - (young ? 2 : 0);
  // 同じ選手が同じ画面に何度出ても、色の定義がぶつからないようにする
  const k = `f${serial++}`;
  const head = `M${L} 40 C${L} 58 ${L + 0.5} 69 ${cx - t.jaw} ${chin - 2.5} Q${cx} ${chin + 4} ${cx + t.jaw} ${chin - 2.5} C${R - 0.5} 69 ${R} 58 ${R} 40 Z`;
  const both = (f: (s: 1 | -1) => string) => f(-1) + f(1);
  const ink = '#1c1210';
  const eye = (s: 1 | -1) => {
    const x = cx + s * t.eyeX; const y = t.eyeY; const w = 5 * t.eyeS * (young ? 1.08 : 1); const h = 3.1 * t.eyeS * (young ? 1.15 : 1);
    const inner = x - s * w; const outer = x + s * w;
    const tilt = [0, -1.5, 1.4, -0.8, 0.5, -1.8][t.eye];
    if (t.eye === 4) return `<path d="M${inner} ${y + 0.6} Q${x} ${y - h * 1.3} ${outer} ${y + 0.8}" fill="none" stroke="${ink}" stroke-width="2.1" stroke-linecap="round"/><path d="M${x - 1.6} ${y + 2} h3.2" stroke="${t.shade}" stroke-width=".9"/>`;
    const lid = `M${inner} ${y + 1} Q${x} ${y - h * (t.eye === 3 ? 0.9 : 1.35)} ${outer} ${y + tilt}`;
    return `<path d="${lid} Q${x + s} ${y + h * 0.95} ${inner} ${y + 1} Z" fill="#fdfbf6"/>
      <circle cx="${x + s * 0.2}" cy="${y - 0.2}" r="${2.35 * t.eyeS}" fill="${mix(ink, '#5a3a22', 0.35)}"/><circle cx="${x + 0.9}" cy="${y - 1.2}" r=".75" fill="#fff"/>
      <path d="${lid}" fill="none" stroke="${ink}" stroke-width="1.7" stroke-linecap="round"/>${t.eye === 2 || t.eye === 0 ? `<path d="M${inner + s} ${y - h * 0.95} Q${x} ${y - h * 1.75} ${outer - s * 0.6} ${y + tilt - 2}" fill="none" stroke="${t.shade}" stroke-width=".9"/>` : ''}`;
  };
  const brow = (s: 1 | -1) => {
    const x = cx + s * t.eyeX; const y = t.eyeY - 6.4 - t.browY;
    const [a, m, b] = [[0.8, -1, -0.4], [1.6, -0.8, -1.6], [0, -2, 0.8], [0.2, -0.4, 0], [1.4, -1.6, 0.6]][t.brow];
    return `<path d="M${x - s * 5.2} ${y + a} Q${x + s} ${y + m} ${x + s * 6} ${y + b}" fill="none" stroke="${t.hair}" stroke-width="${t.browW}" stroke-linecap="round"/>`;
  };
  const ny = t.eyeY + 10;
  const nose = [`M${cx - 1} ${ny - 6} L${cx - 3} ${ny} Q${cx} ${ny + 1.8} ${cx + 2.5} ${ny + 0.2}`, `M${cx - 3} ${ny} Q${cx} ${ny + 2.2} ${cx + 3} ${ny}`, `M${cx + 1} ${ny - 5} L${cx + 3} ${ny} Q${cx + 1} ${ny + 1.6} ${cx - 1.6} ${ny + 0.6}`, `M${cx - 3.8} ${ny - 0.8} Q${cx - 2.6} ${ny + 1.4} ${cx} ${ny + 0.8} Q${cx + 2.6} ${ny + 1.4} ${cx + 3.8} ${ny - 0.8}`][t.nose];
  const my = ny + 6.6;
  const lip = (d: string) => `<path d="${d}" fill="none" stroke="${t.line}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>`;
  const mouth = [
    lip(`M${cx - 5.5} ${my} Q${cx} ${my + 2.6} ${cx + 5.5} ${my}`),
    lip(`M${cx - 5} ${my + 0.5} H${cx + 5}`),
    `<path d="M${cx - 6.5} ${my - 0.8} Q${cx} ${my + 0.8} ${cx + 6.5} ${my - 0.8} Q${cx + 3.8} ${my + 5.4} ${cx} ${my + 5.4} Q${cx - 3.8} ${my + 5.4} ${cx - 6.5} ${my - 0.8} Z" fill="#fff" stroke="${t.line}" stroke-width="1.3" stroke-linejoin="round"/>`,
    lip(`M${cx - 4.6} ${my + 1} Q${cx + 1} ${my + 0.8} ${cx + 5.6} ${my - 1.2}`),
    lip(`M${cx - 4.8} ${my + 1.2} Q${cx} ${my - 0.9} ${cx + 4.8} ${my + 1.2}`),
    lip(`M${cx - 5.2} ${my - 0.4} Q${cx} ${my + 1.9} ${cx + 5.2} ${my - 0.4} M${cx - 1.8} ${my + 3.8} H${cx + 1.8}`),
  ][t.mouth];
  const stubble = `<path d="M${L + 2.5} 60 C${L + 4} 68 ${cx - t.jaw} ${chin - 3} ${cx - t.jaw} ${chin - 3} Q${cx} ${chin + 4} ${cx + t.jaw} ${chin - 3} C${cx + t.jaw} ${chin - 3} ${R - 4} 68 ${R - 2.5} 60 Q${cx + 11} ${my - 5} ${cx} ${my - 4.4} Q${cx - 11} ${my - 5} ${L + 2.5} 60 Z"`;
  const beard = ['', `${stubble} fill="${t.hair}" opacity=".22"/>`, `<path d="M${cx - 4.6} ${my + 6} Q${cx} ${my + 4} ${cx + 4.6} ${my + 6} L${cx + 3} ${chin + 0.5} Q${cx} ${chin + 2.4} ${cx - 3} ${chin + 0.5} Z" fill="${t.hair}" opacity=".9"/>`,
    `<path d="M${cx - 7} ${my - 1.2} Q${cx - 4} ${my - 4.6} ${cx} ${my - 3} Q${cx + 4} ${my - 4.6} ${cx + 7} ${my - 1.2} Q${cx} ${my - 1.8} ${cx - 7} ${my - 1.2} Z" fill="${t.hair}" opacity=".9"/>`,
    `${stubble} fill="${t.hair}" opacity=".92"/><path d="M${cx - 7.4} ${my + 0.4} Q${cx} ${my - 2.4} ${cx + 7.4} ${my + 0.4} Q${cx} ${my + 6.4} ${cx - 7.4} ${my + 0.4} Z" fill="${t.skin}"/>`][t.beard];
  const len = [8, 13, 17, 5][t.side];
  const sides = both((s) => `<path d="M${cx + s * (t.w + 1)} 36 V${43 + len} L${cx + s * (t.w - 3.2)} ${41 + len * 0.55} L${cx + s * (t.w - 3.8)} 36 Z" fill="${t.hair}"/>`) + (t.side === 2 ? `<path d="M${cx - 13} 40 l4 6.5 2 -5 4.5 5.5 1.5 -7 Z" fill="${t.hair}"/>` : '');
  const wrinkles = t.old < 31 ? '' : both((s) => `<path d="M${cx + s * 7.6} ${ny + 0.5} Q${cx + s * 10.6} ${ny + 3} ${cx + s * 9.8} ${my + 1.6}" fill="none" stroke="${t.shade}" stroke-width="1.2" stroke-linecap="round"/>${t.old >= 35 ? `<path d="M${cx + s * (t.eyeX - 3.6)} ${t.eyeY + 5} q${s * 3.6} 1.9 ${s * 7} -.4" fill="none" stroke="${t.shade}" stroke-width="1"/>` : ''}`);
  const cap = p.main; const capD = mix(cap, '#000000', 0.38); const capL = mix(cap, '#ffffff', 0.18);
  return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" class="face" aria-hidden="true">
    <defs><linearGradient id="${k}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${mix(cap, '#ffffff', 0.12)}"/><stop offset="1" stop-color="${mix(cap, '#05080f', 0.72)}"/></linearGradient><clipPath id="${k}c"><rect width="100" height="100" rx="10"/></clipPath><clipPath id="${k}h"><path d="${head}"/></clipPath></defs>
    <g clip-path="url(#${k}c)"><rect width="100" height="100" fill="url(#${k}g)"/><path d="M-10 72 L110 8 V30 L-10 94 Z" fill="#fff" opacity=".07"/>
    <path d="M8 102 Q12 87 34 84 L50 90 L66 84 Q88 87 92 102 Z" fill="#f4f5f8"/><path d="M34 84 L50 99 L66 84 L62 82 L50 92 L38 82 Z" fill="${cap}"/>
    <path d="M${cx - 9.5} 68 V84 Q${cx} 94 ${cx + 9.5} 84 V68 Z" fill="${t.shade}"/>
    ${both((s) => `<ellipse cx="${cx + s * (t.w + 0.8)}" cy="55" rx="4" ry="6" fill="${t.skin}"/><path d="M${cx + s * (t.w + 1)} 52 q${s * 2.4} 3 0 6" fill="none" stroke="${t.shade}" stroke-width="1.2"/>`)}
    <path d="${head}" fill="${t.skin}"/>
    <g clip-path="url(#${k}h)"><rect x="20" y="36" width="60" height="9.5" fill="${t.shade}" opacity=".6"/><path d="M${R + 2} 40 V80 H${cx + 8} Q${R - 6} 70 ${R - 5} 40 Z" fill="${t.shade}" opacity=".38"/>${young ? both((s) => `<ellipse cx="${cx + s * 14}" cy="${ny}" rx="4.4" ry="2.4" fill="#e8745a" opacity=".2"/>`) : ''}${beard}</g>
    ${sides}${both(brow)}${both(eye)}
    ${t.black ? both((s) => `<path d="M${cx + s * (t.eyeX - 4)} ${t.eyeY + 5} h${s * 8} v2 h${s * -8} Z" fill="#241c1a"/>`) : ''}
    <path d="${nose}" fill="none" stroke="${t.line}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" opacity=".8"/>${mouth}${wrinkles}
    ${t.mole ? `<circle cx="${cx + 11}" cy="${my - 2}" r=".95" fill="${t.line}"/>` : ''}${t.tape ? `<rect x="${cx - 5.5}" y="${ny - 4.6}" width="11" height="2.8" rx="1.2" fill="#fff" opacity=".92"/>` : ''}
    ${t.freckle ? both((s) => [0, 2.6, 5.2].map((d, i) => `<circle cx="${cx + s * (8 + d)}" cy="${ny - 1.5 + (i % 2) * 1.8}" r=".6" fill="${t.line}" opacity=".55"/>`).join('')) : ''}
    <path d="M${L - 3} 39 C${L - 4} 13 ${cx - 14} 7 ${cx} 7 C${cx + 14} 7 ${R + 4} 13 ${R + 3} 39 Q${cx} 28 ${L - 3} 39 Z" fill="${cap}"/>
    <path d="M${cx + 7} 8 C${R} 11 ${R + 4} 20 ${R + 3} 39 L${R - 5} 35 C${R - 5} 20 ${cx + 14} 12 ${cx + 7} 8 Z" fill="${capD}" opacity=".55"/><path d="M${cx - 14} 12 Q${L} 17 ${L + 0.5} 30" fill="none" stroke="${capL}" stroke-width="2" stroke-linecap="round" opacity=".8"/>
    <circle cx="${cx}" cy="7.4" r="2" fill="${p.sub}"/>
    <path d="M${L - 5} 40.5 Q${cx} 24.5 ${R + 5} 40.5 Q${R - 2} 45.5 ${cx} 41 Q${L + 2} 45.5 ${L - 5} 40.5 Z" fill="${capD}"/><path d="M${L - 4} 39.6 Q${cx} 25 ${R + 4} 39.6" fill="none" stroke="${p.sub}" stroke-width="1.1" opacity=".85"/>
    <text x="${cx}" y="26.5" text-anchor="middle" font-size="15" font-weight="900" font-family="-apple-system,'Hiragino Sans',sans-serif" fill="${p.sub}" stroke="${capD}" stroke-width=".5">${p.letter}</text></g></svg>`;
}

/** 所属のない選手（ドラフト候補など）の、無地の帽子 */
const PLAIN = { main: '#3d4a68', sub: '#c3cde2', letter: '' };

/** 選手の顔。帽子とユニフォームは所属球団の色（team を渡せばその球団、null なら無地） */
export function faceOf(p: Player, size = 40, team: Team | null | undefined = app.world?.teams.find((t) => t.id === p.teamId)): string {
  const cap = team ? { main: team.colorMain, sub: team.colorSub, letter: team.shortName.slice(0, 1) } : PLAIN;
  const svg = drawFace({ id: p.id, age: p.age, foreign: !!p.foreign, ...cap }, size);
  // 所属のある選手の顔は、押すと選手のページが開く（playerPage.ts）
  return p.teamId != null && app.world ? svg.replace('<svg ', `<svg data-player="${p.id}" `) : svg;
}

/** 元選手のコーチの顔（選手のときと同じ顔で、今の年齢） */
export function coachFace(playerId: number, age: number, team: Team | undefined, size = 44): string {
  return drawFace({ id: playerId, age, foreign: false, ...(team ? { main: team.colorMain, sub: team.colorSub, letter: team.shortName.slice(0, 1) } : PLAIN) }, size);
}
