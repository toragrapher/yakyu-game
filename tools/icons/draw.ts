// アプリのアイコンの図案（「剛速球」。2026-12-26 決定）。使い方：
//   1. node_modules/.bin/tsx tools/icons/draw.ts で icon.svg を書き出す
//   2. qlmanage -t -s 512 -o 出力先 tools/icons/icon.svg で画像にする
//   3. sips -z 大きさ 大きさ で 512・192・180 に縮めて public/icons に置く
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const f = (n: number) => n.toFixed(1);

/** 野球ボール（中心 cx,cy・半径 r・傾き deg） */
function ball(cx: number, cy: number, r: number, deg: number): string {
  let s = `<g transform="translate(${cx} ${cy}) rotate(${deg})"><circle r="${r}" fill="url(#ball)"/>`;
  for (const side of [-1, 1]) {
    // 縫い目：ボールの外側に中心を持つ円の弧
    const ox = side * r * 1.32;
    const R = r * 0.94;
    const max = 0.76;
    const at = (a: number, rr: number) => [ox - side * rr * Math.cos(a), rr * Math.sin(a)];
    const [x0, y0] = at(-max, R);
    const [x1, y1] = at(max, R);
    s += `<path d="M${f(x0)} ${f(y0)} A${f(R)} ${f(R)} 0 0 ${side < 0 ? 1 : 0} ${f(x1)} ${f(y1)}" fill="none" stroke="#c8102e" stroke-width="${f(r * 0.035)}"/>`;
    for (let i = -5; i <= 5; i++) {
      const a = (i / 5.6) * max;
      const [mx, my] = at(a, R);
      for (const d of [-1, 1]) {
        const [ex, ey] = at(a - 0.075, R + d * r * 0.11);
        s += `<path d="M${f(mx)} ${f(my)} L${f(ex)} ${f(ey)}" stroke="#c8102e" stroke-width="${f(r * 0.045)}" stroke-linecap="round"/>`;
      }
    }
  }
  return `${s}</g>`;
}

const defs = `<defs>
<radialGradient id="ball" cx="0.36" cy="0.3" r="0.8"><stop offset="0" stop-color="#ffffff"/><stop offset="0.55" stop-color="#f1efe8"/><stop offset="1" stop-color="#a9a69c"/></radialGradient>
<linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0b0"/><stop offset="0.45" stop-color="#f2b632"/><stop offset="1" stop-color="#a86a08"/></linearGradient>
<linearGradient id="navy" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#173a86"/><stop offset="0.6" stop-color="#091634"/><stop offset="1" stop-color="#03060f"/></linearGradient>
<linearGradient id="trail" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#f2a900" stop-opacity="0"/><stop offset="1" stop-color="#ffd35a"/></linearGradient>
<linearGradient id="trailw" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff"/></linearGradient>
<radialGradient id="glow"><stop offset="0" stop-color="#ffd35a" stop-opacity="0.75"/><stop offset="1" stop-color="#ffd35a" stop-opacity="0"/></radialGradient>
</defs>`;
const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">${defs}${body}</svg>`;

/** 剛速球：尾を引いて飛ぶボール */
function drawIcon(): string {
  // 尾：ボールの後ろに向かって細くなる帯（傾けて描く）
  const bands: [number, number, number, string][] = [
    [-104, 330, 22, 'trail'], [-62, 430, 34, 'trailw'], [-8, 520, 52, 'trail'], [52, 440, 34, 'trail'], [98, 300, 20, 'trailw'],
  ];
  const tail = bands.map(([y, len, h, c]) => `<path d="M${-len} ${y} L0 ${y - h / 2} L0 ${y + h / 2} Z" fill="url(#${c})"/>`).join('');
  return svg(`<rect width="512" height="512" fill="url(#navy)"/>
    <circle cx="318" cy="200" r="270" fill="url(#glow)" opacity="0.55"/>
    <g transform="translate(318 200) rotate(-38)">${tail}</g>
    ${ball(318, 200, 138, 28)}`);
}

const dir = dirname(fileURLToPath(import.meta.url));
writeFileSync(join(dir, 'icon.svg'), drawIcon());
